import Foundation
import Capacitor
import MaikBookCore

/**
 * MaiK offline book search in Rust (rust/maik-book). The index (.mbx) and the book (.jsonl) are memory-mapped by the
 * Rust core, so the guideline book's ~470 MB never enters WebView memory (owner 2026-11-30: the JS index restarted the app).
 * JS side: kb/ai/maik-book-native.js builds the request; this plugin only moves JSON strings across.
 * Exposed to JS as `Capacitor.Plugins.MaikBook`:
 *   open({ mbx, book })  paths or file:// URIs   -> {}            (replaces any open book)
 *   search({ req })      JSON string             -> { json }      {"hits":[[score,row],...]}
 *   rows({ ids })        JSON string "[1,2]"     -> { json }      {"rows":["<json line>",...]}
 *   openVec({ path, dims })                      -> {}            meaning-search int8 vectors, memory-mapped
 *   vecSearch({ req })   JSON {q,k,scale}        -> { json }      {"hits":[[cosine,row],...]}
 *   close()
 * Every call runs on one serial background queue: searches never block the main thread and never overlap.
 */
@objc(MaikBookPlugin)
public class MaikBookPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MaikBookPlugin"
    public let jsName = "MaikBook"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "search", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rows", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openVec", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vecSearch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openMulti", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "searchMulti", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeMulti", returnType: CAPPluginReturnPromise)
    ]

    private let queue = DispatchQueue(label: "in.stewardmd.maikbook", qos: .userInitiated)
    private var handle: OpaquePointer?
    private var multiHandle: OpaquePointer?

    private static func path(_ s: String) -> String {
        if s.hasPrefix("file://"), let u = URL(string: s) { return u.path }
        return s
    }

    private func closeHandle() {
        if let h = handle { mb_close(h); handle = nil }
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let mbx = call.getString("mbx"), let book = call.getString("book") else {
            call.reject("mbx and book are required"); return
        }
        queue.async {
            self.closeHandle()
            var err: UnsafeMutablePointer<CChar>? = nil
            let h = mb_open(MaikBookPlugin.path(mbx), MaikBookPlugin.path(book), &err)
            if let h = h {
                self.handle = h
                call.resolve()
            } else {
                let msg = err.map { String(cString: $0) } ?? "could not open the book"
                if let e = err { mb_free(e) }
                call.reject(msg)
            }
        }
    }

    private func run(_ call: CAPPluginCall, key: String, _ fn: @escaping (OpaquePointer, String) -> UnsafeMutablePointer<CChar>?) {
        guard let arg = call.getString(key) else { call.reject(key + " is required"); return }
        queue.async {
            guard let h = self.handle else { call.reject("book not open"); return }
            guard let out = fn(h, arg) else { call.reject("no result"); return }
            let json = String(cString: out)
            mb_free(out)
            call.resolve(["json": json])
        }
    }

    @objc func search(_ call: CAPPluginCall) { run(call, key: "req") { h, s in mb_search(h, s) } }

    @objc func rows(_ call: CAPPluginCall) { run(call, key: "ids") { h, s in mb_rows(h, s) } }

    @objc func openVec(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let dims = call.getInt("dims") else { call.reject("path and dims are required"); return }
        queue.async {
            guard let h = self.handle else { call.reject("book not open"); return }
            if let e = mb_open_vec(h, MaikBookPlugin.path(path), UInt32(dims)) {
                let msg = String(cString: e); mb_free(e); call.reject(msg)
            } else { call.resolve() }
        }
    }

    @objc func vecSearch(_ call: CAPPluginCall) { run(call, key: "req") { h, s in mb_vec_search(h, s) } }

    @objc func close(_ call: CAPPluginCall) {
        queue.async { self.closeHandle(); call.resolve() }
    }

    /* Separate sources (flag smd_maik_kb_sources). Needs a native rebuild with mb_multi_* symbols. */
    @objc func openMulti(_ call: CAPPluginCall) {
        guard let pairs = call.getString("pairs") else { call.reject("pairs is required"); return }
        queue.async {
            if let h = self.multiHandle { mb_multi_close(h); self.multiHandle = nil }
            var err: UnsafeMutablePointer<CChar>? = nil
            if let h = mb_multi_open(pairs, &err) { self.multiHandle = h; call.resolve() }
            else { let msg = err.map { String(cString: $0) } ?? "could not open the sources"; if let e = err { mb_free(e) }; call.reject(msg) }
        }
    }
    @objc func searchMulti(_ call: CAPPluginCall) {
        guard let arg = call.getString("req") else { call.reject("req is required"); return }
        queue.async {
            guard let h = self.multiHandle else { call.reject("sources not open"); return }
            guard let out = mb_multi_search(h, arg) else { call.reject("no result"); return }
            let json = String(cString: out); mb_free(out); call.resolve(["json": json])
        }
    }
    @objc func closeMulti(_ call: CAPPluginCall) {
        queue.async { if let h = self.multiHandle { mb_multi_close(h); self.multiHandle = nil }; call.resolve() }
    }
}
