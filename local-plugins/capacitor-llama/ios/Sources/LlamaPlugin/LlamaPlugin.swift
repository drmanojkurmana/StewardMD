import Foundation
import UIKit
import os.log
import Capacitor
import CryptoKit

/**
 * On-device LLM inference for MaiK's offline answer engine.
 * Exposed to JS as `Capacitor.Plugins.Llama` — mirrors the Android `LlamaPlugin` 1:1.
 *
 * The prompt and the answer never leave the device. Only the GGUF MODEL file is downloaded (once,
 * by the JS layer via @capacitor/filesystem with a pinned SHA-256 per shard); this plugin only ever
 * reads it from a local path.
 *
 * Methods (all return a Promise):
 *   available()                                          -> { available, loaded, embed, defaultNCtx, defaultNPredict }
 *   load({ path, nCtx?, nThreads?, nGpuLayers? })        -> { loaded, nCtx, nThreads }
 *   generate({ prompt, system?, nPredict?, temperature?, seed?, stream? }) -> { text, ms }
 *   embed({ text, kind? })                               -> { vector } (kind "query"|"doc", on-phone search)
 *   cancel()                                             -> { }
 *   release()                                            -> { released }
 *   excludeFromBackup({ path })                          -> { ok }
 *
 * Events (notifyListeners): llamaToken {text, count}, llamaError {code, message}.
 * A llamaToken event may carry several pieces concatenated; `count` says how many (see TokenBatcher).
 */

/**
 * TOKEN BATCHING (energy, 2026-09-25). One WebView JS evaluation per token was wasted work: JS
 * repaints at most every 66 ms (PAINT_MS in maik-local.js) and only ever appends `text`. The first
 * piece goes out at once, so time-to-first-token is unchanged; later pieces are coalesced and sent
 * every `intervalMs`. The caller must `flush()` before it resolves or rejects, so the last text always
 * lands before the promise does. Events are sent under the lock, so they can never reorder.
 */
final class TokenBatcher {
    static let intervalMs = 40
    private let lock = NSLock()
    private var buf = "", count = 0, sentFirst = false, scheduled = false
    private let send: (String, Int) -> Void
    init(_ send: @escaping (String, Int) -> Void) { self.send = send }

    func add(_ piece: String) {
        lock.lock(); defer { lock.unlock() }
        buf += piece; count += 1
        if !sentFirst { sentFirst = true; flushLocked(); return }
        if scheduled { return }
        scheduled = true
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + .milliseconds(Self.intervalMs)) { [weak self] in
            guard let self else { return }
            self.lock.lock(); defer { self.lock.unlock() }
            self.scheduled = false
            self.flushLocked()
        }
    }

    func flush() { lock.lock(); defer { lock.unlock() }; flushLocked() }

    private func flushLocked() {
        guard count > 0 else { return }
        let text = buf, n = count
        buf = ""; count = 0
        send(text, n)
    }
}

