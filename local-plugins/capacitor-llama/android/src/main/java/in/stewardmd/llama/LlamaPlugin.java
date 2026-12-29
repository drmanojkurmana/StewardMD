package in.stewardmd.llama;

import android.os.Build;
import android.os.PowerManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * On-device LLM inference for MaiK's offline answer engine (Android).
 * Exposed to JS as {@code Capacitor.Plugins.Llama} — mirrors the iOS {@code LlamaPlugin} 1:1.
 *
 * The prompt and the answer never leave the device. Only the GGUF MODEL file is downloaded (once,
 * by the JS layer via @capacitor/filesystem with a pinned SHA-256 per shard); this plugin only ever
 * reads it from a local path.
 *
 * Methods (Promise): available, load, generate, embed, cancel, release.
 * Events: llamaToken {text, count}, llamaError {code, message}. A llamaToken event may carry several
 * pieces concatenated; {@code count} says how many (see TokenBatcher).
 *
 * No permissions are declared: no mic, no camera, no storage. INTERNET belongs to the host app.
 */
@CapacitorPlugin(name = "Llama")
public class LlamaPlugin extends Plugin {

    private LlamaEngine engine;
    private ModelDownloader downloader;
    /** Single thread: llama.cpp contexts are not thread-safe and the engine serialises anyway. */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    /** Delayed cancel+release for a pause that catches a generation mid-answer (audit T59, 2026-09-25). */
    private final ScheduledExecutorService pauseScheduler = Executors.newSingleThreadScheduledExecutor();
    private ScheduledFuture<?> pendingPauseRelease;
    /** Flush timer for {@link TokenBatcher}. */
    private final ScheduledExecutorService tokenFlush = Executors.newSingleThreadScheduledExecutor();
    static final int TOKEN_FLUSH_MS = 40;

    /**
     * TOKEN BATCHING (energy, 2026-09-25), mirrors the iOS TokenBatcher. One WebView JS evaluation per
     * token was wasted work: JS repaints at most every 66 ms (PAINT_MS in maik-local.js) and only ever
     * appends {@code text}. The first piece goes out at once, so time-to-first-token is unchanged; later
     * pieces are coalesced and sent every TOKEN_FLUSH_MS. The caller must flush() before it resolves or
     * rejects, so the last text always lands before the promise does. Events are sent under the lock,
     * so they can never reorder.
     */
    private final class TokenBatcher implements LlamaNative.TokenSink {
        private final StringBuilder buf = new StringBuilder();
        private int count = 0;
        private boolean sentFirst = false, scheduled = false;

        @Override public synchronized void onToken(String piece) {
            buf.append(piece); count++;
            if (!sentFirst) { sentFirst = true; flush(); return; }
            if (scheduled) return;
            scheduled = true;
            try { tokenFlush.schedule(this::tick, TOKEN_FLUSH_MS, TimeUnit.MILLISECONDS); }
            catch (Throwable t) { scheduled = false; flush(); }
        }

        private synchronized void tick() { scheduled = false; flush(); }

        synchronized void flush() {
            if (count == 0) return;
            String text = buf.toString(); int n = count;
            buf.setLength(0); count = 0;
            notifyListeners("llamaToken", new JSObject().put("text", text).put("count", n));
        }
    }
    private static final long PAUSE_GRACE_SECONDS = 20;

