package in.stewardmd.llama;

import android.util.Log;

import java.io.File;

/**
 * On-device text generation for MaiK's offline answer engine. Owns the model + context handles and
 * serialises access to them: llama.cpp contexts are NOT thread-safe, and a second generate() while
 * one is running would corrupt the KV cache.
 *
 * Mirrors capacitor-whisper's WhisperEngine in shape. Nothing here touches the network, and no
 * prompt or answer text is logged.
 */
public final class LlamaEngine {
    private static final String TAG = "LlamaEngine";

    /** KV cache is the dirty allocation that triggers jetsam. 4096 covers a grounded package + answer. */
    public static final int DEFAULT_N_CTX = 4096;
    /** Cap the answer so a slow device cannot cook itself on one question. */
    public static final int DEFAULT_N_PREDICT = 512;

    /** GGUF file of the search pack (maik-models.js EMBED_PACK, pack id "embedding-gemma-2"). */
    public static final String EMBED_FILE_NAME = "embeddinggemma-2-UD-Q5_K_XL.gguf";
    /** Prefixes the kb-vectors-q5 bank was built with (see its .json sidecar). Must match byte-for-byte. */
    public static final String EMBED_QUERY_PREFIX = "task: search result | query: ";
    public static final String EMBED_DOC_PREFIX = "title: none | text: ";
    /** File bytes + this headroom must be free (availMem) before the embed model loads. */
    public static final long EMBED_HEADROOM = 512L << 20;
    /** Defensive input cap; longer text is still cut by the native n_ctx guard. */
    public static final int EMBED_MAX_CHARS = 2000;

    private final Object lock = new Object();
    private long model = 0;
    private long ctx = 0;
    private String loadedPath = null;
    /** Speculative-decoding draft (perf plan #6): 0 when the pack has none, it is not downloaded, or
     *  its vocabulary did not match the model's. */
    private long draftModel = 0;
    private long draftCtx = 0;
    private String loadedDraftPath = null;
    private volatile boolean generating = false;
    /** Embedding model for on-phone search (EmbeddingGemma 2, 210 MB). Same mmapped discipline as
     *  the chat model; dropped by releaseEmbed() (memory pressure), never by the chat release(). */
    private long embedModel = 0;
    private String loadedEmbedPath = null;

    public boolean isAvailable() {
        return LlamaNative.isAvailable();
    }

    public boolean isLoaded() {
        synchronized (lock) { return model != 0 && ctx != 0; }
    }

    public boolean isGenerating() {
        return generating;
    }

    /**
     * Load (or re-load) a GGUF. Pass the FIRST shard's path for a split model; llama.cpp follows the
     * -00001-of-0000N.gguf naming itself.
     *
     * @param nThreads big cores only. Using every core is slower on a big.LITTLE phone, not faster.
     */
    public void load(String path, int nCtx, int nThreads) throws LlamaException {
        load(path, nCtx, nThreads, 0, 0, 0);
    }

    /** Full form: nBatch/nUbatch/nThreadsBatch drive PREFILL cost (0 = library default). */
    public void load(String path, int nCtx, int nThreads, int nBatch, int nUbatch, int nThreadsBatch) throws LlamaException {
        load(path, nCtx, nThreads, nBatch, nUbatch, nThreadsBatch, true, true, null, false);
    }

