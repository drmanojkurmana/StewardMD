package in.stewardmd.maikbook;

import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * MaiK offline book search in Rust on Android (owner 2026-12-13: Android on the same Rust book as iPhone).
 * Mirrors ios/Sources/MaikBookPlugin/MaikBookPlugin.swift 1:1, exposed to JS as {@code Capacitor.Plugins.MaikBook}:
 *   open({ mbx, book })  paths or file:// URIs   -> {}
 *   search({ req })      JSON string             -> { json }   {"hits":[[score,row],...]}
 *   rows({ ids })        JSON string "[1,2]"     -> { json }   {"rows":["<json line>",...]}
 *   openVec({ path, dims })                      -> {}
 *   vecSearch({ req })   JSON {q,k,scale}        -> { json }   {"hits":[[cosine,row],...]}
 *   close()
 * The index, the book and the vectors are memory-mapped by the Rust core, so the ~560 MB never enters the WebView's
 * memory. Every call runs on one background thread: searches never block the UI and never overlap on the handle.
 */
@CapacitorPlugin(name = "MaikBook")
public class MaikBookPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private long handle = 0;

    private static String path(String s) {
        if (s != null && s.startsWith("file://")) {
            String p = Uri.parse(s).getPath();
            if (p != null) return p;
        }
        return s;
    }

    private boolean libOk(PluginCall call) {
        String e = MaikBookNative.loadError();
        if (e == null) return true;
        call.reject("native book search is not available on this phone: " + e);
        return false;
    }

    private void closeHandle() {
        if (handle != 0) { MaikBookNative.close(handle); handle = 0; }
    }

    @PluginMethod
    public void open(final PluginCall call) {
        final String mbx = call.getString("mbx"), book = call.getString("book");
        if (mbx == null || book == null) { call.reject("mbx and book are required"); return; }
        if (!libOk(call)) return;
        worker.execute(() -> {
            try {
                closeHandle();
                handle = MaikBookNative.open(path(mbx), path(book));
                call.resolve();
            } catch (Throwable t) {
                handle = 0;
                call.reject(t.getMessage() != null ? t.getMessage() : "could not open the book");
            }
        });
    }

    private interface Fn { String run(long h, String arg); }

    private void run(final PluginCall call, final String key, final Fn fn) {
        final String arg = call.getString(key);
        if (arg == null) { call.reject(key + " is required"); return; }
        if (!libOk(call)) return;
        worker.execute(() -> {
            if (handle == 0) { call.reject("book not open"); return; }
            try {
                String out = fn.run(handle, arg);
                if (out == null) { call.reject("no result"); return; }
                JSObject r = new JSObject();
                r.put("json", out);
                call.resolve(r);
            } catch (Throwable t) {
                call.reject(t.getMessage() != null ? t.getMessage() : "native book call failed");
            }
        });
    }

    @PluginMethod
    public void search(PluginCall call) { run(call, "req", MaikBookNative::search); }

    @PluginMethod
    public void rows(PluginCall call) { run(call, "ids", MaikBookNative::rows); }

    @PluginMethod
    public void vecSearch(PluginCall call) { run(call, "req", MaikBookNative::vecSearch); }

    @PluginMethod
    public void openVec(final PluginCall call) {
        final String p = call.getString("path");
        final Integer dims = call.getInt("dims");
        if (p == null || dims == null) { call.reject("path and dims are required"); return; }
        if (!libOk(call)) return;
        worker.execute(() -> {
            if (handle == 0) { call.reject("book not open"); return; }
            try {
                String e = MaikBookNative.openVec(handle, path(p), dims);
                if (e != null) call.reject(e); else call.resolve();
            } catch (Throwable t) {
                call.reject(t.getMessage() != null ? t.getMessage() : "could not open the vectors");
            }
        });
    }

    @PluginMethod
    public void close(final PluginCall call) {
        worker.execute(() -> {
            try { if (MaikBookNative.loadError() == null) closeHandle(); } catch (Throwable ignored) {}
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        worker.execute(() -> { try { if (MaikBookNative.loadError() == null) closeHandle(); } catch (Throwable ignored) {} });
        worker.shutdown();
    }
}