    @Override
    public void load() {
        engine = new LlamaEngine();
        downloader = new ModelDownloader(getContext());
        // Memory pressure drops the 210 MB embedding model (mmap reload is cheap); the chat model is
        // left alone so an in-flight answer is never cut. Mirrors the iOS memory-warning observer.
        try {
            getContext().registerComponentCallbacks(new android.content.ComponentCallbacks2() {
                @Override public void onConfigurationChanged(android.content.res.Configuration c) {}
                @Override public void onLowMemory() { worker.execute(engine::releaseEmbed); }
                @Override public void onTrimMemory(int level) {
                    if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) worker.execute(engine::releaseEmbed);
                }
            });
        } catch (Throwable ignore) {}
    }

    // MARK: - Background model download (system DownloadManager)

    /**
     * Start a background download. Survives the app being backgrounded or killed, resumes across
     * network changes, shows a system notification. The JS side persists the returned id so it can
     * re-attach to a transfer that outlived the app.
     */
    @PluginMethod
    public void downloadStart(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name");
        if (url == null || url.isEmpty() || name == null || name.isEmpty()) {
            call.reject("Missing url or name", LlamaErr.BAD_ARGUMENTS.code); return;
        }
        try {
            long id = downloader.start(url, name, call.getString("title"));
            call.resolve(new JSObject().put("id", String.valueOf(id))
                .put("path", downloader.pathFor(name).getAbsolutePath()));
        } catch (LlamaException e) {
            call.reject(e.detail, e.err.code);
        }
    }

    @PluginMethod
    public void downloadStatus(PluginCall call) {
        String idStr = call.getString("id");
        String name = call.getString("name");
        JSObject out = new JSObject();
        if (name != null) {
            out.put("onDisk", downloader.sizeOf(name));
            out.put("path", downloader.pathFor(name).getAbsolutePath());
            // Report the id the OS is still carrying, so a caller that lost its own copy (app
            // relaunch, cleared JS state) adopts THIS transfer instead of starting a second.
            long live = downloader.liveIdFor(name);
            if (live >= 0) out.put("liveId", String.valueOf(live));
        }
        out.put("freeBytes", downloader.freeBytes());
        if (idStr == null) { call.resolve(out.put("state", "none")); return; }
        long id;
        try { id = Long.parseLong(idStr); } catch (Throwable t) { call.resolve(out.put("state", "none")); return; }
        ModelDownloader.Status s = downloader.status(id);
        /* `live` = the OS is still carrying this transfer.
         *
         * The semantics differ from iOS on purpose. DownloadManager owns the transfer, so PAUSED here
         * is a genuinely live download waiting for a network - restarting it would be wrong. On iOS
         * "paused" is what status() reports when NO task exists and only committed parts remain, which
         * is the post-relaunch state. The JS layer cannot tell those apart from the state string, so
         * each platform says which it means.
         */
        boolean live = "running".equals(s.state) || "pending".equals(s.state) || "paused".equals(s.state);
        call.resolve(out.put("state", s.state).put("bytes", s.bytes).put("total", s.total)
            .put("live", live)
            .put("reason", s.reason).put("localPath", s.path));
    }

    @PluginMethod
    public void downloadCancel(PluginCall call) {
        String idStr = call.getString("id");
        if (idStr != null) {
            try { downloader.cancel(Long.parseLong(idStr)); } catch (Throwable ignore) {}
        }
        call.resolve();
    }

    /** Absolute path (and current size) of a model file, whether or not it exists yet. */
    @PluginMethod
    public void modelPath(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("Missing name", LlamaErr.BAD_ARGUMENTS.code); return; }
        call.resolve(new JSObject().put("path", downloader.pathFor(name).getAbsolutePath())
            .put("bytes", downloader.sizeOf(name)).put("freeBytes", downloader.freeBytes()));
    }

    @PluginMethod
    public void modelDelete(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("Missing name", LlamaErr.BAD_ARGUMENTS.code); return; }
        call.resolve(new JSObject().put("ok", downloader.delete(name)));
    }

    /**
     * SHA-256 of a downloaded model, computed natively (QA sheet SMD-03, 2026-09-27). The JS side
     * marks a pack installed only when this matches the registry. Runs on its own thread (not
     * `worker`, which serves inference), streaming 8 MiB reads so memory stays flat.
     */
    @PluginMethod
    public void modelVerify(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("Missing name", LlamaErr.BAD_ARGUMENTS.code); return; }
        final java.io.File f = downloader.pathFor(name);
        new Thread(() -> {
            try (java.io.InputStream in = new java.io.BufferedInputStream(new java.io.FileInputStream(f), 1 << 20)) {
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
                byte[] buf = new byte[8 << 20];
                long total = 0; int n;
                while ((n = in.read(buf)) > 0) { md.update(buf, 0, n); total += n; }
                StringBuilder hex = new StringBuilder(64);
                for (byte b : md.digest()) hex.append(String.format("%02x", b & 0xff));
                call.resolve(new JSObject().put("sha256", hex.toString()).put("bytes", total));
            } catch (java.io.FileNotFoundException e) {
                call.reject("model file not found", "model-missing");
            } catch (Exception e) {
                call.reject("could not read the model file: " + e.getMessage(), "model-verify-failed");
            }
        }, "llama-verify").start();
    }

    private static final long REPACK_SPARE = 3L << 30;

    /** Free + reclaimable bytes, or 0 when Android will not say. */
    private long availMem() {
        try {
            android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
            ((android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE)).getMemoryInfo(mi);
            return mi.availMem;
        } catch (Throwable t) { return 0; }
    }

    /** Raised by every cancel, so a run still waiting on the worker knows it was stopped before it started. */
    private final java.util.concurrent.atomic.AtomicInteger cancels = new java.util.concurrent.atomic.AtomicInteger();

    private void cancelRuns() {
        cancels.incrementAndGet();
        engine.cancel();
    }

    /** On the worker, before a run: true when it was cancelled while queued. Clear first, then check, so a cancel
     *  landing in between is still seen by the token loop. */
    private boolean cancelledWhileQueued(int queuedAt) {
        if (engine.isAvailable()) LlamaNative.clearCancel();
        return cancels.get() != queuedAt;
    }

    /** Is on-device inference possible on this build/ABI at all? Cheap, synchronous. */
    @PluginMethod
    public void available(PluginCall call) {
        boolean isDebug = false;
        try {
            isDebug = (getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        } catch (Throwable ignore) {}
        /* availableMemory is the whole reason on-device answers sometimes never arrive.
         *
         * Measured on a Pixel 9 (12 GB total): MemAvailable dropped to 176 MB while a 2.83 GB model
         * was selected. The model loaded to 3.4 GB resident, the kernel evicted it, it reloaded, and
         * the answer never came - a load/evict cycle that presents to the clinician as a hang.
         *
         * ActivityManager.MemoryInfo.availMem is the closest thing to /proc/meminfo MemAvailable that
         * an app can read. Reported so the JS layer can refuse the load with an honest message
         * instead of hanging. 0 means "could not tell", and the caller must treat that as no opinion
         * rather than as no memory.
         */
        long availMem = 0;
        // totalMem (audit T61, 2026-09-25): lets JS size which model shard to offer, not just
        // whether one currently fits.
        long totalMem = 0;
        try {
            android.app.ActivityManager am = (android.app.ActivityManager)
                getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
            if (am != null) {
                android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                availMem = mi.availMem;
                totalMem = mi.totalMem;
            }
        } catch (Throwable ignore) {}
        call.resolve(new JSObject()
            .put("available", engine.isAvailable())
            .put("debugBuild", isDebug)
            .put("loaded", engine.isLoaded())
            // On-phone search (EmbeddingGemma 2): the JS tier feature-detects `L.embed` itself, and
            // reads this field as a second signal. True exactly when this build ships embed() below.
            .put("embed", true)
            .put("availableMemory", availMem)
            .put("totalMemory", totalMem)
            // SOFT: availMem is free + reclaimable, and llama.cpp mmaps the weights, so a model
            // larger than this still runs (page faults, not an OOM kill). JS must not hard-block.
            .put("memoryIsHardLimit", false)
            .put("defaultNCtx", LlamaEngine.DEFAULT_N_CTX)
            .put("defaultNPredict", LlamaEngine.DEFAULT_N_PREDICT));
    }

    /**
     * mmap a model into memory. {@code path} is an absolute on-device path (the FIRST shard for a
     * split GGUF). Idempotent for the same path, so the JS side can call it before every answer.
     */
    @PluginMethod
    public void load(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) { call.reject("Missing path", LlamaErr.BAD_ARGUMENTS.code); return; }
        final int nCtx = call.getInt("nCtx", LlamaEngine.DEFAULT_N_CTX);
        final int nThreads = call.getInt("nThreads", defaultThreads());
        // Prefill knobs. Defaults chosen by measurement on a Pixel 9 (see docs/MAIK_OFFLINE_RUNBOOK).
        final int nBatch = call.getInt("nBatch", 512);
        final int nUbatch = call.getInt("nUbatch", 512);
        final int nThreadsBatch = call.getInt("nThreadsBatch", readThreads());
        // Perf plan (2026-09-21): q8_0 KV + flash attention (default on), and the optional
        // speculative-decoding draft. See LlamaEngine.load.
        final boolean kvQ8 = Boolean.TRUE.equals(call.getBoolean("kvQ8", true));
        final boolean flashAttn = Boolean.TRUE.equals(call.getBoolean("flashAttn", true));
        final String draftPath = call.getString("draftPath", "");
        final Boolean repackOpt = call.getBoolean("repack");   // absent = decide by free memory, below
        android.util.Log.i("LlamaPlugin", "load: queued " + path);
        worker.execute(() -> {
            try {
                // Repacked weights read the prompt about 1.6x faster but are a private copy of the whole file, and the copy
                // adds about 9 s to the load. Only when the phone keeps REPACK_SPARE free after it.
                final boolean repack = repackOpt != null ? repackOpt
                    : availMem() > new java.io.File(path).length() + REPACK_SPARE;
                engine.load(path, nCtx, nThreads, nBatch, nUbatch, nThreadsBatch, kvQ8, flashAttn, draftPath, repack);
                android.util.Log.i("LlamaPlugin", "load: resolving");
                call.resolve(new JSObject().put("loaded", true).put("nCtx", nCtx).put("nThreads", nThreads)
                    .put("nBatch", nBatch).put("nUbatch", nUbatch).put("nThreadsBatch", nThreadsBatch)
                    .put("kvQ8", kvQ8).put("flashAttn", flashAttn).put("repack", repack)
                    .put("draft", draftPath != null && !draftPath.isEmpty()));
            } catch (LlamaException e) {
                emitError(e);
                call.reject(e.detail, e.err.code);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()), LlamaErr.GENERATION_FAILURE.code);
            }
        });
    }

    /**
     * Generate an answer, streaming each token as a {@code llamaToken} event and resolving with the
     * full text. The JS side feeds those events into MaiK's existing typewriter render.
     */
    /* THERMAL WATCH.
     *
     * Measured on a Pixel 9 mid-answer: 542% CPU, 3.4 GB resident, 69 C on the little cores, and the
     * decode loop had no backoff at all. That is the reported "sucks up battery and overheats my
     * phone", and it was an ANDROID-only gap - the iOS side already had a governor.
     *
     * PowerManager.getCurrentThermalStatus() is the official signal (API 29+). Polled every 2 s while
     * generating and pushed into the native atomic, so the token loop never calls back into the JVM.
     * Stopped as soon as generation ends, because a timer that outlives the work is its own drain.
     */
    private ScheduledExecutorService thermalWatch;

    private synchronized void startThermalWatch() {
        if (thermalWatch != null) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;   // no API to read; leave it at NONE
        final PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        if (pm == null) return;
        thermalWatch = Executors.newSingleThreadScheduledExecutor();
        thermalWatch.scheduleWithFixedDelay(new Runnable() {
            @Override public void run() {
                try { LlamaNative.setThermalStatus(pm.getCurrentThermalStatus()); } catch (Throwable ignore) {}
            }
        }, 0, 2, TimeUnit.SECONDS);
    }

    private synchronized void stopThermalWatch() {
        if (thermalWatch == null) return;
        try { thermalWatch.shutdownNow(); } catch (Throwable ignore) {}
        thermalWatch = null;
        // Clear it, or a stale SEVERE would throttle the NEXT answer on a phone that has since cooled.
        try { LlamaNative.setThermalStatus(0); } catch (Throwable ignore) {}
    }

    @PluginMethod
    public void generateWithImage(PluginCall call) {
        final String system = call.getString("system", "");
        final String user = call.getString("prompt", "");
        final String mmproj = call.getString("mmproj", "");
        if (user == null || user.isEmpty()) { call.reject("Missing prompt", LlamaErr.BAD_ARGUMENTS.code); return; }
        if (mmproj == null || mmproj.isEmpty()) {
            call.reject("Missing mmproj (the vision add-on is not downloaded)", LlamaErr.BAD_ARGUMENTS.code); return;
        }
        // Accept one path or several, and strip file:// - mtmd wants a filesystem path, and a URI
        // would be read as a literal filename.
        final java.util.List<String> paths = new java.util.ArrayList<>();
        try {
            com.getcapacitor.JSArray arr = call.getArray("images");
            if (arr != null) for (Object o : arr.toList()) if (o != null) paths.add(String.valueOf(o));
        } catch (Throwable ignore) {}
        String one = call.getString("image");
        if (one != null && !one.isEmpty()) paths.add(one);
        for (int i = 0; i < paths.size(); i++) {
            String p = paths.get(i);
            if (p.startsWith("file://")) paths.set(i, p.substring(7));
        }
        if (paths.isEmpty()) { call.reject("Missing image", LlamaErr.BAD_ARGUMENTS.code); return; }
        for (String p : paths) {
            if (!new java.io.File(p).exists()) { call.reject("Image not found: " + p, LlamaErr.BAD_ARGUMENTS.code); return; }
        }
        final int nPredict = call.getInt("nPredict", LlamaEngine.DEFAULT_N_PREDICT);
        final float temp = call.getFloat("temperature", 0.0f);
        final int seed = call.getInt("seed", 0);
        final boolean stream = call.getBoolean("stream", true);
        final String[] arrPaths = paths.toArray(new String[0]);

        final int queuedAt = cancels.get();
        worker.execute(() -> {
            if (cancelledWhileQueued(queuedAt)) { call.resolve(new JSObject().put("text", "").put("ms", 0)); return; }
            long t0 = System.currentTimeMillis();
            startThermalWatch();
            try {
                TokenBatcher sink = stream ? new TokenBatcher() : null;
                String text;
                try { text = engine.generateWithImage(system, user, mmproj, arrPaths, nPredict, temp, seed, sink); }
                finally { if (sink != null) sink.flush(); }   // the last pieces land before the promise settles
                call.resolve(new JSObject().put("text", text)
                    .put("ms", System.currentTimeMillis() - t0)
                    .put("images", arrPaths.length)
                    .put("prefillMs", engine.lastPrefillMs()).put("promptTokens", engine.lastPromptTokens()));
            } catch (LlamaException e) {
                emitError(e);
                call.reject(e.detail, e.err.code);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()), LlamaErr.GENERATION_FAILURE.code);
            } finally {
                stopThermalWatch();
            }
        });
    }

    @PluginMethod
    public void generate(PluginCall call) {
        final String system = call.getString("system", "");
        final String user = call.getString("prompt", "");
        if (user == null || user.isEmpty()) { call.reject("Missing prompt", LlamaErr.BAD_ARGUMENTS.code); return; }
        final int nPredict = call.getInt("nPredict", LlamaEngine.DEFAULT_N_PREDICT);
        final float temp = call.getFloat("temperature", 0.0f);   // greedy by default: reproducible answers
        final int seed = call.getInt("seed", 0);
        final boolean stream = call.getBoolean("stream", true);
        final boolean prefillEmptyThink = call.getBoolean("prefillEmptyThink", false);
        final String grammar = call.getString("grammar", null);   // GBNF, root rule "root" (Edge router)
        // Forced prefix + pick (Edge router, A0.3): { prefix, choices: ["0","1",...], suffix }. One prefill,
        // no decode loop; resolves { text: prefix + choice + suffix, p }. Falls back to grammar generation
        // when a choice is not one token.
        final JSObject pick = call.getObject("pick", null);

        final int queuedAt = cancels.get();
        worker.execute(() -> {
            if (cancelledWhileQueued(queuedAt)) { call.resolve(new JSObject().put("text", "").put("ms", 0)); return; }
            long t0 = System.currentTimeMillis();
            startThermalWatch();
            try {
                String text = null; Float p = null;
                if (pick != null) {
                    String prefix = pick.getString("prefix", ""), suffix = pick.getString("suffix", "");
                    org.json.JSONArray ch = pick.optJSONArray("choices");
                    String[] choices = new String[ch == null ? 0 : ch.length()];
                    for (int i = 0; i < choices.length; i++) choices[i] = ch.optString(i, "");
                    float[] probs = choices.length > 0 ? engine.pick(system, user, prefix, choices) : null;
                    if (probs != null) {
                        int best = 0;
                        for (int i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
                        text = prefix + choices[best] + suffix; p = probs[best];
                    }
                }
                if (text == null) {
                    TokenBatcher sink = stream ? new TokenBatcher() : null;
                    try { text = engine.generate(system, user, nPredict, temp, seed, prefillEmptyThink, grammar, sink); }
                    finally { if (sink != null) sink.flush(); }   // the last pieces land before the promise settles
                }
                long ms = System.currentTimeMillis() - t0;
                JSObject out = new JSObject().put("text", text).put("ms", ms)
                    .put("prefillMs", engine.lastPrefillMs()).put("promptTokens", engine.lastPromptTokens());
                if (p != null) out.put("p", (double) p);
                try { String s = engine.lastStats(); if (s != null) out.put("perf", new JSObject(s)); } catch (Throwable ignore) {}
                call.resolve(out);
            } catch (LlamaException e) {
                emitError(e);
                call.reject(e.detail, e.err.code);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()), LlamaErr.GENERATION_FAILURE.code);
            } finally {
                // finally, not after resolve: an exception must not leave the poller running.
                stopThermalWatch();
            }
        });
    }

    /**
     * Embed one short text on device for on-phone search (kb/ai/embed-local.js). kind "query"
     * (default) embeds a question, "doc" a document. Resolves { vector: [768 floats] }. The pack
     * path comes from the same downloader + sha-checked file the Settings row downloads.
     * Never runs while a chat generation is active (rejects "busy").
     */
    @PluginMethod
    public void embed(PluginCall call) {
        String text = call.getString("text", "");
        String kind = call.getString("kind", "query");
        if (text == null || text.trim().isEmpty()) { call.reject("Missing text", LlamaErr.BAD_ARGUMENTS.code); return; }
        final java.io.File f = downloader.pathFor(LlamaEngine.EMBED_FILE_NAME);
        if (!f.exists() || f.length() == 0) { call.reject("embedding model not downloaded", LlamaErr.MODEL_MISSING.code); return; }
        // At-request gauge (see available()): refuse rather than OOM beside a resident chat model.
        // 0 means "could not tell" and carries no opinion.
        long avail = 0;
        try {
            android.app.ActivityManager am = (android.app.ActivityManager)
                getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
            if (am != null) {
                android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                avail = mi.availMem;
            }
        } catch (Throwable ignore) {}
        if (avail > 0 && avail <= f.length() + LlamaEngine.EMBED_HEADROOM) {
            call.reject("not enough free memory for the embedding model", LlamaErr.LOW_MEMORY.code); return;
        }
        final long availF = avail;
        worker.execute(() -> {
            try {
                float[] v = engine.embed(f.getAbsolutePath(), text, kind, defaultThreads(), availF);
                org.json.JSONArray arr = new org.json.JSONArray();
                for (float x : v) arr.put((double) x);
                call.resolve(new JSObject().put("vector", arr));
            } catch (LlamaException e) {
                emitError(e);
                call.reject(e.detail, e.err.code);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()), LlamaErr.GENERATION_FAILURE.code);
            }
        });
    }

    /** Stop the running generation; generate() still resolves with the partial text. */
    @PluginMethod
    public void cancel(PluginCall call) {
        cancelRuns();
        call.resolve();
    }

    /** Free the model + context. The JS side calls this on app pause to survive backgrounding. */
    @PluginMethod
    public void release(PluginCall call) {
        cancelRuns();
        worker.execute(() -> {
            engine.release();
            call.resolve(new JSObject().put("released", true));
        });
    }

    @Override
    protected void handleOnPause() {
        // iOS kills large-footprint backgrounded apps first and Android will trim us too. Dropping
        // the model here is the difference between a resume and a cold restart; mmap makes the
        // reload cheap enough that this is a clear win.
        //
        // But cancelling mid-answer throws away a response that might be one token from done (audit
        // T59, 2026-09-25). If a generation is running, give it PAUSE_GRACE_SECONDS to finish instead
        // of cutting it immediately - handleOnResume cancels this grace on a short pause (photo
        // picker, permission dialog, app switcher).
        cancelPendingPauseRelease();
        if (engine.isGenerating()) {
            pendingPauseRelease = pauseScheduler.schedule(this::cancelAndRelease, PAUSE_GRACE_SECONDS, TimeUnit.SECONDS);
        } else {
            cancelAndRelease();
        }
        super.handleOnPause();
    }

    @Override
    protected void handleOnResume() {
        // A short pause must not cut off an almost-finished answer (audit T59, 2026-09-25). The
        // release was never queued at pause time (only the delayed task above queues it), so
        // cancelling the future here is enough to let the generation keep running.
        cancelPendingPauseRelease();
        super.handleOnResume();
    }

    private void cancelPendingPauseRelease() {
        if (pendingPauseRelease != null) {
            pendingPauseRelease.cancel(false);
            pendingPauseRelease = null;
        }
    }

    /** cancel() + release() queued behind it on the worker, then the released-on-our-own event (T60). */
    private void cancelAndRelease() {
        cancelRuns();
        worker.execute(() -> {
            engine.release();
            notifyListeners("llamaReleased", new JSObject().put("reason", "background"));
        });
    }

    private void emitError(LlamaException e) {
        notifyListeners("llamaError", new JSObject().put("code", e.err.code).put("message", e.detail));
    }

    /**
     * Big cores only. On a big.LITTLE phone (Tensor G4 is 1x X4 + 3x A720 + 4x A520) scheduling
     * matmul onto the little cores makes generation slower, not faster, because every step waits on
     * the slowest thread. availableProcessors()/2 is a crude but reliable proxy for "the fast half".
     */
    private int defaultThreads() {
        int cores = Runtime.getRuntime().availableProcessors();
        return Math.max(2, Math.min(4, cores / 2));
    }

    /**
     * Threads for reading the prompt. Two cores stay free for the screen: on a Pixel 9 six threads read as fast as eight
     * (17.0 against 18.1 tok/s cool, 13.8 against 13.2 warm) for 14 to 32% less processor time (2026-12-29).
     */
    private int readThreads() {
        return Math.max(defaultThreads(), Runtime.getRuntime().availableProcessors() - 2);
    }
}