    /**
     * Full form (perf plan, 2026-09-21). {@code kvQ8}/{@code flashAttn} select a q8_0 KV cache with
     * flash attention (the JNI falls back to the plain context if the device refuses). {@code draftPath}
     * names a same-tokeniser draft for speculative decoding; a missing or incompatible draft is skipped.
     */
    public void load(String path, int nCtx, int nThreads, int nBatch, int nUbatch, int nThreadsBatch,
                     boolean kvQ8, boolean flashAttn, String draftPath, boolean repack) throws LlamaException {
        if (!LlamaNative.isAvailable()) throw new LlamaException(LlamaErr.UNSUPPORTED_ARCHITECTURE, "libllama_jni.so missing for this ABI");
        File f = new File(path);
        if (!f.exists() || f.length() == 0) throw new LlamaException(LlamaErr.MODEL_MISSING, "no model at the given path");
        String wantDraft = (draftPath != null && !draftPath.isEmpty() && new File(draftPath).exists()) ? draftPath : null;

        synchronized (lock) {
            if (model != 0 && path.equals(loadedPath) && ctx != 0
                && ((wantDraft == null && loadedDraftPath == null) || (wantDraft != null && wantDraft.equals(loadedDraftPath)))) return;   // already warm
            releaseLocked();
            LlamaNative.initBackend();

            // n_gpu_layers = 0: Android has no usable offload path here, the tuned CPU kernels are it.
            model = LlamaNative.loadModel(path, 0, repack);
            if (model == 0) throw new LlamaException(LlamaErr.MODEL_CORRUPTED, "model failed to load");

            ctx = LlamaNative.newContext(model, nCtx > 0 ? nCtx : DEFAULT_N_CTX, Math.max(1, nThreads),
                                         nBatch, nUbatch, nThreadsBatch, kvQ8, flashAttn);
            if (ctx == 0) {
                LlamaNative.freeModel(model); model = 0;
                throw new LlamaException(LlamaErr.LOW_MEMORY, "context allocation failed (n_ctx too large for this device?)");
            }
            loadedPath = path;

            if (wantDraft != null) {
                long dm = LlamaNative.loadModel(wantDraft, 0, repack);
                if (dm != 0 && LlamaNative.vocabCompatible(model, dm)) {
                    long dc = LlamaNative.newContext(dm, nCtx > 0 ? nCtx : DEFAULT_N_CTX, Math.max(1, nThreads),
                                                     nBatch, nUbatch, nThreadsBatch, kvQ8, flashAttn);
                    if (dc != 0) { draftModel = dm; draftCtx = dc; loadedDraftPath = wantDraft; }
                    else { LlamaNative.freeModel(dm); Log.i(TAG, "draft skipped: its context failed"); }
                } else {
                    if (dm != 0) LlamaNative.freeModel(dm);
                    Log.i(TAG, "draft skipped: not loadable or vocabulary mismatch");
                }
            }
            Log.i(TAG, "model loaded, n_ctx=" + (nCtx > 0 ? nCtx : DEFAULT_N_CTX) + " threads=" + nThreads
                + " kvQ8=" + kvQ8 + " flashAttn=" + flashAttn + " draft=" + (draftCtx != 0) + " repack=" + repack);
        }
    }

    /** The last generate()'s measurements as JSON, or null. */
    public String lastStats() { return LlamaNative.isAvailable() ? LlamaNative.lastStats() : null; }

    /**
     * Generate an answer. Applies the GGUF's own chat template when it has one, so we do not
     * hand-roll Gemma/MedGemma turn markers and silently drift from the model's training format.
     */
    public String generate(String system, String user, int nPredict, float temp, int seed, LlamaNative.TokenSink sink)
            throws LlamaException {
        return generate(system, user, nPredict, temp, seed, false, sink);
    }

    public String generate(String system, String user, int nPredict, float temp, int seed,
                            boolean prefillEmptyThink, LlamaNative.TokenSink sink)
            throws LlamaException {
        return generate(system, user, nPredict, temp, seed, prefillEmptyThink, null, sink);
    }

    /** As above, constrained by a GBNF grammar when {@code grammar} is non-empty (Edge router, A0.3). */
    public String generate(String system, String user, int nPredict, float temp, int seed,
                            boolean prefillEmptyThink, String grammar, LlamaNative.TokenSink sink)
            throws LlamaException {
        long m, c;
        synchronized (lock) {
            if (model == 0 || ctx == 0) throw new LlamaException(LlamaErr.MODEL_MISSING, "model not loaded");
            if (generating) throw new LlamaException(LlamaErr.BUSY, "a generation is already running");
            generating = true;
            m = model; c = ctx;
        }
        try {
            String prompt = LlamaNative.applyChatTemplate(m, system == null ? "" : system, user == null ? "" : user);
            if (prompt == null || prompt.isEmpty()) {
                // No template in the GGUF — send the plain turn rather than inventing markers.
                prompt = ((system == null || system.isEmpty()) ? "" : system + "\n\n") + (user == null ? "" : user);
            }
            /* Close the thinking block from the ASSISTANT side. Mirrors LlamaEngine.swift - see its
             * comment for the full story: appending the empty think tag to the QUESTION text (the
             * old maik-local.js approach) lands inside the USER turn once a template is applied,
             * fixing nothing. Only appending it HERE, after the template has opened the assistant
             * turn, actually pre-empts the model's own thinking. */
            if (prefillEmptyThink) prompt = prompt + "<think>\n\n</think>\n\n";
            LlamaNative.setGrammar(grammar);
            String out = LlamaNative.generate(c, m, prompt,
                    nPredict > 0 ? nPredict : DEFAULT_N_PREDICT, temp, seed, draftCtx, draftModel, sink);
            if (out == null) throw new LlamaException(LlamaErr.GENERATION_FAILURE, "generation returned null");
            return out;
        } finally {
            LlamaNative.setGrammar(null);
            generating = false;
        }
    }