@objc(LlamaPlugin)
public class LlamaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LlamaPlugin"
    public let jsName = "Llama"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "embed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateWithImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "releaseEmbed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "excludeFromBackup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadCancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "modelPath", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "modelDelete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "modelVerify", returnType: CAPPluginReturnPromise)
    ]

    private let engine = LlamaEngine()

    public override func load() {
        // Re-attach to any model download that outlived the previous app launch, BEFORE the JS layer
        // can ask about it. Otherwise status() says "none", JS starts a second transfer, and two
        // downloads race for the same file.
        ModelDownloader.shared.adoptExistingTasks()
        runSelfTestIfRequested()
        runDownloadProbeIfRequested()
        // Drop the model when we go to the background. iOS kills the largest-footprint suspended app
        // first, and a 2.5 GB mapping makes us that app. mmap keeps the reload cheap.
        NotificationCenter.default.addObserver(
            self, selector: #selector(appDidEnterBackground),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        // A quick trip to background (photo picker, permission dialog, app switcher) must not cut
        // off an answer that is one token from done (audit T59, 2026-09-25).
        NotificationCenter.default.addObserver(
            self, selector: #selector(appWillEnterForeground),
            name: UIApplication.willEnterForegroundNotification, object: nil)
        // Memory warning drops the 210 MB embedding model (mmap reload is cheap); the chat model is
        // left alone so an in-flight answer is never cut. The next embed() reloads on demand.
        NotificationCenter.default.addObserver(
            self, selector: #selector(appDidReceiveMemoryWarning),
            name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
    }

    @objc private func appDidReceiveMemoryWarning() {
        engine.releaseEmbed()
    }

    /**
     * DEBUG-ONLY self-benchmark, triggered by dropping a marker file into the app container:
     *   Documents/maik-selftest
     *
     * iOS has no JS console reachable from a Mac CLI, so without this the only way to measure
     * on-device speed is a human reading numbers off the screen. The marker is deleted after the run
     * so it never repeats, and the whole thing is compiled out of release builds.
     */
    /// Retained for the life of the probe; a local would be released mid-transfer.
    private var dlProbe: DownloadProbe?

    /**
     * DEBUG-ONLY download diagnostic, same marker-file trick as the self-test:
     *   Documents/maik-dlprobe
     *
     * Answers the one question that decides the downloader design - is the iOS background transfer
     * throttle PER TASK (chunked ranges recover the speed) or PER SESSION (they cannot)? See
     * DownloadProbe for the reasoning and how to read the output.
     */
    private func runDownloadProbeIfRequested() {
        #if DEBUG
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        let marker = docs.appendingPathComponent("maik-dlprobe")
        guard FileManager.default.fileExists(atPath: marker.path) else { return }
        try? FileManager.default.removeItem(at: marker)
        guard let u = URL(string: "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf?download=true") else { return }
        let p = DownloadProbe(url: u)
        dlProbe = p
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 2) { p.run() }
        #endif
    }

    private func runSelfTestIfRequested() {
        #if DEBUG
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        let marker = docs.appendingPathComponent("maik-selftest")
        guard FileManager.default.fileExists(atPath: marker.path) else { return }
        try? FileManager.default.removeItem(at: marker)

        let modelName = "medgemma-1.5-4b-it-Q4_K_M.gguf"
        let path = ModelDownloader.pathFor(modelName).path
        guard FileManager.default.fileExists(atPath: path) else {
            llamaPerf("SELFTEST model missing at \(path)")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            let tLoad = Date()
            do {
                // -1 = every layer on Metal, which is the whole point of measuring on iOS.
                try self.engine.load(path: path, nCtx: 4096, nThreads: 4, nGpuLayers: -1)
            } catch {
                llamaPerf("SELFTEST load FAILED \(error)")
                return
            }
            llamaPerf("SELFTEST load_ms=\(Int(Date().timeIntervalSince(tLoad) * 1000))")

            let qs = ["first-line treatment of diabetic ketoacidosis in an adult",
                      "dose of IV magnesium sulphate in severe asthma in an adult"]
            for (i, q) in qs.enumerated() {
                let sem = DispatchSemaphore(value: 0)
                let t0 = Date()
                self.engine.generate(system: "You are MaiK, clinical decision support for doctors. Answer in markdown: one-line bottom line, then short bullets.",
                                     user: q, nPredict: 120, temperature: 0, seed: 0, onToken: nil) { r in
                    switch r {
                    case .success(let g):
                        llamaPerf("SELFTEST q\(i + 1) total_ms=\(Int(Date().timeIntervalSince(t0) * 1000)) chars=\(g.text.count) reused=\(g.reusedTokens) draft=\(g.draftAccepted)/\(g.draftProposed)")
                    case .failure(let e):
                        llamaPerf("SELFTEST q\(i + 1) FAILED \(e)")
                    }
                    sem.signal()
                }
                sem.wait()
            }
            llamaPerf("SELFTEST done")
        }
        #endif
    }

    @objc private func appDidEnterBackground() {
        idleTimer?.invalidate(); idleTimer = nil
        if engine.isGenerating {
            beginBackgroundGrace()
        } else {
            engine.cancel()
            // Queued behind the in-flight generation on the engine's work queue, never freed under it (T12).
            engine.release { [weak self] in self?.notifyListeners("llamaReleased", data: ["reason": "background"]) }
        }
    }

    /* BACKGROUND GRACE (audit T59, 2026-09-25).
     *
     * Backgrounding used to cancel + release immediately, throwing away an answer that might be one
     * token from done. If a generation is in flight when we background, keep the process alive with
     * beginBackgroundTask and let it run. bgGraceSeconds is the ceiling: 25s, comfortably under iOS's
     * ~30s background-task budget, after which we cancel and release ourselves rather than wait for
     * the OS to kill us mid-write. release() is already an async barrier on the engine's serial `work`
     * queue (T12), so queuing it right after cancel() is safe even while the decode loop is still
     * spinning down.
     *
     * bgGracePending marks "a background task is open, waiting on either the deadline or the
     * generation finishing" - owned by the main queue only (Timer callbacks, the foreground
     * notification, and the two places below that clear it all run there).
     */
    private static let bgGraceSeconds: TimeInterval = 25
    private var bgTaskID: UIBackgroundTaskIdentifier = .invalid
    private var bgDeadlineTimer: Timer?
    private var bgGracePending = false

    private func beginBackgroundGrace() {
        let id = UIApplication.shared.beginBackgroundTask(withName: "maik-answer") { [weak self] in
            // Expiration: iOS suspends us regardless of the deadline. Tear down right now.
            DispatchQueue.main.async { self?.bgDeadlineFired() }
        }
        guard id != .invalid else {
            // No background time granted (e.g. already out of budget) - fall back to today's behaviour.
            engine.cancel()
            engine.release { [weak self] in self?.notifyListeners("llamaReleased", data: ["reason": "background"]) }
            return
        }
        bgTaskID = id
        bgGracePending = true
        bgDeadlineTimer?.invalidate()
        bgDeadlineTimer = Timer.scheduledTimer(withTimeInterval: Self.bgGraceSeconds, repeats: false) { [weak self] _ in
            self?.bgDeadlineFired()
        }
    }

    /// Deadline (or expiration handler) fired while still backgrounded: stop waiting on the answer.
    private func bgDeadlineFired() {
        guard bgGracePending else { return }
        bgGracePending = false
        bgDeadlineTimer?.invalidate(); bgDeadlineTimer = nil
        engine.cancel()
        engine.release { [weak self] in
            self?.notifyListeners("llamaReleased", data: ["reason": "background"])
            DispatchQueue.main.async { self?.endBackgroundTask() }
        }
    }

    @objc private func appWillEnterForeground() {
        guard bgGracePending else { return }
        // Cancel the deadline only - the answer is allowed to finish now. Do NOT release here; the
        // background task is ended from generate()/generateWithImage()'s own completion once the
        // answer actually lands (endBackgroundTaskIfGracePending below).
        bgDeadlineTimer?.invalidate(); bgDeadlineTimer = nil
    }

    private func endBackgroundTaskIfGracePending() {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.bgGracePending else { return }
            self.bgGracePending = false
            self.bgDeadlineTimer?.invalidate(); self.bgDeadlineTimer = nil
            // Finished while STILL in the background: drop the model now (the reason the background
            // path releases at all), then end the task. Back in the foreground: keep it warm.
            if UIApplication.shared.applicationState == .background {
                self.engine.release { [weak self] in
                    self?.notifyListeners("llamaReleased", data: ["reason": "background"])
                    DispatchQueue.main.async { self?.endBackgroundTask() }
                }
            } else {
                self.endBackgroundTask()
            }
        }
    }

    private func endBackgroundTask() {
        guard bgTaskID != .invalid else { return }
        UIApplication.shared.endBackgroundTask(bgTaskID)
        bgTaskID = .invalid
    }

    /* IDLE RELEASE.
     *
     * The model used to stay resident between questions for the whole time the app was open, holding
     * its Metal buffers. Those are dirty pages that cost power to keep alive and bring the app closer
     * to a jetsam kill, for a model that may not be asked anything again.
     *
     * mmap makes the reload cheap, so the trade is clearly worth it: a couple of seconds on the next
     * question against not holding a multi-GB GPU allocation open while a clinician reads the answer.
     *
     * 180 s here is only a BACKSTOP (audit T60, 2026-09-25): the JS layer (maik-local.js) owns the
     * real 3-minute idle-release policy. Native firing first would silently override it, so this is
     * kept a beat above JS's own timer and only catches JS not running the timer at all.
     */
    private var idleTimer: Timer?
    private static let idleSeconds: TimeInterval = 180

    private func armIdleRelease() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.idleTimer?.invalidate()
            self.idleTimer = Timer.scheduledTimer(withTimeInterval: Self.idleSeconds, repeats: false) { [weak self] _ in
                guard let self, !self.engine.isGenerating else { return }
                llamaPerf("PERF idle release after \(Int(Self.idleSeconds))s")
                self.engine.release { [weak self] in self?.notifyListeners("llamaReleased", data: ["reason": "idle"]) }
            }
        }
    }

    // MARK: - Capability

    @objc func available(_ call: CAPPluginCall) {
        // debugBuild lets the experimental gate open itself on a development build only. Without it
        // there is no way to reach this feature on a device: SMD_XACCESS needs a server-issued code,
        // and iOS has no JS console to set a bypass by hand. Release builds report false, so the
        // access code is still required in production.
        var isDebug = false
        #if DEBUG
        isDebug = true
        #endif
        /* availableMemory: how much this PROCESS may still allocate before jetsam kills it.
         *
         * os_proc_available_memory() is the iOS equivalent of the question "will a 2.5 GB model fit",
         * and it already accounts for the increased-memory-limit entitlement. On Android the same
         * field comes from ActivityManager.MemoryInfo.availMem. Reported so the JS layer can refuse
         * the load with an honest message rather than letting the OS kill the app mid-load, which
         * looks like a crash to the clinician. 0 means "could not tell" and carries no opinion.
         */
        let avail = Int(os_proc_available_memory())
        call.resolve([
            "available": true,                     // the XCFramework is linked at build time
            "debugBuild": isDebug,
            "loaded": engine.isLoaded,
            // On-phone search (EmbeddingGemma 2): the JS tier feature-detects `L.embed` itself, and
            // reads this field as a second signal. True exactly when this build ships the method below.
            "embed": true,
            "availableMemory": avail,
            // Total RAM on the device (audit T61, 2026-09-25) - JS uses this alongside availableMemory
            // to size which model shard to offer, not just whether one currently fits.
            "totalMemory": Int(ProcessInfo.processInfo.physicalMemory),
            // HARD: os_proc_available_memory() is what jetsam enforces. Exceed it and the app is
            // killed, so JS may refuse the load outright.
            "memoryIsHardLimit": true,
            "defaultNCtx": Int(LlamaEngine.defaultNCtx),
            "defaultNPredict": Int(LlamaEngine.defaultNPredict)
        ])
    }

    // MARK: - Model lifecycle

    @objc func load(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), !path.isEmpty else {
            call.reject("Missing path", LlamaErr.badArguments.rawValue); return
        }
        let nCtx = Int32(call.getInt("nCtx") ?? Int(LlamaEngine.defaultNCtx))
        let nThreads = Int32(call.getInt("nThreads") ?? Self.defaultThreads())
        // -1 = offload every layer to Metal (the big A17 win). See LlamaEngine: this is the
        // calibration knob to step down if peak footprint crowds the jetsam ceiling.
        let nGpuLayers = Int32(call.getInt("nGpuLayers") ?? -1)
        // Perf plan (2026-09-21): q8_0 KV + flash attention (default on), prefill batch knobs, and the
        // optional speculative-decoding draft. See LlamaEngine.load for what each does.
        let kvQ8 = call.getBool("kvQ8") ?? true
        let flashAttn = call.getBool("flashAttn") ?? true
        let nBatch = Int32(call.getInt("nBatch") ?? 0)
        let nUbatch = Int32(call.getInt("nUbatch") ?? 0)
        let draftPath = call.getString("draftPath") ?? ""

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            do {
                try self.engine.load(path: path, nCtx: nCtx, nThreads: nThreads, nGpuLayers: nGpuLayers,
                                     kvQ8: kvQ8, flashAttn: flashAttn, nBatch: nBatch, nUbatch: nUbatch,
                                     draftPath: draftPath)
                call.resolve(["loaded": true, "nCtx": Int(nCtx), "nThreads": Int(nThreads),
                              "kvQ8": kvQ8, "flashAttn": flashAttn, "draft": !draftPath.isEmpty])
            } catch let e as LlamaError {
                self.notifyListeners("llamaError", data: ["code": e.code.rawValue, "message": e.detail])
                call.reject(e.detail, e.code.rawValue)
            } catch {
                call.reject(error.localizedDescription, LlamaErr.generationFailure.rawValue)
            }
        }
    }

    /**
     * Answer a question about one or more IMAGES, entirely on device.
     *
     * `mmproj` is the projector path for the SAME pack as the loaded model. Nothing here can detect a
     * mismatched pair - a MedGemma projector on a Gemma model yields confident nonsense rather than an
     * error - so the JS registry owns the pairing and passes both from one pack.
     *
     * Images are passed as FILE PATHS, never base64. A phone photo is several MB and routing it
     * through the Capacitor bridge as a string is what made the old model downloader unusable; mtmd
     * reads the file directly.
     */
    @objc func generateWithImage(_ call: CAPPluginCall) {
        guard let prompt = call.getString("prompt"), !prompt.isEmpty else {
            call.reject("Missing prompt", LlamaErr.badArguments.rawValue); return
        }
        guard let mmproj = call.getString("mmproj"), !mmproj.isEmpty else {
            call.reject("Missing mmproj (the vision add-on is not downloaded)", LlamaErr.badArguments.rawValue); return
        }
        // Accept one path or several; normalise to an array so the plugin has a single code path.
        var paths: [String] = call.getArray("images", String.self) ?? []
        if let one = call.getString("image"), !one.isEmpty { paths.append(one) }
        paths = paths.map { $0.hasPrefix("file://") ? String($0.dropFirst(7)) : $0 }
        guard !paths.isEmpty else {
            call.reject("Missing image", LlamaErr.badArguments.rawValue); return
        }
        for p in paths where !FileManager.default.fileExists(atPath: p) {
            call.reject("Image not found: \(p)", LlamaErr.badArguments.rawValue); return
        }

        let system = call.getString("system") ?? ""
        let nPredict = Int32(call.getInt("nPredict") ?? Int(LlamaEngine.defaultNPredict))
        let temperature = Float(call.getDouble("temperature") ?? 0.0)
        let seed = UInt32(truncatingIfNeeded: call.getInt("seed") ?? 0)
        let stream = call.getBool("stream") ?? true

        let t0 = Date()
        let batcher: TokenBatcher? = stream
            ? TokenBatcher({ [weak self] text, count in self?.notifyListeners("llamaToken", data: ["text": text, "count": count]) })
            : nil
        let onToken: ((String) -> Void)? = batcher.map { b in { piece in b.add(piece) } }

        engine.generateWithImages(system: system, user: prompt, imagePaths: paths, mmprojPath: mmproj,
                                  nPredict: nPredict, temperature: temperature, seed: seed,
                                  onToken: onToken) { [weak self] result in
            batcher?.flush()   // the last pieces land before the promise settles
            // If backgrounding let this generation run past its deadline (T59), the answer landed:
            // release the background task we borrowed to finish it.
            self?.endBackgroundTaskIfGracePending()
            switch result {
            case .success(let g):
                self?.armIdleRelease()
                call.resolve(["text": g.text, "ms": Int(Date().timeIntervalSince(t0) * 1000), "images": paths.count, "perf": g.dict])
            case .failure(let err):
                let e = err as? LlamaError ?? LlamaError(.generationFailure, err.localizedDescription)
                self?.notifyListeners("llamaError", data: ["code": e.code.rawValue, "message": e.detail])
                call.reject(e.detail, e.code.rawValue)
            }
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let prompt = call.getString("prompt"), !prompt.isEmpty else {
            call.reject("Missing prompt", LlamaErr.badArguments.rawValue); return
        }
        let system = call.getString("system") ?? ""
        let nPredict = Int32(call.getInt("nPredict") ?? Int(LlamaEngine.defaultNPredict))
        let temperature = Float(call.getDouble("temperature") ?? 0.0)   // greedy default
        let seed = UInt32(truncatingIfNeeded: call.getInt("seed") ?? 0)
        let stream = call.getBool("stream") ?? true
        let prefillEmptyThink = call.getBool("prefillEmptyThink") ?? false
        let grammar = call.getString("grammar")   // GBNF, root rule "root" (Edge router); nil = unconstrained
        // Forced prefix + pick (Edge router, A0.3): { prefix, choices: ["0","1",...], suffix }. One prefill,
        // no decode loop; resolves { text: prefix + choice + suffix, p }. A choice that is not one token
        // falls back to grammar generation.
        var pick: Pick? = nil
        if let o = call.getObject("pick"), let ch = o["choices"] as? [String], !ch.isEmpty {
            pick = Pick(prefix: o["prefix"] as? String ?? "", choices: ch, suffix: o["suffix"] as? String ?? "")
        }

        let t0 = Date()
        let batcher: TokenBatcher? = stream
            ? TokenBatcher({ [weak self] text, count in self?.notifyListeners("llamaToken", data: ["text": text, "count": count]) })
            : nil
        let onToken: ((String) -> Void)? = batcher.map { b in { piece in b.add(piece) } }

        engine.generate(system: system, user: prompt, nPredict: nPredict, temperature: temperature,
                        seed: seed, prefillEmptyThink: prefillEmptyThink, grammar: grammar, pick: pick, onToken: onToken) { [weak self] result in
            batcher?.flush()   // the last pieces land before the promise settles
            // If backgrounding let this generation run past its deadline (T59), the answer landed:
            // release the background task we borrowed to finish it.
            self?.endBackgroundTaskIfGracePending()
            switch result {
            case .success(let g):
                self?.armIdleRelease()
                var out: [String: Any] = ["text": g.text, "ms": Int(Date().timeIntervalSince(t0) * 1000), "perf": g.dict]
                if let p = g.p { out["p"] = p }
                call.resolve(out)
            case .failure(let err):
                let e = err as? LlamaError ?? LlamaError(.generationFailure, err.localizedDescription)
                self?.notifyListeners("llamaError", data: ["code": e.code.rawValue, "message": e.detail])
                call.reject(e.detail, e.code.rawValue)
            }
        }
    }

    /**
     * Embed one short text on device for on-phone search (kb/ai/embed-local.js).
     *
     * `text` is the raw question (JS truncates to 500 chars; native caps at embedMaxChars). `kind`
     * selects the bank prefix: "query" (default) embeds a question, "doc" a document. Resolves
     * { vector: [768 L2-normalised floats] }. The pack path comes from ModelDownloader, the same
     * downloader + sha-checked file the Settings row downloads — never a bridge upload.
     *
     * Never runs while a chat generation is active (rejects "busy"); the embed model stays mmapped
     * between calls and its per-call context is freed before resolving.
     */
    @objc func embed(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let kind = call.getString("kind") ?? "query"
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("Missing text", LlamaErr.badArguments.rawValue); return
        }
        let path = ModelDownloader.pathFor(LlamaEngine.embedFileName).path
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            do {
                let v = try self.engine.embed(path: path, text: text, kind: kind)
                call.resolve(["vector": v])
            } catch let e as LlamaError {
                self.notifyListeners("llamaError", data: ["code": e.code.rawValue, "message": e.detail])
                call.reject(e.detail, e.code.rawValue)
            } catch {
                call.reject(error.localizedDescription, LlamaErr.generationFailure.rawValue)
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        engine.cancel()
        call.resolve()
    }

    @objc func release(_ call: CAPPluginCall) {
        engine.cancel()
        // Resolved once the model is actually freed, after any in-flight generation returned (T12).
        engine.release { call.resolve(["released": true]) }
    }

    /// Free the embedding model only (owner 2026-11-30: "only one run at a time"). JS calls it once the book search is
    /// done, so the chat model answers with the meaning-search model out of memory. The next embed() reloads it (mmap,
    /// a few ms). Queued on the same serial queue as generation, so it never frees under an in-flight embed.
    @objc func releaseEmbed(_ call: CAPPluginCall) {
        engine.releaseEmbed { call.resolve(["released": true]) }
    }

    // MARK: - Background model download (background URLSession)
    //
    // These five mirror the Android plugin exactly, so maik-models.js takes the same native path on
    // both platforms. Without them iOS silently fell back to the JS chunk loop, which is why the
    // iPhone download was crawling while Android finished in under a minute.

    @objc func downloadStart(_ call: CAPPluginCall) {
        guard let url = call.getString("url"), let name = call.getString("name"),
              !url.isEmpty, !name.isEmpty else {
            call.reject("Missing url or name", LlamaErr.badArguments.rawValue); return
        }
        do {
            // `total` comes from the model registry. Without it the file cannot be split into ranged
            // parts, and a chunked transfer is the whole reason iOS reaches Android's speed here.
            let total = Int64(call.getDouble("total") ?? 0)
            let id = try ModelDownloader.shared.start(url: url, name: name, total: total)
            call.resolve(["id": id, "path": ModelDownloader.pathFor(name).path])
        } catch let e as LlamaError {
            call.reject(e.detail, e.code.rawValue)
        } catch {
            call.reject(error.localizedDescription, LlamaErr.modelDownloadFailed.rawValue)
        }
    }

    @objc func downloadStatus(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.resolve(["state": "none", "freeBytes": ModelDownloader.freeBytes()]); return
        }
        call.resolve(ModelDownloader.shared.status(name: name))
    }

    @objc func downloadCancel(_ call: CAPPluginCall) {
        if let name = call.getString("name") { ModelDownloader.shared.cancel(name: name) }
        call.resolve()
    }

    @objc func modelPath(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("Missing name", LlamaErr.badArguments.rawValue); return
        }
        // `partial` matters because `bytes` CANNOT answer "is it complete": the chunked downloader
        // preallocates the final file at full length, so an unfinished model measures full size.
        call.resolve(["path": ModelDownloader.pathFor(name).path,
                      "bytes": ModelDownloader.sizeOf(name),
                      "partial": ModelDownloader.isPartial(name),
                      "freeBytes": ModelDownloader.freeBytes()])
    }

    @objc func modelDelete(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("Missing name", LlamaErr.badArguments.rawValue); return
        }
        call.resolve(["ok": ModelDownloader.shared.delete(name: name)])
    }

    /**
     * SHA-256 of a downloaded model, computed natively (QA sheet SMD-03, 2026-09-27).
     *
     * The JS side never marks a pack "Downloaded" until this matches the registry's hash. Hashing in
     * JS would mean reading 2.5 GB back through the bridge (why maik-models.js avoided it); here the
     * file is streamed in 8 MiB reads on a background queue, so memory stays flat and the UI thread
     * is untouched. Resolves { sha256, bytes }; rejects when the file is missing or unreadable.
     */
    @objc func modelVerify(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("Missing name", LlamaErr.badArguments.rawValue); return
        }
        let url = ModelDownloader.pathFor(name)
        DispatchQueue.global(qos: .utility).async {
            guard let fh = try? FileHandle(forReadingFrom: url) else {
                call.reject("model file not found", "model-missing"); return
            }
            defer { try? fh.close() }
            var hasher = SHA256()
            var total: Int64 = 0
            while true {
                let more: Bool = autoreleasepool {
                    let d = fh.readData(ofLength: 8 << 20)
                    if d.isEmpty { return false }
                    hasher.update(data: d)
                    total += Int64(d.count)
                    return true
                }
                if !more { break }
            }
            let hex = hasher.finalize().map { String(format: "%02x", $0) }.joined()
            call.resolve(["sha256": hex, "bytes": total])
        }
    }

    // MARK: - Storage

    /**
     * Mark a downloaded model directory as excluded from iCloud/iTunes backup.
     *
     * @capacitor/filesystem `Directory.Data` maps to Documents on iOS, which IS backed up. A 2.5 GB
     * re-downloadable model must never enter a user's iCloud backup. `path` is relative to that
     * same Data directory, so the JS side passes exactly what it downloaded into. Mirrors what
     * capacitor-whisper's ModelStore does for its own directory.
     */
    @objc func excludeFromBackup(_ call: CAPPluginCall) {
        guard let rel = call.getString("path"), !rel.isEmpty else {
            call.reject("Missing path", LlamaErr.badArguments.rawValue); return
        }
        guard let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else {
            call.reject("No documents directory", LlamaErr.badArguments.rawValue); return
        }
        var url = base.appendingPathComponent(rel, isDirectory: true)
        do {
            if !FileManager.default.fileExists(atPath: url.path) {
                try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            }
            var rv = URLResourceValues()
            rv.isExcludedFromBackup = true
            try url.setResourceValues(rv)
            call.resolve(["ok": true, "absolutePath": url.path])
        } catch {
            call.reject(error.localizedDescription, LlamaErr.badArguments.rawValue)
        }
    }

    /**
     * Big cores only. On an A17 Pro (2 performance + 4 efficiency) putting matmul on the efficiency
     * cores makes generation slower, not faster, because every step waits on the slowest thread.
     */
    private static func defaultThreads() -> Int {
        max(2, min(4, ProcessInfo.processInfo.activeProcessorCount / 2))
    }
}