    /**
     * Forced prefix + pick (Edge router, A0.3): the chat template, then {@code prefix} after the model
     * turn opens, ONE prefill, and the probability of each single-token choice as the next token.
     * Returns null when the native side cannot pick (a choice is not one token), so the caller can
     * fall back to grammar generation.
     */
    public float[] pick(String system, String user, String prefix, String[] choices) throws LlamaException {
        long m, c;
        synchronized (lock) {
            if (model == 0 || ctx == 0) throw new LlamaException(LlamaErr.MODEL_MISSING, "model not loaded");
            if (generating) throw new LlamaException(LlamaErr.BUSY, "a generation is already running");
            generating = true;
            m = model; c = ctx;
        }
        try {
            String prompt = LlamaNative.applyChatTemplate(m, system == null ? "" : system, user == null ? "" : user);
            if (prompt == null || prompt.isEmpty()) prompt = ((system == null || system.isEmpty()) ? "" : system + "\n\n") + (user == null ? "" : user);
            return LlamaNative.pick(c, m, prompt + (prefix == null ? "" : prefix), choices);
        } finally {
            generating = false;
        }
    }

    /**
     * Answer a question about IMAGES. Same contract as generate(), plus the projector and the images.
     *
     * The media marker has to go inside the USER TURN before the chat template is applied - injecting
     * it afterwards would land it outside the turn markers and the model would read it as literal
     * text. That is why the marker is fetched here rather than in native code.
     */
    public String generateWithImage(String system, String user, String mmprojPath, String[] imagePaths,
                                    int nPredict, float temp, int seed, LlamaNative.TokenSink sink)
            throws LlamaException {
        if (mmprojPath == null || mmprojPath.isEmpty()) throw new LlamaException(LlamaErr.BAD_ARGUMENTS, "no projector");
        if (imagePaths == null || imagePaths.length == 0) throw new LlamaException(LlamaErr.BAD_ARGUMENTS, "no image");
        long m, c;
        synchronized (lock) {
            if (model == 0 || ctx == 0) throw new LlamaException(LlamaErr.MODEL_MISSING, "model not loaded");
            if (generating) throw new LlamaException(LlamaErr.BUSY, "a generation is already running");
            generating = true;
            m = model; c = ctx;
        }
        try {
            String marker = LlamaNative.mediaMarker();
            StringBuilder u = new StringBuilder();
            for (int i = 0; i < imagePaths.length; i++) u.append(marker).append("\n");
            u.append(user == null ? "" : user);
            String prompt = LlamaNative.applyChatTemplate(m, system == null ? "" : system, u.toString());
            if (prompt == null || prompt.isEmpty()) {
                prompt = ((system == null || system.isEmpty()) ? "" : system + "\n\n") + u;
            }
            String out = LlamaNative.generateWithImage(c, m, prompt, mmprojPath, imagePaths,
                    nPredict > 0 ? nPredict : DEFAULT_N_PREDICT, temp, seed, sink);
            if (out == null) throw new LlamaException(LlamaErr.GENERATION_FAILURE, "image generation returned null");
            return out;
        } finally {
            generating = false;
        }
    }

    /** Ask the running generation to stop; generate() returns the partial text. */
    public long lastPrefillMs() { return LlamaNative.isAvailable() ? LlamaNative.lastPrefillMs() : -1; }
    public int lastPromptTokens() { return LlamaNative.isAvailable() ? LlamaNative.lastPromptTokens() : -1; }

    /**
     * Embed one short text on device. Returns the L2-normalised floats (768 for EmbeddingGemma 2).
     * kind "query" (default) embeds a question, "doc" a document. BUSY while a generation runs;
     * MODEL_MISSING when the pack is not downloaded; LOW_MEMORY when it would not fit beside what
     * is resident (the caller passes the availMem it just read; 0 = unknown, no opinion).
     *
     * The embed model stays mmapped across calls; only its per-call native context is transient.
     * The native side never touches the chat KV-reuse statics, so chat behaviour is unchanged.
     */
    public float[] embed(String path, String text, String kind, int nThreads, long availMem) throws LlamaException {
        if (!LlamaNative.isAvailable()) throw new LlamaException(LlamaErr.UNSUPPORTED_ARCHITECTURE, "libllama_jni.so missing for this ABI");
        if (text == null || text.trim().isEmpty()) throw new LlamaException(LlamaErr.BAD_ARGUMENTS, "missing text");
        if (path == null || path.isEmpty()) throw new LlamaException(LlamaErr.BAD_ARGUMENTS, "missing path");
        String t = text.length() > EMBED_MAX_CHARS ? text.substring(0, EMBED_MAX_CHARS) : text;
        String input = ("doc".equals(kind) ? EMBED_DOC_PREFIX : EMBED_QUERY_PREFIX) + t;
        synchronized (lock) {
            if (generating) throw new LlamaException(LlamaErr.BUSY, "a generation is already running");
            generating = true;
        }
        try {
            long m = ensureEmbedModel(path, availMem);
            float[] v = LlamaNative.embed(m, input, nThreads);
            if (v == null || v.length == 0) throw new LlamaException(LlamaErr.GENERATION_FAILURE, "embedding failed");
            return v;
        } finally {
            synchronized (lock) { generating = false; }
        }
    }

    private synchronized long ensureEmbedModel(String path, long availMem) throws LlamaException {
        File f = new File(path);
        if (!f.exists() || f.length() == 0) throw new LlamaException(LlamaErr.MODEL_MISSING, "embedding model not downloaded");
        if (embedModel == 0 || !path.equals(loadedEmbedPath)) {
            if (embedModel != 0) { LlamaNative.freeModel(embedModel); embedModel = 0; loadedEmbedPath = null; }
            if (availMem > 0 && availMem <= f.length() + EMBED_HEADROOM)
                throw new LlamaException(LlamaErr.LOW_MEMORY, "not enough free memory for the embedding model");
            LlamaNative.initBackend();
            // n_gpu_layers = 0: CPU-only; keeps no GPU buffers beside the chat model.
            embedModel = LlamaNative.loadModel(path, 0, false);
            if (embedModel == 0) throw new LlamaException(LlamaErr.MODEL_CORRUPTED, "embedding model failed to load");
            loadedEmbedPath = path;
        }
        return embedModel;
    }

    /** Drop the embedding model (memory pressure). The chat model is untouched. Call on the plugin's worker thread only:
     *  embed() reads the model there without the lock, so a free from another thread is a use-after-free. */
    public void releaseEmbed() {
        synchronized (lock) {
            if (embedModel != 0) { LlamaNative.freeModel(embedModel); embedModel = 0; }
            loadedEmbedPath = null;
        }
    }

    public void cancel() {
        if (LlamaNative.isAvailable()) LlamaNative.cancelGenerate();
    }

    /**
     * Drop the context and model. Called on Capacitor pause: the OS kills large-footprint
     * backgrounded apps first, and mmap makes the reload cheap.
     */
    public void release() {
        synchronized (lock) { releaseLocked(); }
    }

    private void releaseLocked() {
        // Deliberately leaves the embed model alone (releaseEmbed() owns it): backgrounding must not
        // punish the next search with a reload, and 210 MB mmapped is cheap next to the chat model.
        if (ctx != 0) { LlamaNative.freeContext(ctx); ctx = 0; }
        if (model != 0) { LlamaNative.freeModel(model); model = 0; }
        if (draftCtx != 0) { LlamaNative.freeContext(draftCtx); draftCtx = 0; }
        if (draftModel != 0) { LlamaNative.freeModel(draftModel); draftModel = 0; }
        loadedPath = null;
        loadedDraftPath = null;
    }
}
