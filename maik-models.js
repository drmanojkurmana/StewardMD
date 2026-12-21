/* StewardMD — MaiK on-device model pack manager (window.SMD_MAIK_MODELS).
 * ===========================================================================
 * Downloads, verifies, caches and deletes the GGUF weights the offline MaiK engine runs
 * (see maik-engine.js for the engine picker, maik-local.js for inference).
 *
 * WHY NOT kardiox-model-manager.js: that module base64-encodes the WHOLE file for
 * Filesystem.writeFile. At 22 MB per ONNX head that is fine; at 2.5 GB it is a 2.5 GB buffer plus
 * a ~3.3 GB base64 string and the app is killed instantly. So this module streams instead.
 *
 * DOWNLOAD DESIGN — the owner's requirement was "make it easy, don't make it hard for someone
 * with ample storage and network speed, and make it resumable":
 *   • RESUMABLE. We stat what is already on disk and continue with an HTTP Range request from that
 *     byte. Closing the app, losing signal or switching networks costs you the current chunk, not
 *     the download. Filesystem.downloadFile() streams natively but cannot resume, which is why we
 *     do our own chunked Range loop instead.
 *   • NO Wi-Fi GATE, no metered-network nag, no "are you sure" wall. If someone taps download, they
 *     get the download.
 *   • BOUNDED MEMORY. Chunks are CHUNK_BYTES at a time (base64 of one chunk, not of the file), so
 *     peak overhead is tens of MB regardless of model size.
 *   • Progress is a real byte fraction, so a big download shows honest movement.
 *
 * INTEGRITY: we check the exact byte length, then the GGUF magic, then let llama.cpp's own loader
 * reject anything structurally wrong. UPDATE 2026-09-27 (QA sheet SMD-03): on native the plugin now
 * hashes the finished file itself (modelVerify, streamed natively, nothing crosses the bridge) and a
 * pack is marked installed only when that equals the registry sha256 - see hashCheck() in
 * nativeDownload(). The web PWA path below still does NOT hash the whole file:
 * ponytail: size + magic + loader validation, not a full SHA-256 (which would mean reading 2.5 GB
 * back through the bridge). The sha256 below is for OFF-device verification only.
 *
 * HASHES: HuggingFace's API `lfs.oid` IS the file's SHA-256 here - confirmed by hashing a
 * verified-complete 2,489,894,976-byte download of the MedGemma pack, which matched the oid exactly.
 * An earlier note in this file claimed otherwise and replaced the value; that was wrong. The digest
 * had been computed over a file that was resumed after a timeout and was not intact. Corrected.
 * The E2B hash is the API oid and has NOT been verified by downloading that file.
 * ======================================================================== */
(function () {
  "use strict";

  var DIR = "DATA";                 // @capacitor/filesystem Directory (persistent)
  var SUBDIR = "maik-models";
  // 2 MiB per Range request. Measured, not guessed: on a real Pixel 9 (Android 17 WebView) a 24 MiB
  // ranged fetch threw "Failed to fetch" every time. Isolating the steps at the same offset showed
  // the fetch, the base64 and the appendFile all SUCCEED - but one 8 MiB chunk took 33.5 s on a
  // degraded 2.4 GHz link (0.25 MB/s), so the failure is the WebView TIMING OUT a long request, not
  // a range or size limit. Chunk size therefore has to be small enough that a single request stays
  // short on a bad connection: 2 MiB is ~8 s even at 0.25 MB/s. Smaller chunks also cut peak memory
  // (~2.7 MiB of base64), which matters on the 8 GB iPhone. Cost is more round trips, which is the
  // right trade when the alternative is a download that can never finish.
  // Rate is averaged over this window so the number tracks the CURRENT connection, not the whole run.
  var RATE_WINDOW_MS = 20000;
  // Bytes unchanged for this long means the connection is throttled to nothing. Reported, never
  // auto-restarted: a restart at high progress would discard gigabytes.
  var STALL_MS = 45000;
  var CHUNK_BYTES = 2 * 1024 * 1024;
  var CHUNK_TRIES = 5;                  // per-chunk retries; a 2.5 GB pull WILL see transient failures
  var MARK_PREFIX = "smd_maik_pack_";   // localStorage install marker (sync check for settingsHTML)
  // Which registry sha256 was actually verified on disk, per pack. WHY THIS EXISTS: a retrain
  // (v2 -> v3 -> v4) keeps the same filename, URL and byte count (a LoRA merge never changes
  // model size), so size+magic alone cannot tell a stale file from a fresh one. Bug found live
  // 2026-09-03: MaiK Lite v4 shipped in the registry but every phone that had already downloaded
  // v2 kept silently serving v2 forever, because installed() saw the right size and stopped
  // looking. This marker lets installed()/installedCached() notice the registry's sha256 moved
  // and treat the pack as needing a re-download - without ever hashing the multi-GB file
  // on-device (still the same size+magic check; just also a cheap string compare).
  var SHA_PREFIX = "smd_maik_packsha_";
  // Set when the CLINICIAN taps Pause, so startup auto-resume does not override a deliberate stop.
  var KEY_USERPAUSE = "smd_maik_userpause_";

  /* Pack registry.
   *
   * Sizes and sha256 are the REAL values read from the HuggingFace API on 2026-08-20, not
   * estimates. The lineup is decided by what fits the floor device (iPhone 15 Pro, 8 GB):
   *
   *   MedGemma 1.5 4B Q4_K_M  2.49 GB  PRIMARY. Medical-tuned and the only candidate that fits
   *                                    the 8 GB device with comfortable headroom.
   *   MedGemma 1.5 4B Q5_K_M  2.83 GB  Same weights at higher precision. The cheapest real quality
   *                                    upgrade (+340 MB); decode is bandwidth-bound so expect ~12%
   *                                    slower. Still fits the 8 GB iPhone.
   *   Gemma 4 E2B Q4_K_M      3.11 GB  Comparison pack. Newer general base, official QAT lineage.
   *                                    Feasible only with the increased-memory-limit entitlement.
   *
   * Gemma 4 E4B is NOT offered: the "E" is EFFECTIVE parameters (Per-Layer Embeddings) but the
   * GGUF is sized by RAW parameters, so E4B Q4_K_M is 4.98 GB and its smallest sane quant
   * (Q3_K_S) is still 3.86 GB. It does not fit the floor device, whatever the benchmarks say.
   *
   * Hosting: HuggingFace CDN (public, ungated, supports Range). Moving these to the existing
   * models.stewardmd.in R2 bucket is the production step - it gives us control over availability
   * and avoids a third party rate-limiting a clinician mid-download.
   */
  var HF = "https://huggingface.co";
  var R2 = "https://models.stewardmd.in/maik";   // Cloudflare R2, APAC-located (same bucket as kardiox/whisper)

  /* MAiK model tiers, in the order a clinician should consider them:
   *
   *   MAiK MxCore   MedGemma 1.5 4B Q4_K_M  2.49 GB  fastest, lightest, lowest RAM
   *   MAiK Neural   MedGemma 1.5 4B Q5_K_M  2.83 GB  higher quality, modestly more RAM/storage
   *   MAiK Horizon  Gemma 4 E2B Q4_K_M      3.11 GB  general-purpose, broader reasoning
   *
   * Fastest -> strongest medical -> broadest general.
   *
   * `actual` is the real upstream model. It is deliberately NOT rendered anywhere in the UI - the
   * product decision is that clinicians see the MAiK tier name only. It stays in the registry
   * because logs, bug reports and the eval harness need to say which weights actually answered.
   *
   * Sizes and hashes are REAL values, not estimates. Only MxCore's sha256 has been verified by
   * hashing a complete download; the others are the HuggingFace API digest and are marked as such.
   */
  /* Plain-language guide shown in Settings so a clinician can choose without knowing anything about
   * quantisation. Deliberately says what on-device mode CANNOT do - no sources, no citations, can be
   * wrong - because that is the part that matters at the bedside and it is easy to leave out. */
  var GUIDE_INTRO = [
    "Answers come from a model stored on your phone. No internet, no AI tokens.",
    "MaiK Lite is StewardMD's own model, trained on the StewardMD Knowledge Base - based on standard medical resources. The other models answer from their own training. Either way answers carry no page citations and can be wrong. Verify against local protocol.",
    "Every pack is a trade-off. Smaller means faster and thinner answers; larger means better reasoning, a longer wait, and on an 8 GB phone the large packs are unloaded whenever you switch apps and must reload. None of them matches MaiK Cloud. Only MaiK Lite checks its answers against the Knowledge Base; every other pack answers from its own training, unchecked.",
    "You can keep more than one downloaded and switch between them. Only the selected one runs.",
    "Downloading needs the space shown plus room to run it. Wi-Fi is easier, mobile data works, and a download resumes if it is interrupted.",
    "Our own models are still being trained and will keep getting better with every update. Thank you for trusting MaiKnowledge and StewardMD, and for believing in what we are building. With love, the StewardMD team."
  ];

  /* HARDWARE WARNING, shown before download AND at selection.
   *
   * These are 2.5 to 3.2 GB models held in memory while they answer. On a phone without the RAM and
   * the AI accelerator for it, the app does not degrade gracefully - it stalls or the OS kills it. A
   * clinician is entitled to know that BEFORE spending 3 GB of data, and again before switching the
   * engine over to it, which is why the same text appears in both places.
   *
   * The device list is the owner's, kept verbatim rather than turned into a vague "recent flagship".
   */
  // Owner, 2026-10-09: the cut-off is an iPhone 15 Pro or newer, an iPad with an M1 chip or newer, or an Android phone
  // with 8 GB of memory or more on Android 12 or newer (the same rule PrepNucleus Ask MaiK uses). No "AI" in app text.
  var DEVICE_SUPPORTED = "an iPhone 15 Pro or newer, an iPad with an M1 chip or newer, or an Android phone with 8 GB of memory or more and Android 12 or newer.";
  var DEVICE_WARNING = "Built for recent flagship phones: " + DEVICE_SUPPORTED +
    " On any other phone this is at your own risk. It may hang or crash the phone.";

  /* SPECULATIVE-DECODING DRAFTS (perf plan #6). A tiny model with the SAME tokeniser proposes a few
   * tokens; the real model verifies them in one batched pass and keeps only what it would have
   * produced itself, so under greedy sampling the answer is byte-identical, just faster. The native
   * engine checks vocabulary compatibility at load and silently runs without the draft otherwise.
   * Sizes are exact (Hugging Face API, 2026-09-21). MaiK Lite (1.7B) and the 27B Bonsai packs
   * (different backbone vocabularies) carry none. */
  var DRAFT_GEMMA3 = { name: "gemma-3-270m-it-Q8_0.gguf", url: HF + "/unsloth/gemma-3-270m-it-GGUF/resolve/main/gemma-3-270m-it-Q8_0.gguf?download=true", bytes: 291546144 };
  /* RETIRED (owner, 2026-11-22: "remove Needle ... edge completely, keep EmbeddingGemma 2"): the
   * StewardMD Edge FunctionGemma picker. Phones that downloaded it get the 291 MB file and its markers
   * removed once at startup (purgeRetired); nothing else references it. */
  var RETIRED = [{ id: "edge-functiongemma", name: "functiongemma-270m-it-q8_0.gguf" }];
  var KEY_RETIRED = "smd_maik_retired_v1";
  var DRAFT_QWEN3 = { name: "Qwen3-0.6B-Q8_0.gguf", url: HF + "/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf?download=true", bytes: 639446688 };

  /* ON-PHONE SEARCH PACK (owner, 2026-10-16): EmbeddingGemma 2, NOT a chat model.
   *
   * A 210 MB embedding model that turns a question into a 768-float vector on the phone, so
   * disease search runs fully offline (kb/ai/embed-local.js). It lives BESIDE PACKS, not in it:
   * pack() resolves it, so the download / verify / delete machinery and the Settings row serve it
   * unchanged, but packIds(), recommend(), the chat picker and setActivePack() never see a model
   * that cannot answer. The existing tests pin PACKS order and shape, which is why this stays out.
   *
   * Prefixes are the ones the vector set was built with (see the kb-vectors-q5.json sidecar):
   * documents "title: none | text: ", queries "task: search result | query: ". The NATIVE embed
   * implementation applies the query prefix before encoding (kb/ai/embed-local.js kind "query").
   * Size and sha256 measured from a complete download on MKK, 2026-10-16. */
  var EMBED_ID = "embedding-gemma-2";
  var EMBED_PACK = {
    label: "On-phone search",
    actual: "EmbeddingGemma 2 (UD-Q5_K_XL)",
    embed: true,
    note: "Finds Knowledge Base diseases with no network and no AI tokens. It never answers chat.",
    files: [{
      name: "embeddinggemma-2-UD-Q5_K_XL.gguf",
      url: HF + "/unsloth/embeddinggemma-2-GGUF/resolve/main/embeddinggemma-2-UD-Q5_K_XL.gguf?download=true",
      bytes: 210055680,   // exact, measured on MKK
      sha256: "a9d7a3b7eb421113f05e964e10882676f10fff83811b7876d5bb983db7c7ac41"   // VERIFIED against the complete file on MKK
    }]
  };
  /** True for the search pack (and any future "<id>#vision"-style suffix of it, of which it has none). */
  function isEmbed(id) { return baseIdOf(id) === EMBED_ID; }
  /** Every search-pack id the Settings row should offer. One today; a function so a second cannot sneak past the picker. */
  function embedIds() { return [EMBED_ID]; }

  /* MLX ON iPHONE (owner, 2026-09-28: "ios version have MLX and android have existing one"). Flag
   * smd_maik_mlx, default OFF; iOS only; needs the separate capacitor-mlx plugin linked (it is not,
   * until the owner raises the app to iOS 17 - MLX will not build below it). See
   * docs/MAIK_MLX_SPIKE.md and vault/decisions/Decisions.md 2026-09-28.
   *
   * An MLX model is a DIRECTORY (weights + config + tokenizer), while the native downloader moves one
   * file per pack. So each file is its own one-file sub-pack "<id>#mlx:<file>", stored flat as
   * "<prefix>--<file>", and the capacitor-mlx plugin links them back into a directory at load. The
   * pack's GGUF stays the fallback: MLX is used only when every file below is verified on disk, and
   * any MLX load failure answers on llama.cpp instead (maik-local.js).
   *
   * URLs are pinned to a Hugging Face COMMIT, not "main", so a file can never change under its hash.
   * Weights sha256 = the HF lfs oid; every small file was downloaded at that commit and hashed
   * (2026-09-28). tokenizer.json's own hash matched its lfs oid, which checks the method.
   * MAiK Prime, MAiK Clinical and MAiK Clinical Compact have MLX builds; the 8.62 GB MAiK Max 2 one was dropped by the owner. */
  var MLX_TB8 = HF + "/prism-ml/Ternary-Bonsai-8B-mlx-2bit/resolve/9260b24298e4211e804663e9f519962cf59f34be/";
  var MLX_CLINICAL = R2 + "/clinical-mlx-4bit/";
  function mlxF(base, prefix, file, bytes, sha) {
    return { file: file, name: prefix + "--" + file, url: base + file + "?download=true", bytes: bytes, sha256: sha };
  }
  var MLX_CLINICAL_FILES = [
    mlxF(MLX_CLINICAL, "clinical-mlx", "config.json", 12059, "097334177be47b904d8435158c0177ef6132c199812d58fb550540009307e4ff"),
    mlxF(MLX_CLINICAL, "clinical-mlx", "tokenizer.json", 33384567, "daab2354f8a74e70d70b4d1f804939b68a8c9624dd06cb7858e52dd8970e9726"),
    mlxF(MLX_CLINICAL, "clinical-mlx", "tokenizer_config.json", 753, "7061e5e809451014f0d11647e8d3c5d5e526f763a02228a2476abf6e66e56f8f"),
    mlxF(MLX_CLINICAL, "clinical-mlx", "chat_template.jinja", 1638, "42245274a9e05c6a52192104f7ef21575c5bf2f60e8506af3874cbed669dd150"),
    mlxF(MLX_CLINICAL, "clinical-mlx", "model.safetensors.index.json", 65938, "2238c19de63910f2f9d9bb8ca874bc57a686e9f0da392597dbfd43a4d32dba6b"),
    mlxF(MLX_CLINICAL, "clinical-mlx", "model.safetensors", 2641460867, "5620b4d172163c7caeb3034c7c1afb607a906763a0b5a3b2014e216752d3e105")
  ];
  var PACKS = {
    /* FLAGSHIP: StewardMD's OWN model (weights replaced 2026-08-31; the pack previously pointed at
     * the upstream MedPsy 1.7B base). This is our LoRA fine-tune of that base, trained on the
     * StewardMD Knowledge Base - built from standard medical resources - to answer the way a senior
     * clinician teaches: direct answer first, reasoning bullets, then the bedside approach. Measured
     * against the base pipeline on 67 held-out clinician questions: structured answers 0% -> 73%.
     *
     * PRESENTATION RULE (owner): never show page numbers or an upstream source name for this pack's
     * answers. Any source attribution is "StewardMD Knowledge Base - based on standard medical
     * resources". The engine already strips per-answer sources for on-device packs; the pack text
     * below carries the attribution instead.
     *
     * Hosted on OUR R2 bucket, not HuggingFace: these weights are not public and never will be, so
     * the download URL must be one we control. Same bucket the Whisper and KardiQ X models use.
     *
     * NO VISION: the base ships no mmproj, so this pack is text-only. visionFile() returns null for
     * it and listAll() never offers it a vision row - both already handle an absent `vision` key.
     *
     * noThink CONFIRMED for this family: the Qwen3-based base emits <think> traces that eat the
     * token budget; the fine-tune was trained with thinking off. */
    "maik-lite": {
      label: "MAiK Lite",
      actual: "MaiK Lite 1.7B v4 (StewardMD fine-tune of MedPsy 1.7B, Q4_K_M)",
      tier: 0,
      own: true,
      noThink: true,
      note: "StewardMD's own model, trained on the StewardMD Knowledge Base. Smallest download, fastest answers, checked claim by claim against the Knowledge Base.",
      guide: {
        speed: 3, medical: 2, general: 1,
        bestFor: "Everyday clinical questions, answered the way they are asked at the bedside.",
        why: "Our own fine-tune, trained on the StewardMD Knowledge Base - based on standard medical resources - so it leads with the answer, then the reasoning, then the bedside approach. It reads the Knowledge Base before answering and, when it cannot verify a figure or drug, shows the reference passage instead of guessing.",
        pick: "Start here. Expect 10 to 20 seconds per answer. Small model limits: the OPD differential comes back thin, and as a viva examiner it can pass an incomplete answer."
      },
      nCtx: 4096,
      nPredict: 768,   // headroom: the base family sometimes spends tokens reasoning before the answer
      // Android prefill threads (the plugin default is all 8 cores, little ones included). Pixel 9,
      // 2026-10-03, five questions each, greedy: first text 9.0 s -> 5.4 s, answers byte-identical.
      // iOS ignores it. See vault/plans/Edge-Runbook.md (MaiK prefill).
      nThreadsBatch: 4,
      // The EXACT system prompt this model was fine-tuned with (60% of examples). The shared
      // SYSTEM's dose example ("2 g IV over 20 min") was parroted as a real dose by this model,
      // so its own prompt carries no example dose. Consumed by maik-local.js (pk.system).
      system: "You are MaiK, StewardMD's clinical decision support for doctors, answering from the StewardMD Knowledge Base built on standard medical resources.\n" +
        "Answer medical questions only. For anything else reply: \"I can only help with medical and clinical questions.\"\n" +
        "Answer like a senior clinician teaching a junior: open with ONE plain sentence that answers the question, then short bullets with the reasoning or steps, professional terminology, one idea per bullet.\n" +
        "Answer exactly what was asked and nothing more. Do not give doses unless the question asks for a dose. Never invent a figure: if you are unsure of a number, give the range and say it varies.\n" +
        "Do not use section labels such as \"Bottom Line\", \"Answer\" or \"Summary\". Do not cite page numbers or book names.\n" +
        "End with one line: \"Verify against local protocol.\"",
      files: [{
        name: "maik-lite-q4_k_m.gguf",
        url: R2 + "/maik-lite-q4_k_m.gguf",
        bytes: 1107408704,   // exact
        sha256: "3d779b25e1812455e7d93ca6c3fce235459d08c34e574a3e182c9fb4eddd5276"   // v4 weights; VERIFIED against the complete file before upload
      }]
    },
    "maik-mxcore": {
      label: "MAiK MxCore",
      actual: "MedGemma 1.5 4B (Q4_K_M)",
      draft: DRAFT_GEMMA3,
      tier: 1,
      note: "Lightest of the 4B medical packs. Reads the Knowledge Base and is checked against it claim by claim. Optional photo reading with the vision download.",
      guide: {
        speed: 3, medical: 2, general: 1,
        bestFor: "Everyday clinical questions on any supported phone, plus reading a photo of a report or label.",
        why: "Medically tuned, and the lightest of the 4B packs on memory.",
        pick: "Move up here from MaiK Lite when you want more depth and your phone can carry a 2.5 GB model. Expect 20 to 40 seconds per answer; figures the Knowledge Base does not support are left out."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        name: "medgemma-1.5-4b-it-Q4_K_M.gguf",
        url: HF + "/unsloth/medgemma-1.5-4b-it-GGUF/resolve/main/medgemma-1.5-4b-it-Q4_K_M.gguf?download=true",
        bytes: 2489894976,   // exact
        sha256: "b31becdf4f39561800505514cce67681604fe449d04dd35c8c92fd7848c6d7bd"   // VERIFIED against a complete download
      }],
      // Vision is a SEPARATE, optional download. The base pack stays 2.49 GB so a clinician who only
      // wants text answers never pays for the projector.
      vision: {
        name: "mmproj-medgemma-1.5-4b-F16.gguf",
        url: HF + "/unsloth/medgemma-1.5-4b-it-GGUF/resolve/main/mmproj-F16.gguf?download=true",
        bytes: 851252224,    // exact, HuggingFace paths-info
        sha256: "f45f0f750587494e8f976d952cb396dfaa3158662120e2f9c224fc11f3882c83"
      }
    },
    /* MAiK Clinical (2026-11-30): StewardMD's own fine-tune of MedGemma 1.5 4B (plan v2.4 stage 5, checkpoint 544 of run full2,
     * LoRA merged into the base, GGUF with a medical importance matrix). Clean benchmark 63.8% vs base 62.2% (p=0.001), no
     * significant loss on any test; ruler lookup-off 57.0 vs base 56.0. Like every 4B model it still makes confident closed-book
     * slips (2026-11-30 smoke test: wrong malaria first-line, wrong mitral INR range), so answers stay grounded and checked against
     * the Knowledge Base exactly as for MxCore. Weights are ours, so they live on OUR R2 bucket (models.stewardmd.in), never HF.
     * Vision: the fine-tune never touched the vision tower, so the base MedGemma projector is reused unchanged.
     * A Q4_K_M build for 6 GB phones is already on R2 (maik/maik-medgemma-ck544-Q4_K_M.gguf, 2489894048 bytes, sha256
     * 8d0513aebfa2901d2241ae17dc6b2737bd6819d11a3e651c0368711d1cfd153b) and is offered TEXT-ONLY as maik-clinical-compact: with a projector, being 928 bytes smaller than
     * MxCore it would silently become every user's "smallest pack that can see" (test/maik-policy.test.mjs). */
    "maik-clinical": {
      label: "MAiK Clinical",
      actual: "MaiK Clinical 4B (StewardMD fine-tune of MedGemma 1.5 4B, Q5_K_M)",
      draft: DRAFT_GEMMA3,
      tier: 1,
      own: true,
      note: "StewardMD's own fine-tune of MedGemma 1.5 4B. Higher exam accuracy than MxCore, answers checked against the Knowledge Base. Testing build.",
      guide: {
        speed: 2, medical: 3, general: 1,
        bestFor: "Clinical and exam questions when you want the most accurate 4B pack.",
        why: "MedGemma 1.5 4B tuned by StewardMD on exam reasoning and guideline passages, held at higher precision.",
        pick: "Testing build: compare it with MxCore on your own questions. Expect 30 to 50 seconds per answer. Check figures against the Knowledge Base."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        name: "maik-medgemma-ck544-Q5_K_M.gguf",
        url: R2 + "/maik-medgemma-ck544-Q5_K_M.gguf",
        bytes: 2829698208,   // exact
        sha256: "d972947ac9fa887065a4fa8a40a900655d12b49f773d052f8951caa7ab053753"   // VERIFIED against the complete file before upload
      }],
      vision: {
        name: "mmproj-medgemma-1.5-4b-F16.gguf",
        url: HF + "/unsloth/medgemma-1.5-4b-it-GGUF/resolve/main/mmproj-F16.gguf?download=true",
        bytes: 851252224,
        sha256: "f45f0f750587494e8f976d952cb396dfaa3158662120e2f9c224fc11f3882c83"
      },
      /* MLX build for iPhone (flag smd_maik_mlx): same ck544 weights, MLX mixed_4_6 + 8-bit embeddings,
       * text-only (vision questions stay on llama.cpp). Hosted on our R2 bucket (models.stewardmd.in). */
      mlx: MLX_CLINICAL_FILES,
      mlxSlower: true   // iPhone 15 Pro 2026-12-02: MLX 40 tok/s prefill + 2.7 tok/s vs llama.cpp 114 + 5.0; stays on llama.cpp
    },
    /* MAiK Clinical Compact: the same fine-tune at Q4_K_M, TEXT-ONLY on purpose. With a projector it would be 928 bytes smaller
     * than MxCore and silently become every user's "smallest pack that can see" (test/maik-policy.test.mjs). Faster option. */
    "maik-clinical-compact": {
      label: "MAiK Clinical Compact",
      actual: "MaiK Clinical 4B (StewardMD fine-tune of MedGemma 1.5 4B, Q4_K_M)",
      draft: DRAFT_GEMMA3,
      tier: 1,
      own: true,
      note: "MAiK Clinical at Q4: smaller and faster, slightly more numeric slips, text only. Checked against the Knowledge Base. Testing build.",
      guide: {
        speed: 3, medical: 3, general: 1,
        bestFor: "MAiK Clinical when you want quicker answers or have less memory.",
        why: "The same StewardMD fine-tune stored at Q4, so it loads and answers faster.",
        pick: "Testing build: choose this for speed. Text only; use MAiK Clinical or MxCore to read photos."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        name: "maik-medgemma-ck544-Q4_K_M.gguf",
        url: R2 + "/maik-medgemma-ck544-Q4_K_M.gguf",
        bytes: 2489894048,   // exact
        sha256: "8d0513aebfa2901d2241ae17dc6b2737bd6819d11a3e651c0368711d1cfd153b"   // VERIFIED against the public download
      }],
      /* Same ck544 weights as MAiK Clinical: shares MLX_CLINICAL_FILES and Clinical's sub-pack IDs so one download serves both. */
      mlx: MLX_CLINICAL_FILES,
      mlxSlower: true   // measured slower than llama.cpp on iPhone 15 Pro (see maik-clinical)
      // f16 KV tried 2026-12-02 (A/B v875): 2.3 tok/s decode vs 5.0 on q8 KV, so q8 (the default) stays.
    },
    /* Clinical Kompact V1 (owner, 2026-12-16): ck544 plus GRPO reasoning rounds and a round on answering FROM supplied book notes
     * (run grpo-rag-full). Mac tests of this Q4 file: 539 guideline questions WITH notes 77.6% vs 69.9% for the same model before
     * the notes round (p=3e-5); 933 clean questions without notes 68.4 vs 68.5 (tie). A separate pack, so nobody's Compact
     * download is replaced. TEXT-ONLY for the same reason as Compact. No MLX: the published MLX files are ck544 weights. */
    "clinical-kompact-v1": {
      label: "Clinical Kompact V1",
      actual: "Clinical Kompact V1 4B (StewardMD fine-tune of MedGemma 1.5 4B, Q4_K_M)",
      draft: DRAFT_GEMMA3,
      tier: 1,
      own: true,
      outline: true,   // named headings after the question (maik-local.js outlineFor)
      note: "StewardMD's newest 4B fine-tune, trained to answer from the Knowledge Base. Text only. Checked against the Knowledge Base. Testing build.",
      guide: {
        speed: 3, medical: 3, general: 1,
        bestFor: "Guideline and treatment questions answered from the Knowledge Base.",
        why: "Same size as MAiK Clinical Compact, with extra training on reading reference notes and answering from them.",
        pick: "Testing build: compare it with MAiK Clinical Compact on your own questions. Text only. Check figures against the Knowledge Base."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        // Safety round (owner yes 2026-12-21): same phone file name so the retrain path replaces it in place; old weights stay on R2 at the old key for rollback.
        name: "clinical-kompact-v1-Q4_K_M.gguf",
        url: R2 + "/clinical-kompact-v1-safety-Q4_K_M.gguf",
        bytes: 2489894048,   // exact
        sha256: "a455e875f98c6e85bff1f6f38c2aea8b16d4f92f16befd35613fa093dc2fb14e"
      }]
    },
    /* MaiK Clinical 2 (owner, 2026-12-04): Google's MedGemma 2 E4B (Gemma 4, released 2026-12-03), NOT a
     * StewardMD fine-tune, so own:false and no StewardMD badge. Labs: a 5.6 GB opt-in download.
     * Measured on the shipped llama.cpp b11696 (macOS slice, Q4_K_M, 4096 ctx): loads, 23.6 tok/s on an M-class
     * Mac (Compact 26.9), phys_footprint peak 415 MB (weights are mmapped, as for Compact). The b11696 chat
     * template code does not know Gemma 4, so chatFormat "gemma4" makes maik-local.js write the turns itself.
     * Text only for now: the vision projector (mmproj, 560 MB) is untested on device. */
    "maik-clinical-2": {
      label: "MaiK Clinical 2",
      actual: "Google MedGemma 2 E4B (Gemma 4), Q4_K_M, not fine-tuned by StewardMD",
      labs: true,
      tier: 9,   // after every existing pack: a Labs download, never the recommended pick
      chatFormat: "gemma4",
      note: "Google's newest open medical model, not yet trained on StewardMD data. Checked against the Knowledge Base. Labs build, text only.",
      guide: {
        speed: 2, medical: 3, general: 2,
        bestFor: "Trying Google's newest medical model on this phone.",
        why: "Trained by Google to answer from supplied references and cite them, which is how MaiK uses the Knowledge Base.",
        pick: "Labs: a 5.6 GB download. Text only. MAiK Clinical Compact stays the tested choice."
      },
      nCtx: 4096,
      nPredict: 512,
      // ponytail: what the memory gate counts instead of the 5.6 GB file (mmapped weights are not in the
      // jetsam footprint; measured peak 0.42 GB on the Mac). 3 GB is deliberate headroom; retune from the
      // phone's diagnostics line.
      loadBytes: 3e9,
      files: [{
        name: "medgemma-2-E4B-it-Q4_K_M.gguf",
        url: HF + "/ggml-org/medgemma-2-E4B-it-GGUF/resolve/d0468cf62617bbcdb51df0e5b82733c3b9d1fe19/medgemma-2-E4B-it-Q4_K_M.gguf",
        bytes: 5648984352,   // exact (Hugging Face LFS size)
        sha256: "05504e11c3876b474142ef414604e72b179eb4e826f68887b9be90b7265c470d"   // Hugging Face LFS oid
      }]
    },
    "maik-neural": {
      // LABS (audit T27, 2026-09-25): still downloadable, shown under the picker's collapsed "Labs"
      // group rather than beside the recommended packs.
      labs: true,
      label: "MAiK Neural",
      actual: "MedGemma 1.5 4B (Q5_K_M)",
      draft: DRAFT_GEMMA3,
      tier: 2,
      note: "MxCore at higher precision: fewer numeric slips, a little slower, more RAM and storage. Checked against the Knowledge Base.",
      guide: {
        speed: 2, medical: 3, general: 1,
        bestFor: "When you want the most dependable medical detail of the mid-size specialists.",
        why: "Same medical tuning held at higher precision, so figures and regimens drift less.",
        pick: "Choose this if you have the storage to spare and answer quality matters more than speed. Expect 30 to 50 seconds per answer, checked against the Knowledge Base."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        name: "medgemma-1.5-4b-it-Q5_K_M.gguf",
        url: HF + "/unsloth/medgemma-1.5-4b-it-GGUF/resolve/main/medgemma-1.5-4b-it-Q5_K_M.gguf?download=true",
        bytes: 2829699136,   // exact, HuggingFace API
        sha256: null         // UNVERIFIED - nobody has hashed a complete copy of this file yet
      }],
      // Same weights as MxCore at higher precision, so the SAME projector from the same repo applies.
      // Deliberately not shared by reference: each pack states its own file so a future divergence
      // cannot silently point one tier at the wrong projector.
      vision: {
        name: "mmproj-medgemma-1.5-4b-F16.gguf",
        url: HF + "/unsloth/medgemma-1.5-4b-it-GGUF/resolve/main/mmproj-F16.gguf?download=true",
        bytes: 851252224,
        sha256: "f45f0f750587494e8f976d952cb396dfaa3158662120e2f9c224fc11f3882c83"
      }
    },
    "maik-horizon": {
      // LABS (audit T27, 2026-09-25): still downloadable, shown under the picker's collapsed "Labs"
      // group rather than beside the recommended packs.
      labs: true,
      label: "MAiK Horizon",
      actual: "Gemma 4 E2B (Q4_K_M)",
      tier: 3,
      note: "Broadest general knowledge. Not medically fine-tuned, checked against the Knowledge Base, and the slowest of the 4B packs.",
      guide: {
        speed: 1, medical: 1, general: 3,
        bestFor: "Broader reasoning and topics at the edges of clinical work.",
        why: "A newer general-purpose base with wider world knowledge.",
        pick: "Not medically tuned: it may answer a clinical question generally or miss a standard regimen. Prefer MxCore or Neural for clinical answers. Expect 40 to 60 seconds per answer."
      },
      nCtx: 4096,
      nPredict: 512,
      files: [{
        name: "gemma-4-E2B-it-Q4_K_M.gguf",
        url: HF + "/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf?download=true",
        bytes: 3106738272,   // exact, HuggingFace API
        sha256: null         // UNVERIFIED
      }],
      vision: {
        name: "mmproj-gemma-4-E2B-F16.gguf",
        url: HF + "/unsloth/gemma-4-E2B-it-GGUF/resolve/main/mmproj-F16.gguf?download=true",
        bytes: 985654080,    // exact, HuggingFace paths-info
        sha256: "140be8d7849741f88c50757d529b84373ee8e27052cc2236855b537f4a8215fa"
      }
    },
    /* FLAGSHIP tier. A medical fine-tune of Qwen3 4B - a newer, stronger base than the other three,
     * which is the whole reason to carry a fourth option.
     *
     * WHY Q5_K_M AND NOT Q8_0: q8_0 exists at 4.69 GB and would score better, but a 4.69 GB mapping on
     * an 8 GB iPhone is the wrong side of the memory limit (2.5 GB already needs the
     * increased-memory-limit entitlement) and its decode is slower - which loses the "speed" half of
     * the brief. Q5_K_M lands at 3.16 GB, the same footprint class as Horizon, which is already proven
     * to load and run on both test phones. The -imat suffix is importance-matrix calibration: better
     * quality per byte than a plain quant at the same size.
     *
     * THINKING MODE: Qwen3 emits <think> blocks by default. Left unchecked they eat the whole nPredict
     * budget and the doctor gets reasoning with no answer, so `noThink` suppresses them at the prompt
     * (see maik-local.js) and stripReasoning() is the backstop.
     */
    "maik-apex": {
      label: "MAiK Apex",
      actual: "MedPsy 4B (Q5_K_M, imatrix)",
      draft: DRAFT_QWEN3,
      tier: 4,
      noThink: true,
      note: "Strongest of the medical fine-tunes and the slowest of them. Flagship phones only. Checked against the Knowledge Base.",
      guide: {
        speed: 1, medical: 3, general: 3,
        bestFor: "Flagship phones, when you want the best medical fine-tune on device and can wait a little longer.",
        why: "A medical fine-tune on a newer, stronger base than the other tiers, so it reasons better across both clinical and general questions.",
        pick: "Best quality among the medical fine-tunes, slowest of them. Expect about a minute per answer, checked against the Knowledge Base. On an older phone prefer MxCore."
      },
      nCtx: 4096,
      nPredict: 768,          // more headroom: a reasoning-capable base spends tokens before answering
      files: [{
        name: "medpsy-4b-q5_k_m-imat.gguf",
        url: HF + "/qvac/MedPsy-4B-GGUF/resolve/main/medpsy-4b-q5_k_m-imat.gguf?download=true",
        bytes: 3156921120,   // exact: HuggingFace paths-info AND a live content-length check agree
        sha256: "68bd5e14cd87ff40bba5d08fbef2da9a6088b11aacab8466ef3f13a602e2d868"   // lfs.oid from the HF API
      }]
    },
    /* BONSAI (PrismML, Apache-2.0): models TRAINED at 1 bit or ternary, not quantized afterwards.
     * Added 2026-09-03 on the owner's decision: the ternary 8B is the on-device stand-in for MaiK
     * Cloud when the phone is offline (maik-engine.js effective()), and all three are in the picker.
     *
     * FORMAT vs OUR RUNTIME. The plugin linked mainline llama.cpp b10502 until 2026-09-19 (now PrismML's fork prism-b10685-7dffb15, a superset); b10502 carried
     * GGML_TYPE_Q1_0 (128-weight groups) and GGML_TYPE_Q2_0 (64-weight groups) with Metal kernels
     * (checked in that tag's ggml-common.h). PrismML's default ternary file is grouped by 128 for
     * THEIR fork; the g64 file below is the one mainline reads (its byte count is exactly the
     * 64-group layout). The 1-bit files are g128, mainline's Q1_0 layout. The 27B's GGUF declares
     * architecture "qwen35" (Qwen3.6 hybrid-attention backbone), which b10502 has.
     *
     * Direct HuggingFace URLs like the MedGemma packs: public Apache-2.0 weights, Range-resumable.
     * bytes and sha256 are the HF API's exact size and lfs.oid for each file.
     *
     * GROUNDED since 2026-09-18 (the 2026-09-03 "ungrounded, only MaiK Lite" decision was reversed):
     * like every pack CAPS marks `kb`, these read the Knowledge Base and are checked claim by claim
     * (maik-local.js ragEligible, kb/ai/maik-grounding.js).
     * noThink: Qwen3 family, thinking traces eat the token budget on a phone. */
    "bonsai-ternary-8b": {
      label: "MAiK Prime",
      actual: "Ternary Bonsai 8B (PrismML, GGUF Q2_0 g64, 1.58-bit)",
      draft: DRAFT_QWEN3,
      tier: 0.5,
      flagship: true,
      noThink: true,
      note: "Best on-device quality per gigabyte. Reads the Knowledge Base and is checked against it claim by claim. Stands in for MaiK Cloud when you are offline, but it is not MaiK Cloud.",
      guide: {
        speed: 2, medical: 3, general: 3,
        bestFor: "Offline use in place of MaiK Cloud: an 8B general model, the best differential and viva feedback of the on-device packs.",
        why: "An 8-billion-parameter model that fits in 2.3 GB and answers at a usable pace on a recent phone.",
        pick: "Pick this for the strongest offline answer without a 3 GB download. Expect 30 to 60 seconds per answer on an 8 GB phone, about 2 minutes for the OPD differential, and a minute to reload after the app has been in the background. Not medically fine-tuned; checked against the Knowledge Base."
      },
      nCtx: 4096,
      nPredict: 768,
      files: [{
        name: "ternary-bonsai-8b-q2_0_g64.gguf",
        url: HF + "/prism-ml/Ternary-Bonsai-8B-gguf/resolve/main/Ternary-Bonsai-8B-Q2_0_g64.gguf?download=true",
        bytes: 2310125920,   // exact: HF API size
        sha256: "e17b298d84ee78797916ae5c2ecc8211469cc65cccfe3080cd9a9bb503fbc55e"   // lfs.oid from the HF API
      }],
      /* MLX build for iPhone (flag smd_maik_mlx): same Ternary Bonsai 8B weights, MLX affine 2-bit
       * g128, stock "qwen3" model type, so the ordinary MLX loader runs it. 2.32 GB in all. */
      mlx: [
        mlxF(MLX_TB8, "tb8-mlx", "config.json", 3118, "c9a8bbb4b2b682d0e2d2bf4f537d699e1a569d757b2918c480e82a0c77b060ba"),
        mlxF(MLX_TB8, "tb8-mlx", "tokenizer.json", 11422650, "be75606093db2094d7cd20f3c2f385c212750648bd6ea4fb2bf507a6a4c55506"),
        mlxF(MLX_TB8, "tb8-mlx", "tokenizer_config.json", 348, "579073f506a3f85caed232bb91617cfb93028408d1f43ffaf66f3fc1aee9a9af"),
        mlxF(MLX_TB8, "tb8-mlx", "chat_template.jinja", 4063, "30a75d10e60b57e2f260420163dd59720dacf9f63b9a8de070d65dd80a7b30f7"),
        mlxF(MLX_TB8, "tb8-mlx", "model.safetensors.index.json", 64065, "178ab2bf39b603d669f730e569045e69886e117a392f4c75cd148f1733add0b4"),
        mlxF(MLX_TB8, "tb8-mlx", "model.safetensors", 2303661704, "f43270cbae86830b7eecb25bb8a0a0a005a81f180b68868dc39c755cebfff362")
      ]
    },
    "bonsai-8b": {
      // LABS (audit T27, 2026-09-25): still downloadable, shown under the picker's collapsed "Labs"
      // group rather than beside the recommended packs.
      labs: true,
      label: "MAiK Swift",
      actual: "Bonsai 8B (PrismML, GGUF Q1_0 g128, 1-bit)",
      draft: DRAFT_QWEN3,
      tier: 0.7,
      noThink: true,
      note: "Fastest and smallest of the general models, noticeably less accurate than MAiK Prime. Checked against the Knowledge Base.",
      guide: {
        speed: 3, medical: 2, general: 3,
        bestFor: "Speed on a phone with less memory: an 8B model in 1.2 GB.",
        why: "The download size of MaiK Lite with far more parameters; several points below MAiK Prime on accuracy, and weaker at following strict formats.",
        pick: "Pick this on an older phone, or when speed matters more than accuracy. Expect the occasional confidently wrong figure (the Knowledge Base check leaves those out) and no medical fine-tuning."
      },
      nCtx: 4096,
      nPredict: 768,
      files: [{
        name: "bonsai-8b-q1_0.gguf",
        url: HF + "/prism-ml/Bonsai-8B-gguf/resolve/main/Bonsai-8B-Q1_0.gguf?download=true",
        bytes: 1158654496,   // exact: HF API size
        sha256: "284a335aa3fb2ced3b1b01fcb40b08aa783e3b70832767f0dd2e3fdfa134bd54"   // lfs.oid from the HF API
      }]
    },
    "bonsai-27b": {
      // LABS (audit T27, 2026-09-25): still downloadable, shown under the picker's collapsed "Labs"
      // group rather than beside the recommended packs.
      labs: true,
      label: "MAiK Max",
      actual: "Bonsai 27B (PrismML, GGUF Q1_0 g128, 1-bit, Qwen3.6 backbone)",
      tier: 5,
      noThink: true,
      note: "27B-class reasoning in 3.8 GB, the slowest pack here by far. Needs a 12 GB phone: on 8 GB it has no headroom. Checked against the Knowledge Base.",
      guide: {
        speed: 1, medical: 3, general: 3,
        bestFor: "Flagship phones with 12 GB memory, for the deepest offline reasoning when time does not matter.",
        why: "A 27-billion-parameter model. Strong reasoning, but on an 8 GB phone it leaves no headroom and is evicted whenever you switch apps.",
        pick: "Only on a 12 GB phone. Expect several minutes per answer and a long reload every time the app comes back from the background. On anything else MAiK Prime scores higher on most tasks anyway. No medical fine-tuning; checked against the Knowledge Base."
      },
      nCtx: 4096,             // PrismML's 5.2 GB peak-memory figure for this file is at 4K context
      nPredict: 768,
      files: [{
        name: "bonsai-27b-q1_0.gguf",
        url: HF + "/prism-ml/Bonsai-27B-gguf/resolve/main/Bonsai-27B-Q1_0.gguf?download=true",
        bytes: 3803452480,   // exact: HF API size
        sha256: "17ef842e47450caeb8eaa3ebfbbab5d2f2278b62b79be107985fb69a2f819aa0"   // lfs.oid from the HF API
      }],
      /* Vision extension (owner, 2026-09-04): PrismML publishes a projector for the 27B ONLY. The 8B
       * packs (MAiK Bonsai, Bonsai Swift) sit on a text-only Qwen3-8B base and have no mmproj in any
       * repo, so they cannot get one. Q8_0 projector, not BF16: 629 MB vs 931 MB, same sha family.
       * UNVERIFIED on a device: the 27B itself needs a 12 GB phone, and the projector's mtmd
       * compatibility with the qwen35 backbone in llama.cpp b10502 has not been exercised here. */
      vision: {
        name: "bonsai-27b-mmproj-q8_0.gguf",
        url: HF + "/prism-ml/Bonsai-27B-gguf/resolve/main/Bonsai-27B-mmproj-Q8_0.gguf?download=true",
        bytes: 629246880,    // exact: HF API size
        sha256: "eb561d41a7bbeb0fcf04883c8af11078ef6cae0a66862a0b68443cfca495269d"   // lfs.oid from the HF API
      }
    },
    /* MAiK CORTEX (owner, 2026-09-25): Xiaomi MiMo V2.6 distilled onto Qwen3.5 9B (MIT), bartowski's
     * GGUF. Q4_1 on the owner's pick ("made for Apple silicon"): a plain legacy quant with fast Metal
     * kernels. The GGUF declares architecture "qwen35" (read from the file's header, 2026-09-25),
     * which prism-b10685 lists in src/llama-arch.cpp. Hybrid backbone: 32 layers, full attention on
     * every 4th (8 layers, 4 KV heads x 256), gated-delta recurrent state on the rest.
     * The name was last used by MedMO-4B (medmo-4b), removed earlier; this is a different model.
     * No draft: its tokenizer (248,320 tokens) is not Qwen3's. Text only: the repo has a 0.92 GB
     * mmproj, left off until a phone has exercised it. LABS until measured on a 12 GB phone
     * (audit, "Do not build": no new pack is promoted before it is measured). */
    "mimo-cortex-9b": {
      labs: true,
      label: "MAiK Cortex",
      actual: "MiMo V2.6 Distill Qwen 9B (Xiaomi, Qwen3.5 9B base, GGUF Q4_1, bartowski)",
      tier: 6,
      noThink: true,
      note: "A 9B reasoning model in 5.94 GB. Needs a 12 GB phone. Not medically fine-tuned; checked against the Knowledge Base.",
      guide: {
        speed: 1, medical: 2, general: 3,
        bestFor: "Flagship phones with 12 GB memory, for strong general reasoning offline.",
        why: "A 9-billion-parameter model distilled from a larger reasoning model, at a 4-bit quant that runs well on Apple silicon.",
        pick: "Only on a 12 GB phone, and not yet measured on one: expect a long load and slow answers. No medical fine-tuning; checked against the Knowledge Base."
      },
      nCtx: 4096,
      nPredict: 768,
      files: [{
        name: "mimo-v2.6-distill-qwen-9b-q4_1.gguf",
        url: HF + "/bartowski/MiMo-V2.6-Distill-Qwen-9B-GGUF/resolve/main/MiMo-V2.6-Distill-Qwen-9B-Q4_1.gguf?download=true",
        bytes: 5944858144,   // exact: HF API size and a live content-length agree
        sha256: "b50ab7a1ba4b195e8d7c1ec84f4babf00207bb14c506066d3e151dd435b02b4a"   // lfs.oid from the HF API
      }]
    }
  };

  /** Packs in recommended order: MxCore -> Neural -> Horizon. */
  function packIds() {
    // `tier || 99` sent tier 0 to the BACK, because 0 is falsy - so the entry pack, the one that
    // should be offered first, sorted last. Any future tier 0 would have hit the same trap.
    var rank = function (id) { var t = PACKS[id].tier; return typeof t === "number" ? t : 99; };
    return Object.keys(PACKS).sort(function (a, b) { return rank(a) - rank(b); });
  }

  /* ── CAPABILITIES + DEVICE SUITABILITY (owner directive, 2026-09-11) ──────────────────────────
   * "Local AI" is now a hard policy (maik-engine.js), and a feature that the selected pack cannot
   * do must name a pack that can. That needs the registry to SAY what each pack can do, and to say
   * whether a pack will run WELL on this phone before it is ever offered as a download. Both live
   * here, next to the packs, so there is one registry and not a second one.
   *
   * CAPS, keyed by pack id. Values are relative within this lineup and come from the registry
   * notes above, not from benchmarks nobody has run:
   *   medical    tuned on medical text (Lite, MedGemma, MedPsy). Bonsai and Gemma 4 are general.
   *   kb         answers are grounded in the Knowledge Base and checked claim by claim (all text packs since 2026-09-18).
   *   json       strict structured-output reliability: 0 none, 1 weak, 2 good. Bonsai Swift's own
   *              note says "weaker at following strict formats", so it is 1 and never picked for
   *              extraction work.
   *   reasoning  1 low, 2 mid, 3 high, relative. Max > Apex ~ Bonsai > MedGemma ~ Horizon > Lite.
   *   ramGB      the total-RAM floor the pack is known to run on with the app alive beside it.
   *              Max: "needs a 12 GB phone" (its note). The two ~1.1 GB packs are the 6 GB ones.
   *   kvGBat4k   KV cache at a 4096 context, computed as an f16 cache: 2 * layers *
   *              kvHeads * headDim * 2 B per token. Qwen3-1.7B 28x8x128 -> 0.47; Gemma 3 4B 34x4x256
   *              -> 0.57 full (less with its sliding-window cache); Qwen3-4B/8B 36x8x128 -> 0.60; the
   *              27B hybrid is not derivable this way, 1.30 fits PrismML's 5.2 GB peak figure.
   *              Packs now load a q8_0 KV cache by default (perf plan #4, half this), so the f16
   *              figure is a deliberate over-estimate: a device that refuses q8 falls back to f16,
   *              and maik-local.js wantCtx() sizes the 8K headroom against it. (Comment corrected,
   *              audit T63: it used to say llama_jni.cpp sets no type_k/type_v.)
   *              Nothing here reads a model's "128K" and believes it.
   *   lang       languages with a PASSING offline eval (test/run-local-translate-eval.mjs). Empty
   *              until measured: a model that technically emits Telugu is not thereby safe for a
   *              prescription line, and nobody has measured that yet. Fill in from the eval only.
   * vision is not repeated here: a pack can see iff it has a `vision` projector entry above. */
  // kb (owner, 2026-09-18): every text pack reads the Knowledge Base and is checked CLAIM BY CLAIM
  // (kb/ai/maik-grounding.js), not answer-by-answer; the flag stays so a future pack that cannot
  // follow a "reference material" prompt can opt out. maik-local.js ragEligible() reads it.
  var CAPS = {
    "maik-lite":         { medical: true,  kb: true,  json: 2, reasoning: 1, ramGB: 6,  kvGBat4k: 0.47, lang: [] },
    "maik-mxcore":       { medical: true,  kb: true,  json: 2, reasoning: 2, ramGB: 8,  kvGBat4k: 0.55, lang: [] },
    "maik-clinical":     { medical: true,  kb: true,  json: 2, reasoning: 2, ramGB: 8,  kvGBat4k: 0.55, lang: [] },
    "maik-clinical-compact": { medical: true, kb: true, json: 2, reasoning: 2, ramGB: 6, kvGBat4k: 0.55, lang: [] },
    "clinical-kompact-v1": { medical: true, kb: true, json: 2, reasoning: 2, ramGB: 6, kvGBat4k: 0.55, lang: [] },
    "maik-clinical-2":   { medical: true,  kb: true,  json: 2, reasoning: 2, ramGB: 8,  kvGBat4k: 0.40, lang: [] },
    "maik-neural":       { medical: true,  kb: true,  json: 2, reasoning: 2, ramGB: 8,  kvGBat4k: 0.55, lang: [] },
    "maik-horizon":      { medical: false, kb: true,  json: 2, reasoning: 2, ramGB: 8,  kvGBat4k: 0.55, lang: [],
                           warn8: "On an 8 GB phone this pack needs the increased-memory entitlement and is unloaded whenever you switch apps." },
    "maik-apex":         { medical: true,  kb: true,  json: 2, reasoning: 3, ramGB: 8,  kvGBat4k: 0.60, lang: [],
                           warn8: "Flagship phones only: the slowest of the medical packs, with little headroom on 8 GB." },
    "bonsai-ternary-8b": { medical: false, kb: true,  json: 2, reasoning: 3, ramGB: 8,  kvGBat4k: 0.60, lang: [] },
    "bonsai-8b":         { medical: false, kb: true,  json: 1, reasoning: 2, ramGB: 6,  kvGBat4k: 0.60, lang: [] },
    "bonsai-27b":        { medical: false, kb: true,  json: 2, reasoning: 3, ramGB: 12, kvGBat4k: 1.30, lang: [] },
    // Cortex: only 8 of 32 layers keep a KV cache (2x8x4x256x2 B x 4096 = 0.13 GB); +0.02 recurrent state
    "mimo-cortex-9b":    { medical: false, kb: true,  json: 2, reasoning: 3, ramGB: 12, kvGBat4k: 0.15, lang: [] },
    // Search pack: 210 MB of weights and a short embedding context, so the floor is generous (6 GB,
    // the lowest chat tier). It never answers, so medical/kb/json/reasoning describe nothing and stay
    // at their falsy defaults; recommend() never offers it (it iterates chat packIds only).
    "embedding-gemma-2": { medical: false, kb: false, json: 0, reasoning: 0, ramGB: 6,  kvGBat4k: 0.05, lang: [] }
  };
  // ponytail: one constant for llama.cpp scratch + the app beside the weights. Tune from device data.
  var RUNTIME_GB = 0.4;

  /** Everything a feature needs to decide whether pack `id` can do its job. Null for an unknown id. */
  function caps(id) {
    var base = baseIdOf(id), p = PACKS[base], c = CAPS[base] || {};
    // Side registries (the search pack, the edge pack) resolve through pack(), not PACKS: a
    // genuinely unknown id still throws there and stays null (medmo-4b, removed, still does).
    if (!p) { try { p = pack(base); } catch (e) { return null; } }
    var out = {};
    for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) out[k] = c[k];
    out.id = base; out.label = p.label; out.vision = !!p.vision; out.nCtx = p.nCtx || 4096;
    out.bytes = totalBytes(base); out.visionBytes = p.vision ? (p.vision.bytes || 0) : 0; out.draftBytes = p.draft ? (p.draft.bytes || 0) : 0;
    return out;
  }
  /* GRADES (owner, 2026-09-21: "Like MBBS MD DM give some name"). The clinician's own ladder, used
   * instead of gigabytes or vendor names to say what a model IS. MBBS is our own doctor, MD the
   * medical specialists we trained to work as one, DM the super specialist (MaiK Cloud), and PhD
   * the general models: very well read, not a physician. The grade is DERIVED from the registry
   * (own / caps.medical), never hand-kept, so a new pack cannot land ungraded. */
  var GRADES = {
    MBBS: { code: "MBBS", name: "Our own doctor", blurb: "Fast, small, ours. Everyday questions." },
    MD:   { code: "MD",   name: "Medical specialist", blurb: "Deeper clinical detail, bigger download." },
    DM:   { code: "DM",   name: "Super specialist", blurb: "Our super specialist. The best answer, needs network." },
    PhD:  { code: "PhD",  name: "Scholar, not a doctor", blurb: "Broad knowledge, not a doctor. Answer everything you want." }
  };
  function grade(id) {
    var p = PACKS[baseIdOf(id)], c = CAPS[baseIdOf(id)];
    if (p && p.own) return GRADES.MBBS;
    if (c && c.medical) return GRADES.MD;
    return GRADES.PhD;
  }
  /* The three shelves of the model library, in the words the owner used for them. */
  var GROUPS = [
    { key: "own",     title: "Trained by StewardMD", grade: "MBBS",
      note: "Our own models, trained on the StewardMD Knowledge Base to answer the way a doctor does." },
    { key: "medical", title: "Medical specialists",  grade: "MD",
      note: "Well trained medical models. We trained them to work as an MD: they read the Knowledge Base before they answer." },
    { key: "general", title: "General models",       grade: "PhD",
      note: "PhD grade: broad knowledge, not a doctor. Answer everything you want, still checked against the Knowledge Base." }
  ];
  function groupOf(id) {
    var g = grade(id).code;
    return g === "MBBS" ? GROUPS[0] : g === "MD" ? GROUPS[1] : GROUPS[2];
  }

  function fmtGB(bytes) { var gb = bytes / 1e9; return gb >= 1 ? gb.toFixed(2) + " GB" : Math.round(bytes / 1e6) + " MB"; }

  /* What this phone can carry. Every source is a bridge call, so the profile is refreshed
   * asynchronously and READ synchronously from the cached snapshot (the matcher cannot await).
   * refreshDevice() runs at load and again when Settings opens. Sources, and how far to trust each:
   *   ramGB    Android: navigator.deviceMemory. Chromium caps it at 8, so 8 means "8 or more" and
   *            ramGBMin says so. iOS exposes no total-RAM API to JS, so ramGB stays null there and
   *            the jetsam budget below gates instead. Unknown never UPGRADES a verdict.
   *   availGB  capacitor-llama available(): iOS os_proc_available_memory (HARD, jetsam enforces it),
   *            Android availMem (SOFT, mmap survives it). The same numbers ensureLoaded() refuses on.
   *   freeGB   only if the plugin's available() reports freeDisk (bytes). navigator.storage.estimate()
   *            was tried and rejected in review: it is the ORIGIN quota, not free disk, and the
   *            packs are written by the native Filesystem; on WKWebView it is small and fixed and
   *            would have refused every pack. Unknown storage is no opinion. Native follow-up:
   *            report StatFs / volumeAvailableCapacityForImportantUsage from available().
   *   battery  navigator.getBattery() where the WebView has it (Android). iOS: null.
   *   thermal  no WebView API on either platform. Not modelled, and the UI says so rather than guess. */
  var _device = { platform: platformName(), ramGB: null, ramGBMin: false, availGB: null, hardLimit: false, freeGB: null, battery: null, at: 0 };
  function platformName() { try { var c = cap(); return (c && c.getPlatform) ? c.getPlatform() : "web"; } catch (e) { return "web"; } }
  function device() { return _device; }
  function refreshDevice() {
    var d = { platform: platformName(), ramGB: null, ramGBMin: false, availGB: null, hardLimit: false, freeGB: null, battery: null, at: Date.now() };
    var nav = (typeof navigator !== "undefined") ? navigator : null;
    try { var dm = nav && nav.deviceMemory; if (dm) { d.ramGB = Number(dm); d.ramGBMin = d.ramGB >= 8; } } catch (e) {}
    var L = llama();
    var pA = (L && L.available) ? Promise.resolve().then(function () { return L.available(); }).then(function (a) {
      var v = a && Number(a.availableMemory); if (v > 0) { d.availGB = v / 1e9; d.hardLimit = !!a.memoryIsHardLimit; }
      var t = a && Number(a.totalMemory); if (t > 0) { d.ramGB = Math.round(t / 1e9 * 10) / 10; d.ramGBMin = false; }   // a real total beats the deviceMemory class
      var fd = a && Number(a.freeDisk); if (fd > 0) d.freeGB = fd / 1e9;
    }, function () {}) : Promise.resolve();
    var pB = Promise.resolve();
    try { if (nav && nav.getBattery) pB = nav.getBattery().then(function (b) { if (b) d.battery = { level: Number(b.level), charging: !!b.charging }; }, function () {}); } catch (e) {}
    return Promise.all([pA, pB]).then(function () { _device = d; return d; });
  }
  /** Test hook / manual override: replace the cached snapshot (a simulated 6, 8 or 12 GB phone). */
  function setDevice(d) { _device = d || _device; return _device; }

  /* Will pack `id` run WELL on this phone, not merely download? { level: "ok"|"warn"|"no", reasons, needGB }.
   *   ok    recommended.
   *   warn  offered, with the limitation to expect named in `reasons`.
   *   no    never offered as a recommendation; the UI names the smallest suitable alternative.
   * Rules (owner, 2026-09-11): unknown RAM never upgrades a verdict; a 12 GB-floor pack on a phone
   * whose total cannot be confirmed is "no"; what is free RIGHT NOW is a warning (it changes), but
   * a hard jetsam budget below the need is "no" (it will not load, closing other apps does not help). */
  function suitability(id, dev, opts) {
    dev = dev || _device; opts = opts || {};
    var c = caps(id); if (!c) return { level: "no", reasons: ["Unknown model pack."], needGB: 0 };
    var withVision = !!(opts.vision && c.vision);
    var needGB = c.bytes / 1e9 + (withVision ? c.visionBytes / 1e9 : 0) + (c.kvGBat4k || 0.5) * (c.nCtx / 4096) + RUNTIME_GB;
    var level = "ok", reasons = [];
    function worse(l, why) { if (l === "no" || (l === "warn" && level === "ok")) level = l; reasons.push(why); }
    var ram = dev.ramGB, exact = ram != null && !dev.ramGBMin;
    var hardKnown = !!(dev.hardLimit && dev.availGB != null);
    // deviceMemory is a power-of-two CLASS (a 6 GB phone reports 4 or 8), hence "reports", not "has".
    if (exact && ram < c.ramGB) worse("no", "Needs a " + c.ramGB + " GB phone; this one reports " + ram + " GB.");
    else if (c.ramGB > 8 && (ram == null || dev.ramGBMin)) {
      // Neither platform lets JS read a total above 8. Only a generous free-memory reading argues for it.
      if (dev.availGB != null && dev.availGB >= c.ramGB * 0.4) worse("warn", "Needs a " + c.ramGB + " GB phone. Total memory could not be read, but " + dev.availGB.toFixed(1) + " GB is free right now.");
      else worse("no", "Needs a " + c.ramGB + " GB phone, and this phone's total memory could not be confirmed.");
    }
    else if (ram == null && c.ramGB >= 8 && !hardKnown) worse("warn", "Needs an 8 GB phone; this phone's total memory could not be read.");
    else if (ram != null && needGB > ram * 0.5) worse("warn", "Uses about " + needGB.toFixed(1) + " GB of " + ram + (dev.ramGBMin ? "+" : "") + " GB: little headroom, unloaded whenever you switch apps.");
    if (c.warn8 && (ram == null || ram <= 8)) worse("warn", c.warn8);
    if (dev.availGB != null) {
      // "no" uses the SAME test ensureLoaded() applies before a load (weights x 1.15 against a hard
      // budget), so the panel never refuses a pack that the loader accepts; the fuller estimate
      // with KV cache and runtime on top is a warning, because that is where eviction starts.
      var weightsGB = (c.bytes + (withVision ? c.visionBytes : 0)) / 1e9;
      if (dev.hardLimit && dev.availGB < weightsGB * 1.15) worse("no", "This phone can hold about " + dev.availGB.toFixed(1) + " GB in memory for the app; this model needs about " + needGB.toFixed(1) + " GB. (If another model is loaded, remove it first.)");
      else if (dev.hardLimit && dev.availGB < needGB * 1.15) worse("warn", "About " + dev.availGB.toFixed(1) + " GB of memory is available to the app; with its working memory this model wants about " + needGB.toFixed(1) + " GB, so expect it to be unloaded when you switch apps.");
      else if (!dev.hardLimit && dev.availGB < needGB * 0.35) worse("warn", "Only " + dev.availGB.toFixed(1) + " GB free right now; close other apps before using it.");
    }
    if (dev.freeGB != null) {
      var diskNeed = (c.bytes + (withVision ? c.visionBytes : 0)) / 1e9 * 1.1;
      if (dev.freeGB < diskNeed) worse("no", "Needs about " + diskNeed.toFixed(1) + " GB free storage; about " + dev.freeGB.toFixed(1) + " GB is free.");
    }
    if (dev.battery && dev.battery.level >= 0 && dev.battery.level < 0.15 && !dev.battery.charging && c.bytes > 1.5e9) worse("warn", "Battery is low; a large model drains it quickly. Plug in first.");
    return { level: level, reasons: reasons, needGB: Math.round(needGB * 10) / 10, vision: withVision };
  }

  /* Packs that satisfy `need` on this device, best first: { recommended: [...], unsuitable: [...] }.
   * need: { vision, json, reasoning, medical, lang }. Ranking: level ok before warn; medical when the
   * feature asked for it; then the SMALLEST download (owner: never automatically the biggest).
   * Level "no" packs are returned separately with their reason so the UI can say why. */
  function recommend(need, dev, opts) {
    need = need || {}; opts = opts || {};
    var rec = [], no = [];
    packIds().forEach(function (id) {
      var c = caps(id); if (!c) return;
      if (need.vision && !c.vision) return;
      if (need.json != null && (c.json || 0) < need.json) return;
      if (need.reasoning != null && (c.reasoning || 0) < need.reasoning) return;
      if (need.lang && (c.lang || []).indexOf(need.lang) < 0) return;
      if (opts.exclude && opts.exclude.indexOf(id) >= 0) return;
      var s = suitability(id, dev, { vision: !!need.vision });
      var bytes = c.bytes + (need.vision ? c.visionBytes : 0);
      var have = false; try { have = installedCached(id) && (!need.vision || installedCached(visionIdOf(id))); } catch (e) {}
      var row = { id: id, label: c.label, bytes: bytes, size: fmtGB(bytes), medical: !!c.medical, kb: !!c.kb, vision: c.vision,
                  reasoning: c.reasoning, ramGB: c.ramGB, level: s.level, reasons: s.reasons, needGB: s.needGB, installed: have };
      (s.level === "no" ? no : rec).push(row);
    });
    rec.sort(function (a, b) {
      if (a.level !== b.level) return a.level === "ok" ? -1 : 1;
      if (need.medical && a.medical !== b.medical) return a.medical ? -1 : 1;
      return a.bytes - b.bytes;
    });
    return { recommended: rec, unsuitable: no };
  }

  /* VISION AS A SUB-PACK, "<packId>#vision".
   *
   * The projector (mmproj) is a second, optional file: 851 MB for MxCore/Neural, 986 MB for Horizon,
   * on top of a 2.5-3.1 GB model. The native downloader reads files[0], so a multi-file pack would
   * have meant reworking the download loop, the queue, the sidecar and the progress UI.
   *
   * Instead a synthetic pack id resolves to the vision file alone. Everything downstream - the
   * one-at-a-time queue, chunked ranged parts, the .parts sidecar, resume, the progress rows - works
   * on it unchanged, because as far as those are concerned it is just another pack with one file.
   */
  var VISION_SUFFIX = "#vision", DRAFT_SUFFIX = "#draft";   // the speed draft rides the same sub-pack machinery
  var MLX_MARK = "#mlx:";   // "<id>#mlx:<file>": one file of the pack's MLX build (see MLX_TB8 above)
  function isVisionId(id) { return String(id || "").slice(-VISION_SUFFIX.length) === VISION_SUFFIX; }
  function isDraftId(id) { return String(id || "").slice(-DRAFT_SUFFIX.length) === DRAFT_SUFFIX; }
  function isMlxId(id) { return String(id || "").indexOf(MLX_MARK) > 0; }
  function baseIdOf(id) {
    if (isMlxId(id)) return String(id).slice(0, String(id).indexOf(MLX_MARK));
    if (isVisionId(id)) return String(id).slice(0, -VISION_SUFFIX.length);
    if (isDraftId(id)) return String(id).slice(0, -DRAFT_SUFFIX.length);
    return String(id);
  }
  function visionIdOf(id) { return baseIdOf(id) + VISION_SUFFIX; }
  function draftIdOf(id) { return baseIdOf(id) + DRAFT_SUFFIX; }
  /** The vision file for a pack, or null when that model cannot see (Apex is text-only). */
  function visionFile(id) { var p = PACKS[baseIdOf(id)]; return (p && p.vision) || null; }
  function hasVision(id) { return !!visionFile(id); }
  /** The speculative-decoding draft for a pack, or null when it has none.
   *
   * A DRAFT MUST BE SMALL NEXT TO ITS TARGET (audit T26, 2026-09-25). Speculation pays only when a
   * draft token costs a small fraction of a target token. The 0.64 GB Qwen3-0.6B draft is 55% of MAiK
   * Swift (1.16 GB) and 28% of MAiK Prime (2.31 GB): each proposal costs a large share of what it
   * saves, and on CPU-only Android the extra memory traffic is a likely net loss. MxCore and Neural
   * keep their 0.29 GB gemma-3-270m draft (about 11% of a 2.5 to 2.8 GB target). A draft above
   * DRAFT_MAX_RATIO of the target's bytes is treated as absent: never downloaded, never loaded.
   * ponytail: a byte ratio, not a measured speedup; replace with per-pack tok/s once the device
   * bench records draft acceptance. */
  var DRAFT_MAX_RATIO = 0.15;
  function draftFile(id) {
    var base = baseIdOf(id), p = PACKS[base], d = p && p.draft;
    if (!d) return null;
    var target = (p.files || []).reduce(function (s, f) { return s + (f.bytes || 0); }, 0);
    return (target > 0 && (d.bytes || 0) <= DRAFT_MAX_RATIO * target) ? d : null;
  }
  function hasDraft(id) { return !!draftFile(id); }

  /* ── MLX build (iOS only, flag smd_maik_mlx, default OFF) ──
   * mlxEnabled() is the one switch: the flag AND an iOS device. Android never takes this path; it
   * keeps llama.cpp. Everything below is inert while it is false: no row, no download, no load. */
  var MLX_FLAG = "smd_maik_mlx";
  function mlxEnabled() { return lget(MLX_FLAG) === "1" && platformName() === "ios"; }
  /** Can this device run MLX at all: an iPhone whose build links capacitor-mlx. Offers the Labs switch. */
  function mlxAvailable() {
    try { var c = cap(); return platformName() === "ios" && !!(c && c.Plugins && c.Plugins.Mlx); } catch (e) { return false; }
  }
  /** The Labs switch. Off leaves any downloaded MLX files in place (Remove deletes them). */
  function setMlxEnabled(on) { if (on) lset(MLX_FLAG, "1"); else lrem(MLX_FLAG); return mlxEnabled(); }
  /** Canonical pack id whose MLX sub-packs ("<owner>#mlx:<file>") hold install/download state.
   *  Packs sharing the same MLX file array (Clinical and Clinical Compact) resolve to the first pack
   *  so one download is shared on disk and in localStorage without pulling 2.6 GB twice. */
  function mlxOwnerId(id) {
    var base = baseIdOf(id), p = PACKS[base];
    if (!p || !p.mlx) return base;
    var ks = Object.keys(PACKS);
    for (var i = 0; i < ks.length; i++) if (PACKS[ks[i]].mlx === p.mlx) return ks[i];
    return base;
  }
  function mlxFiles(id) { var p = PACKS[baseIdOf(id)]; return (p && p.mlx) || []; }
  function hasMlx(id) { return mlxFiles(id).length > 0; }
  /** One sub-pack id per MLX file, weights LAST so the small files are in place before the long one. */
  function mlxIdsOf(id) {
    var owner = mlxOwnerId(id);
    return mlxFiles(owner).slice().sort(function (a, b) { return (a.bytes || 0) - (b.bytes || 0); })
      .map(function (f) { return owner + MLX_MARK + f.file; });
  }
  /** The weights sub-pack: the one that takes the time, so the UI shows its progress. */
  function mlxMainIdOf(id) { var ids = mlxIdsOf(id); return ids.length ? ids[ids.length - 1] : ""; }
  function mlxBytes(id) { return mlxFiles(id).reduce(function (s, f) { return s + (f.bytes || 0); }, 0); }
  function mlxInstalledCached(id) {
    var ids = mlxIdsOf(id);
    return ids.length > 0 && ids.every(function (s) { return installedCached(s); });
  }
  /** MLX answers for this pack only when the flag is on, on iOS, and every file is verified on disk. */
  function mlxReady(id) { return mlxEnabled() && hasMlx(id) && mlxInstalledCached(id); }
  /** Download every missing MLX file, one after another through the ordinary queue. */
  var _mlxBusy = {};   // owner id -> true while ensureMlx() is walking its files
  function ensureMlx(id) {
    var owner = mlxOwnerId(id);
    if (!hasMlx(owner)) return Promise.reject(new Error("no MLX build for: " + id));
    if (_mlxBusy[owner]) return Promise.reject(new Error("already downloading"));
    _mlxBusy[owner] = true;
    var done = function () { delete _mlxBusy[owner]; emit(mlxMainIdOf(owner)); };
    return mlxIdsOf(owner).reduce(function (chain, sid) {
      return chain.then(function () { return installedCached(sid) ? null : ensure(sid, null); });
    }, Promise.resolve()).then(function () { done(); return { installed: true }; }, function (e) { done(); throw e; });
  }
  function mlxBusy(id) { return !!_mlxBusy[mlxOwnerId(id)]; }
  function removeMlx(id) {
    return mlxIdsOf(id).reduce(function (chain, sid) {
      return chain.then(function () { return remove(sid).catch(function () {}); });
    }, Promise.resolve());
  }
  /** { files: { "config.json": "/abs/path", ... } } for the capacitor-mlx plugin's load(). */
  function mlxPaths(id) {
    var owner = mlxOwnerId(id), out = {};
    return mlxFiles(owner).reduce(function (chain, f) {
      return chain.then(function () {
        return pathFor(owner + MLX_MARK + f.file).then(function (p) {
          if (!p) throw new Error("MLX file missing: " + f.file);
          out[f.file] = p;
        });
      });
    }, Promise.resolve()).then(function () { return { files: out }; });
  }

  function pack(id) {
    if (isVisionId(id)) {
      var base = PACKS[baseIdOf(id)], vf = base && base.vision;
      if (!vf) throw new Error("no vision pack for: " + id);
      // A one-file synthetic pack. nPredict/nCtx are irrelevant here (nothing generates from it).
      return { label: base.label + " vision", actual: base.actual + " projector", tier: base.tier,
               files: [vf], visionOf: baseIdOf(id) };
    }
    if (isDraftId(id)) {
      var baseD = PACKS[baseIdOf(id)], df = baseD && baseD.draft;
      if (!df) throw new Error("no draft pack for: " + id);
      return { label: baseD.label + " speed draft", actual: df.name + " (speculative-decoding draft)", tier: baseD.tier,
               files: [df], draftOf: baseIdOf(id) };
    }
    if (isMlxId(id)) {
      var baseM = PACKS[baseIdOf(id)], want = String(id).slice(String(id).indexOf(MLX_MARK) + MLX_MARK.length);
      var mf = baseM && (baseM.mlx || []).filter(function (f) { return f.file === want; })[0];
      if (!mf) throw new Error("no MLX file for: " + id);
      return { label: baseM.label + " iPhone engine", actual: baseM.actual + " (MLX " + want + ")", tier: baseM.tier,
               files: [mf], mlxOf: baseIdOf(id) };
    }
    if (id === EMBED_ID) return EMBED_PACK;   // search pack: same machinery, never a chat model
    var p = PACKS[id]; if (!p) throw new Error("unknown pack: " + id); return p;
  }
  function relPath(f) { return SUBDIR + "/" + f; }
  function totalBytes(id) { return pack(id).files.reduce(function (s, f) { return s + (f.bytes || 0); }, 0); }
  function sizeLabel(id) {
    var gb = totalBytes(id) / 1e9;
    return (gb >= 1 ? gb.toFixed(2) + " GB" : Math.round(totalBytes(id) / 1e6) + " MB");
  }

  function cap() { try { return (typeof window !== "undefined" && window.Capacitor) || null; } catch (e) { return null; } }
  function isNative() { var c = cap(); return !!(c && c.isNativePlatform && c.isNativePlatform()); }
  function fs() { var c = cap(); return (c && c.Plugins && c.Plugins.Filesystem) || null; }
  function llama() { var c = cap(); return (c && c.Plugins && c.Plugins.Llama) || null; }

  // Prefer the pristine WebView fetch: on native, CapacitorHttp replaces window.fetch with a
  // bridge version that base64-marshals whole responses. Same reasoning as kardiox-model-manager.
  function fetchImpl() {
    try { if (typeof window !== "undefined" && typeof window.CapacitorWebFetch === "function") return window.CapacitorWebFetch.bind(window); } catch (e) {}
    return (typeof fetch !== "undefined") ? fetch : null;
  }

  var KEY_ACTIVE = "stewardmd.maikPack";
  var KEY_DLID = "smd_maik_dlid_";     // DownloadManager id per pack, so a transfer survives the app

  // In-flight download state lives on the MODULE, not in the settings view, so closing Settings
  // does not stop or lose a download and reopening re-attaches to the live numbers.
  var _state = {};
  var _subs = [];
  function state(id) {
    return _state[id] || { downloading: false, frac: installedCached(id) ? 1 : 0, done: installedCached(id), err: null };
  }
  function subscribe(cb) {
    if (typeof cb !== "function") return function () {};
    _subs.push(cb);
    return function () { var i = _subs.indexOf(cb); if (i > -1) _subs.splice(i, 1); };
  }
  function emit(id) {
    var st = state(id);
    for (var i = 0; i < _subs.length; i++) { try { _subs[i](id, st); } catch (e) {} }
  }

  /**
   * Re-attach the UI to any download the OS is still carrying.
   *
   * The native downloader survives app relaunch; this module's _state does not. Without this a
   * transfer that is genuinely running reads as "Not downloaded" until the row is touched, which is
   * both wrong and an invitation to start a second one. Called once at startup.
   */
  function resumeUiForBackgroundDownloads() {
    var L = llama();
    if (!isNative() || !L || !L.downloadStatus) return Promise.resolve(false);
    // Vision sub-packs are included: a projector download can outlive the app exactly like a model
    // one, and if it is not adopted here the UI reports it as absent and offers to start a second.
    var ids = Object.keys(PACKS);
    Object.keys(PACKS).forEach(function (b) { if (PACKS[b].vision) ids.push(b + VISION_SUFFIX); });
    ids.push(EMBED_ID);   // the 210 MB search pack resumes the same way a chat pack does
    // MLX files too, but only where MLX is on: with the flag off nothing ever started one.
    if (mlxEnabled()) Object.keys(PACKS).forEach(function (b) {
      mlxIdsOf(b).forEach(function (sid) { if (ids.indexOf(sid) < 0) ids.push(sid); });
    });
    return ids.reduce(function (chain, id) {
      return chain.then(function (found) {
        if (_state[id] && _state[id].downloading) return found;
        var f = pack(id).files[0];   // pack(), not PACKS[], so "<id>#vision" resolves too
        return L.downloadStatus({ id: lget(KEY_DLID + id) || "", name: f.name }).then(function (st) {
          st = st || {};
          var live = st.state === "running" || st.state === "pending" || st.state === "paused";
          /* AUTO-RESUME AN INTERRUPTED DOWNLOAD.
           *
           * A transfer can be left half-done with no live task behind it: the app was updated, the
           * process was killed, or the OS dropped the session. The native side reports "paused" with
           * committed parts on disk, and until now nothing restarted it - the row simply sat at 63%
           * until somebody noticed and tapped Download. That is a poor outcome for a 2.5 GB file that
           * has already been paid for, and worse when the model is the thing the app is waiting on.
           *
           * NOT resumed when the clinician paused it themselves. Overriding a deliberate pause on a
           * metered connection would be its own bug, so an explicit Pause records a marker here and
           * this skips those.
           */
          if (!live) {
            var partial = (st.bytes || 0) > 0 && !installedCached(id);
            var userPaused = lget(KEY_USERPAUSE + id) === "1";
            if (partial && !userPaused) {
              _state[id] = { downloading: true, frac: (f.bytes ? Math.min(1, st.bytes / f.bytes) : 0),
                             bytes: st.bytes || 0, total: f.bytes || st.total || 0, mbps: 0, etaS: null,
                             note: "Resuming where it stopped", err: null, done: false, background: true };
              emit(id);
              ensure(id, null).catch(function () {});
              return true;
            }
            return found;
          }
          // Adopt it: show real progress, and let ensure() re-attach rather than start a duplicate.
          var total = f.bytes || st.total || 0;
          _state[id] = {
            downloading: st.state !== "paused", frac: total ? Math.min(1, (st.bytes || 0) / total) : 0,
            bytes: st.bytes || 0, total: total, mbps: 0, etaS: null,
            note: st.state === "paused" ? "Waiting for a connection" : "Downloading in the background",
            err: null, done: false, background: true
          };
          emit(id);
          // Keep polling so the UI keeps moving, and settle the marker when it finishes.
          ensure(id, null).catch(function () {});
          return true;
        }).catch(function () { return found; });
      });
    }, Promise.resolve(false));
  }

  /** Which pack the on-device engine should run. Defaults to the primary (MedGemma). */
  // Default pin (audit T27, 2026-09-25): MaiK Lite, our own model and the smallest and fastest
  // pack, not MxCore. A clinician's own choice (KEY_ACTIVE) is untouched.
  function activePack() { var v = lget(KEY_ACTIVE); return PACKS[v] ? v : "maik-lite"; }
  // The search pack can never answer, so it can never be the active pack. Refusing here (not just
  // hiding the row) keeps a stray id out of the answering engine even if a caller passes it raw.
  function setActivePack(id) { if (isEmbed(id)) return activePack(); if (PACKS[id]) lset(KEY_ACTIVE, id); return activePack(); }

  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lrem(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function abToB64(ab) {
    var bytes = new Uint8Array(ab), bin = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return (typeof btoa !== "undefined") ? btoa(bin) : Buffer.from(bytes).toString("base64");
  }

  /* ── on-disk size of one file (0 when absent, and 0 when INCOMPLETE) ──
   *
   * A partial chunked download reports 0, not its byte count, and that is deliberate. The native
   * chunked downloader creates the final file at its FULL length up front so parts can be written at
   * their own offsets, so an unfinished 2.49 GB model measures exactly 2.49 GB on disk. Every
   * completeness test here compares size against the expected size, so without this a half-downloaded
   * model was reported INSTALLED - it was never resumed, and it was offered as ready to run.
   *
   * Observed: a download stranded at 24/38 parts by an app update, with the UI calling it complete.
   *
   * Only the native path can be partial in this sense; the web chunked loop appends progressively and
   * writes no sidecar, so its callers (resume offset, verify) are unaffected.
   */
  function sizeOf(name) {
    var L = llama();
    if (isNative() && L && L.modelPath) {
      return L.modelPath({ name: name })
        .then(function (r) { return (r && r.partial) ? 0 : ((r && r.bytes) || 0); })
        .catch(function () { return 0; });
    }
    var F = fs(); if (!F) return Promise.resolve(0);
    return F.stat({ path: relPath(name), directory: DIR })
      .then(function (s) { return (s && s.size) || 0; })
      .catch(function () { return 0; });
  }

  // ── install state ──
  // installedCached() is SYNCHRONOUS because maik-engine.js settingsHTML() renders synchronously.
  // The marker is only written after a verified download, and cleared by remove().
  // The registry's current sha256 for a pack's primary (model) file, or null when the pack
  // declares none (e.g. still-unverified upstream files) - those never force a re-download.
  function registrySha(id) { try { return pack(id).files[0].sha256 || null; } catch (e) { return null; } }
  // A pack whose registry sha moved since it was verified on disk is treated as NOT installed,
  // even though size+magic still pass - that mismatch IS the retrain-shipped-but-stale bug.
  function shaStale(id) { var want = registrySha(id); return !!want && lget(SHA_PREFIX + id) !== want; }

  function installedCached(id) { return lget(MARK_PREFIX + id) === "1" && !shaStale(id); }

  function installed(id) {
    if (!isNative() || !fs()) return Promise.resolve(false);
    if (shaStale(id)) { lrem(MARK_PREFIX + id); return Promise.resolve(false); }
    var files = pack(id).files;
    return files.reduce(function (chain, f) {
      return chain.then(function (ok) {
        if (!ok) return false;
        return sizeOf(f.name).then(function (n) { return f.bytes ? n === f.bytes : n > 0; });
      });
    }, Promise.resolve(true)).then(function (ok) {
      // Size matches, but is every part in? A preallocated file measures full size from the start.
      if (!ok) return false;
      var L = llama();
      if (!(L && L.modelPath)) return true;
      return L.modelPath({ name: files[0].name }).then(function (mp) { return !(mp && mp.partial); }, function () { return true; });
    }).then(function (ok) {
      if (ok) { lset(MARK_PREFIX + id, "1"); var s = registrySha(id); if (s) lset(SHA_PREFIX + id, s); }
      else lrem(MARK_PREFIX + id);
      return ok;
    });
  }

  // ── absolute on-device path for the native plugin's load() ──
  function pathFor(id) {
    var name = pack(id).files[0].name;
    var L = llama();
    // The native downloader owns model storage (DownloadManager cannot write the internal files
    // dir), so it is the only authority on where a model actually is.
    if (isNative() && L && L.modelPath) {
      return L.modelPath({ name: name }).then(function (r) { return (r && r.path) || ""; });
    }
    var F = fs(); if (!F) return Promise.reject(new Error("no filesystem"));
    return F.getUri({ path: relPath(name), directory: DIR })
      .then(function (r) { return String((r && r.uri) || "").replace(/^file:\/\//, ""); });
  }

  /* ── BACKGROUND download (native) ───────────────────────────────────────────
   * On native the transfer is handed to the OS (Android DownloadManager / iOS background
   * URLSession) via the capacitor-llama plugin, so it keeps going when the app is backgrounded or
   * killed - which is exactly what someone does after starting a 2.5 GB download. The JS chunk loop
   * below is kept only for the web PWA, where there is no plugin.
   *
   * This also removes the bug the chunk loop needed workarounds for: no 2 MiB Range slicing, no
   * base64 across the bridge, no per-chunk retry. The OS owns resume and network changes.
   */
  function nativeDownload(id, onProgress) {
    var L = llama(), pk = pack(id), f = pk.files[0];
    var total = f.bytes || 0;
    var t0 = Date.now(), startBytes = 0, stopped = false;   // startBytes re-seeded just below

    /* SEED FROM WHAT IS ALREADY KNOWN, do not zero it.
     *
     * resumeUiForBackgroundDownloads() adopts a transfer that outlived the app and fills in its real
     * byte count, then calls ensure() to keep polling. Zeroing here threw that away, so the bar
     * dropped to 0% and climbed back on the next poll - and a transfer resumed at 89% looked like it
     * had restarted from nothing. startBytes also has to begin from those bytes, or the first rate
     * sample counts already-downloaded data as though it arrived just now.
     */
    var prev = _state[id] || {};
    startBytes = prev.bytes || 0;
    _state[id] = { downloading: true, frac: prev.frac || 0, bytes: prev.bytes || 0, total: total,
                   mbps: 0, etaS: null, note: prev.note || "Starting", err: null, done: false,
                   background: true };
    _state[id].cancel = function () {
      stopped = true;
      var did = lget(KEY_DLID + id);
      // Android cancels by DownloadManager id, iOS by destination file name. Send both.
      if (L.downloadCancel) L.downloadCancel({ id: did || "", name: f.name });
    };
    emit(id);

    /* RATE OVER A ROLLING WINDOW, not an average since the start.
     *
     * The average-since-start is the reason a stalled transfer showed "89.7% of 2.83 GB" with no rate
     * and no ETA at all: once a stream is throttled, dividing all bytes by all elapsed time decays
     * towards zero, the rate rounds to 0.0 and the UI drops both fields. A rolling window reports
     * what the connection is doing NOW, which is the number a clinician can actually act on.
     */
    var samples = [];
    function report(bytes, note) {
      var st = _state[id]; if (!st) return;
      var now = Date.now();
      samples.push({ t: now, b: bytes });
      while (samples.length > 2 && now - samples[0].t > RATE_WINDOW_MS) samples.shift();
      var head = samples[0], dt = (now - head.t) / 1000, moved = bytes - head.b;
      st.bytes = bytes;
      st.frac = total ? Math.min(1, bytes / total) : 0;
      st.mbps = dt >= 2 ? Math.max(0, moved / dt / 1e6) : 0;
      st.etaS = (st.mbps > 0.01 && total) ? Math.round((total - bytes) / (st.mbps * 1e6)) : null;
      if (note) st.note = note;
      emit(id);
      if (onProgress) onProgress(st.frac, note);
    }

    function fresh() {
      // `total` lets the native side split the file into ranged parts. iOS throttles background
      // transfers PER TASK (measured: 1.08 MB/s on one stream, 4.77 MB/s on four), so the expected
      // size is what turns a slow download into a fast one.
      return L.downloadStart({ url: f.url, name: f.name, title: pk.label, total: f.bytes || 0 }).then(function (r) {
        lset(KEY_DLID + id, String(r.id));
        report(0, "Downloading in the background");
        return String(r.id);
      });
    }

    // Re-attach to an existing transfer if one is already in flight for this pack.
    function begin() {
      var existing = lget(KEY_DLID + id);
      if (!existing) return fresh();
      return L.downloadStatus({ id: existing, name: f.name }).then(function (s) {
        /* Re-attach ONLY to a transfer that is genuinely running.
         *
         * This used to accept state "paused" as proof that a transfer existed. On iOS "paused" is
         * exactly what status() returns when there is NO live task but committed parts are on disk -
         * which is the state after every app relaunch or update. So the poller re-attached to nothing
         * and sat there reporting "Waiting for a connection" while the download never moved. Observed
         * as a model stuck at 24/38 parts across several launches.
         *
         * `live` is reported by the native side and is true only when a task object actually exists.
         * Anything else means start the missing parts - and start() is safe to call, because it reads
         * the sidecar and re-queues only what has not landed.
         */
        // A plugin that predates the `live` flag falls back to the old state test, so an older build
        // keeps working. When the flag IS present it is authoritative, because only the platform knows
        // whether its own "paused" means "waiting for network" (Android) or "no task exists" (iOS).
        var isLive = (s && s.live !== undefined)
          ? !!s.live
          : !!(s && (s.state === "running" || s.state === "pending" || s.state === "paused"));
        if (isLive) {
          startBytes = s.bytes || 0;
          report(s.bytes || 0, "Resuming in the background");
          return existing;
        }
        if (s && (s.bytes || 0) > 0) report(s.bytes, "Resuming where it stopped");
        return fresh();
      }).catch(fresh);
    }

    var lastBytes = -1, lastMoved = Date.now();
    function poll(did) {
      if (stopped) throw new Error("cancelled");
      return L.downloadStatus({ id: did, name: f.name }).then(function (s) {
        s = s || {};
        if (s.total > 0 && !total) { total = s.total; _state[id].total = total; }
        var seen = s.bytes || s.onDisk || 0;
        /* SAY SO WHEN NOTHING IS MOVING.
         *
         * The host throttles individual connections hard and unpredictably - the same file measured
         * 0.5 MB/s on one stream and 21 MB/s on another minutes apart. A transfer can therefore sit
         * at the same byte count for minutes while the UI still shows a progress bar and a Pause
         * button, which reads as the app being broken. It is NOT restarted automatically: at 89.7% of
         * 2.83 GB a restart would throw away 2.5 GB to chase a faster connection. Report it and let
         * the clinician choose.
         */
        if (seen > lastBytes) { lastBytes = seen; lastMoved = Date.now(); }
        var stalledFor = Date.now() - lastMoved;
        var note = s.state === "paused" ? "Waiting for a connection"
                 : stalledFor > STALL_MS ? "Stalled on a slow connection, still trying. Pause and start again to get a new one."
                 : "Downloading in the background";
        report(seen, note);
        if (s.state === "done") {
          var onDisk = s.onDisk || 0;
          if (f.bytes && onDisk !== f.bytes) throw new Error("size mismatch: got " + onDisk + " want " + f.bytes);
          /* SIZE IS NOT COMPLETION. The final file is preallocated at full length before the first
           * part lands, and the native start() used to declare any full-size file "done" on the spot -
           * so a download interrupted at 60% came back after a relaunch as "completed", was marked
           * installed, and the model loaded with holes in it: "generation failure" (owner, iPhone 17
           * Pro, 2026-09-20). The `.parts` sidecar is the authority; ask for it before believing done. */
          if (!L.modelPath) return true;
          return L.modelPath({ name: f.name }).then(function (mp) {
            if (mp && mp.partial) throw new Error("PARTIAL");
            return true;
          }, function () { return true; });
        }
        if (s.state === "failed") throw new Error("download failed (reason " + s.reason + ")");
        if (s.state === "cancelled" || s.state === "none") throw new Error("cancelled");
        return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return poll(did); });
      });
    }

    /* NEVER "Downloaded" BEFORE THE HASH PASSES (QA sheet SMD-03, 2026-09-27: Settings said
     * "Downloaded, Selected" while chat said the file was damaged and removed). Size and the .parts
     * sidecar cannot see bytes that are wrong in place (a resume from a bad offset), so the native
     * plugin hashes the finished file and it must equal the registry's sha256. A mismatch deletes it
     * and downloads it again, once, on its own; a second mismatch stops with a plain message. Packs
     * with no registry hash, or an older native build without modelVerify, keep the previous checks. */
    function hashCheck(pass) {
      var want = f.sha256 ? String(f.sha256).toLowerCase() : "";
      if (!want || !L.modelVerify) return Promise.resolve();
      report(total, "Checking the downloaded file");
      return L.modelVerify({ name: f.name }).then(function (r) {
        if (r && String(r.sha256 || "").toLowerCase() === want) return;
        if (pass >= 1 || stopped) throw new Error("The download was damaged twice in a row. Check the connection and tap Download to try again.");
        report(0, "The file was damaged in transit, downloading it again");
        return (L.modelDelete ? L.modelDelete({ name: f.name }).catch(function () {}) : Promise.resolve())
          .then(function () { lrem(KEY_DLID + id); return fresh().then(poll); })
          .then(function () { return hashCheck(pass + 1); });
      });
    }

    return L.modelPath({ name: f.name }).then(function (mp) {
      // `partial` is what distinguishes "2.49 GB of finished model" from "2.49 GB of preallocated
      // file with 14 parts still missing". Size alone cannot tell them apart.
      // A STALE full-size file (registry sha256 moved since this was verified, e.g. a retrain
      // that kept the same filename/size) must not short-circuit here - it looks identical to a
      // freshly finished download by size alone. Force a real re-fetch instead.
      if (mp && !mp.partial && mp.bytes && f.bytes && mp.bytes === f.bytes) {
        if (!shaStale(id)) return "already";
        return (L.modelDelete ? L.modelDelete({ name: f.name }).catch(function () {}) : Promise.resolve())
          .then(function () { lrem(KEY_DLID + id); return fresh().then(poll); });
      }
      // The final file is created at full length up front and parts are written into it in place, so
      // the overhead is only the parts in flight (8 x 64 MB), not a second copy of the model.
      if (mp && mp.freeBytes > 0 && f.bytes && mp.freeBytes < f.bytes * 1.05 + 600e6) {
        throw new Error("not enough free space (" + (mp.freeBytes / 1e9).toFixed(1) + " GB left, needs " + (f.bytes / 1e9).toFixed(1) + " GB)");
      }
      return begin().then(poll).catch(function (e) {
        // An older native build cannot resume a preallocated file (its start() short-circuits on
        // size), so the only way to a working model there is a clean restart. Once.
        if (String((e && e.message) || e) !== "PARTIAL" || stopped) throw e;
        report(0, "Download was incomplete, starting again");
        return (L.modelDelete ? L.modelDelete({ name: f.name }).catch(function () {}) : Promise.resolve())
          .then(function () { lrem(KEY_DLID + id); return fresh().then(poll); });
      });
    }).then(function () {
      return hashCheck(0);
    }).then(function () {
      lset(MARK_PREFIX + id, "1");
      var s0 = registrySha(id); if (s0) lset(SHA_PREFIX + id, s0);
      lrem(KEY_DLID + id);
      _state[id] = { downloading: false, frac: 1, bytes: total, total: total, mbps: 0, etaS: 0,
                     note: "Ready", err: null, done: true, background: true };
      emit(id);
      if (onProgress) onProgress(1, "Ready");
      return { installed: true };
    }).catch(function (e) {
      var msg = String((e && e.message) || e);
      _state[id] = { downloading: false, frac: (_state[id] && _state[id].frac) || 0,
                     bytes: (_state[id] && _state[id].bytes) || 0, total: total, mbps: 0, etaS: null,
                     note: msg === "cancelled" ? "Paused" : msg, err: msg, done: false, background: true };
      emit(id);
      throw e;
    });
  }

  /**
   * Download every file in the pack, resuming whatever is already on disk.
   * onProgress(fraction, note) is called as bytes land.
   */
  /* ONE TRANSFER AT A TIME, and this is not a style preference.
   *
   * The old guard only stopped downloading the SAME pack twice, so tapping Download on all three
   * tiers started three multi-GB transfers at once. Measured against the real host: three concurrent
   * streams came back at 12.2, 0.5 and 8.6 MB/s - one of the three throttled to a fortieth of the
   * others. On device that showed up as every row frozen (0.0%, 89.7%, 0.0%) with no rate and no ETA,
   * because the average-since-start rate of a stalled transfer rounds to zero.
   *
   * Three at a third of the speed is also the wrong thing to want: a clinician needs ONE working
   * model as soon as possible, not three that are each 30% done.
   */
  var _active = null;                    // pack id currently transferring
  var _queue = [];                       // [{ id, onProgress, resolve, reject }]

  function queuedIds() { return _queue.map(function (q) { return q.id; }); }
  function activeId() { return _active; }

  function _exec(id, onProgress) {
    var L = llama();
    if (isNative() && L && L.downloadStart) return nativeDownload(id, onProgress);
    return ensureChunked(id, onProgress);
  }

  function _drain() {
    if (_active || !_queue.length) return;
    var job = _queue.shift();
    _active = job.id;
    var settle = function (fn, v) {
      _active = null;
      // Re-label whatever is still waiting, then start the next one.
      _queue.forEach(function (q) { _markQueued(q.id); });
      try { fn(v); } finally { _drain(); }
    };
    _exec(job.id, job.onProgress).then(function (r) { settle(job.resolve, r); },
                                      function (e) { settle(job.reject, e); });
  }

  function _markQueued(id) {
    var head = _active && pack(_active) ? pack(_active).label : "another model";
    _state[id] = { downloading: false, queued: true, frac: 0, bytes: 0, total: totalBytes(id),
                   mbps: 0, etaS: null, note: "Waiting for " + head, err: null, done: false };
    emit(id);
  }

  function ensure(id, onProgress) {
    lrem(KEY_USERPAUSE + id);          // asking for it again clears any earlier deliberate pause
    if (_active === id) return Promise.reject(new Error("already downloading"));
    if (queuedIds().indexOf(id) >= 0) return Promise.reject(new Error("already queued"));
    return new Promise(function (res, rej) {
      _queue.push({ id: id, onProgress: onProgress, resolve: res, reject: rej });
      if (_active) _markQueued(id);
      _drain();
    });
  }

  function ensureChunked(id, onProgress) {
    var F = fs(), fx = fetchImpl();
    if (!isNative() || !F) return Promise.reject(new Error("on-device models need the native app"));
    if (!fx) return Promise.reject(new Error("no fetch available"));

    if (_state[id] && _state[id].downloading) return Promise.reject(new Error("already downloading"));

    var files = pack(id).files;
    var grandTotal = totalBytes(id) || 1;
    var doneBefore = 0;
    var t0 = Date.now(), startBytes = 0, cancelled = false;

    _state[id] = { downloading: true, frac: 0, bytes: 0, total: grandTotal, mbps: 0, etaS: null, note: "Starting", err: null, done: false };
    _state[id].cancel = function () { cancelled = true; };

    function report(currentFileBytes, note) {
      var got = doneBefore + currentFileBytes;
      var st = _state[id];
      if (st) {
        var secs = (Date.now() - t0) / 1000;
        var moved = got - startBytes;
        st.frac = Math.min(1, got / grandTotal);
        st.bytes = got;
        st.mbps = secs > 1 ? (moved / secs / 1e6) : 0;
        st.etaS = st.mbps > 0.01 ? Math.round((grandTotal - got) / (st.mbps * 1e6)) : null;
        if (note) st.note = note;
        emit(id);
      }
      if (onProgress) onProgress(Math.min(1, got / grandTotal), note);
    }

    // Ensure the directory exists, and keep a 2.5 GB re-downloadable model out of iCloud backup.
    function prepDir() {
      return F.mkdir({ path: SUBDIR, directory: DIR, recursive: true }).catch(function () { /* exists */ })
        .then(function () {
          var L = llama();
          if (!L || !L.excludeFromBackup) return null;
          return L.excludeFromBackup({ path: SUBDIR }).catch(function () { return null; });
        });
    }

    function oneFile(f) {
      return sizeOf(f.name).then(function (have) {
        // A right-size file whose registry sha256 has since moved (a retrain that kept the same
        // filename/size) is STALE, not done - treat it exactly like the too-long/corrupt case
        // below: delete and pull from zero. Without this a retrain would silently never reach a
        // phone that had already downloaded the previous weights.
        if (f.bytes && have === f.bytes && shaStale(id)) {
          return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {})
            .then(function () { return pull(f, 0); });
        }
        if (f.bytes && have === f.bytes) { report(have, "Already downloaded"); return; }
        // A file LONGER than expected is corrupt (a previous bad append) - start it over.
        if (f.bytes && have > f.bytes) {
          return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {})
            .then(function () { return pull(f, 0); });
        }
        if (have > 0) { startBytes = have; report(have, "Resuming at " + (have / 1e9).toFixed(2) + " GB"); }
        return pull(f, have);
      });
    }

    function pull(f, from) {
      var total = f.bytes || 0;

      // One chunk, with backoff. A dropped connection mid-download must not force the clinician to
      // tap Download again; that is the difference between "resumable" and "resumable by hand".
      function chunk(offset, end, attempt) {
        return fx(f.url, { headers: { Range: "bytes=" + offset + "-" + end } }).catch(function (e) {
          if (attempt >= CHUNK_TRIES || cancelled) throw e;
          var wait = 800 * Math.pow(2, attempt - 1);
          _state[id].note = "Connection dropped, retrying…";
          emit(id);
          return new Promise(function (res) { setTimeout(res, wait); }).then(function () { return chunk(offset, end, attempt + 1); });
        });
      }

      function step(offset) {
        if (cancelled) throw new Error("cancelled");
        if (total && offset >= total) return verify(f, offset);
        var end = total ? Math.min(offset + CHUNK_BYTES, total) - 1 : offset + CHUNK_BYTES - 1;
        return chunk(offset, end, 1).then(function (r) {
          // 206 = ranged (expected). 200 = server ignored Range; only usable from a cold start.
          if (!r || (r.status !== 206 && r.status !== 200)) throw new Error("download failed (" + (r && r.status) + ")");
          if (r.status === 200 && offset > 0) throw new Error("server ignored resume; delete the model and retry");
          if (!total) {
            var cr = r.headers && r.headers.get && r.headers.get("Content-Range");
            var m = cr && /\/(\d+)$/.exec(cr);
            if (m) total = parseInt(m[1], 10);
          }
          return r.arrayBuffer();
        }).then(function (ab) {
          // A ranged response with no body means the source has fewer bytes than the registry says
          // (truncated mirror, or a stale pack entry). Fall through to verify() so the user gets
          // "size mismatch" — which names the real problem — instead of "empty chunk at 4988000".
          if (!ab || ab.byteLength === 0) return verify(f, offset);
          if (offset === 0) checkMagic(ab);
          return F.appendFile({ path: relPath(f.name), data: abToB64(ab), directory: DIR })
            .then(function () {
              var next = offset + ab.byteLength;
              report(next, "Downloading");
              return step(next);
            });
        });
      }
      return step(from);
    }

    // GGUF files begin with the ASCII magic "GGUF". Catches an HTML error page saved as a model.
    function checkMagic(ab) {
      var b = new Uint8Array(ab, 0, Math.min(4, ab.byteLength));
      if (b.length < 4 || b[0] !== 0x47 || b[1] !== 0x47 || b[2] !== 0x55 || b[3] !== 0x46) {
        throw new Error("that is not a GGUF model file");
      }
    }

    function verify(f, written) {
      return sizeOf(f.name).then(function (n) {
        if (f.bytes && n !== f.bytes) throw new Error("size mismatch: got " + n + " want " + f.bytes);
        doneBefore += n;
        return null;
      });
    }

    return prepDir().then(function () {
      return files.reduce(function (chain, f) { return chain.then(function () { return oneFile(f); }); }, Promise.resolve());
    }).then(function () {
      lset(MARK_PREFIX + id, "1");
      var s1 = registrySha(id); if (s1) lset(SHA_PREFIX + id, s1);
      _state[id] = { downloading: false, frac: 1, bytes: grandTotal, total: grandTotal, mbps: 0, etaS: 0, note: "Ready", err: null, done: true };
      emit(id);
      if (onProgress) onProgress(1, "Ready");
      return { installed: true };
    }).catch(function (e) {
      var msg = String((e && e.message) || e);
      _state[id] = { downloading: false, frac: (_state[id] && _state[id].frac) || 0, bytes: (_state[id] && _state[id].bytes) || 0,
                     total: grandTotal, mbps: 0, etaS: null, note: msg === "cancelled" ? "Paused" : "Stopped", err: msg, done: false };
      emit(id);
      throw e;
    });
  }

  /** Stop an in-flight download. The bytes already on disk stay, so Download resumes from there. */
  function cancel(id) {
    // A QUEUED pack has no transfer to stop, only a place in line. Without this branch its Pause
    // button did nothing and the pack stayed queued for a download the clinician had given up on.
    var qi = queuedIds().indexOf(id);
    if (qi >= 0 && _active !== id) {
      var job = _queue.splice(qi, 1)[0];
      _state[id] = { downloading: false, frac: 0, bytes: 0, total: totalBytes(id), mbps: 0, etaS: null,
                     note: "Not downloaded", err: null, done: false };
      emit(id);
      try { job.reject(new Error("cancelled")); } catch (e) {}
      return;
    }
    // An explicit Pause is a decision, not a failure: remember it so the next launch does not
    // helpfully restart a download the clinician stopped on purpose.
    lset(KEY_USERPAUSE + id, "1");
    var st = _state[id];
    if (st && st.cancel) st.cancel();
  }

  // ── delete the cached pack (frees storage) ──
  function remove(id) {
    var F = fs(), L = llama();
    cancel(id);
    lrem(MARK_PREFIX + id);
    lrem(SHA_PREFIX + id);
    lrem(KEY_DLID + id);
    delete _state[id];
    emit(id);   // SMD-03: Settings must stop saying "Downloaded" the moment the file is gone
    if (isNative() && L && L.modelDelete) {
      return pack(id).files.reduce(function (chain, f) {
        return chain.then(function () { return L.modelDelete({ name: f.name }).catch(function () {}); });
      }, Promise.resolve());
    }
    if (!isNative() || !F) return Promise.resolve();
    return pack(id).files.reduce(function (chain, f) {
      return chain.then(function () { return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {}); });
    }, Promise.resolve());
  }

  /** Once per phone: delete retired model files and their install/download markers. */
  function purgeRetired() {
    if (!isNative() || lget(KEY_RETIRED) === "1") return Promise.resolve(false);
    var F = fs(), L = llama();
    return RETIRED.reduce(function (chain, r) {
      return chain.then(function () {
        lrem(MARK_PREFIX + r.id); lrem(SHA_PREFIX + r.id); lrem(KEY_DLID + r.id);
        if (L && L.modelDelete) return L.modelDelete({ name: r.name }).catch(function () {});
        if (F) return F.deleteFile({ path: relPath(r.name), directory: DIR }).catch(function () {});
      });
    }, Promise.resolve()).then(function () { lset(KEY_RETIRED, "1"); return true; }, function () { return false; });
  }

  var API = {
    PACKS: PACKS, GUIDE_INTRO: GUIDE_INTRO, DEVICE_WARNING: DEVICE_WARNING, DEVICE_SUPPORTED: DEVICE_SUPPORTED,
    EMBED_ID: EMBED_ID, isEmbed: isEmbed, embedIds: embedIds, pack: pack,
    hasVision: hasVision, visionFile: visionFile, visionIdOf: visionIdOf, isVisionId: isVisionId, baseIdOf: baseIdOf,
    hasDraft: hasDraft, draftFile: draftFile, draftIdOf: draftIdOf, isDraftId: isDraftId,
    // MLX build for iPhone (2026-09-28, flag smd_maik_mlx)
    MLX_FLAG: MLX_FLAG, mlxEnabled: mlxEnabled, mlxAvailable: mlxAvailable, setMlxEnabled: setMlxEnabled, hasMlx: hasMlx, mlxFiles: mlxFiles, mlxIdsOf: mlxIdsOf,
    mlxMainIdOf: mlxMainIdOf, isMlxId: isMlxId, mlxBytes: mlxBytes, mlxInstalledCached: mlxInstalledCached,
    mlxReady: mlxReady, ensureMlx: ensureMlx, mlxBusy: mlxBusy, removeMlx: removeMlx, mlxPaths: mlxPaths,
    activeId: activeId, queuedIds: queuedIds, SUBDIR: SUBDIR, CHUNK_BYTES: CHUNK_BYTES, CHUNK_TRIES: CHUNK_TRIES, KEY_ACTIVE: KEY_ACTIVE,
    totalBytes: totalBytes, sizeLabel: sizeLabel, purgeRetired: purgeRetired, RETIRED: RETIRED,
    installed: installed, installedCached: installedCached,
    packIds: packIds, ensure: ensure, ensureChunked: ensureChunked, remove: remove, cancel: cancel, pathFor: pathFor,
    state: state, subscribe: subscribe,
    activePack: activePack, setActivePack: setActivePack,
    resumeUiForBackgroundDownloads: resumeUiForBackgroundDownloads,
    // capability + device suitability (2026-09-11)
    CAPS: CAPS, caps: caps, device: device, refreshDevice: refreshDevice, setDevice: setDevice,
    suitability: suitability, recommend: recommend, fmtGB: fmtGB,
    GRADES: GRADES, grade: grade, GROUPS: GROUPS, groupOf: groupOf,
    _abToB64: abToB64
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") {
    window.SMD_MAIK_MODELS = API;
    // Deferred so it never competes with first paint.
    try { if (typeof setTimeout === "function") setTimeout(function () { resumeUiForBackgroundDownloads(); }, 3000); } catch (e) {}
    try { if (typeof setTimeout === "function") setTimeout(function () { purgeRetired(); }, 6000); } catch (e) {}
    // A first device snapshot for the capability matcher, after the plugin bridge is up.
    try { if (typeof setTimeout === "function") setTimeout(function () { refreshDevice().catch(function () {}); }, 1500); } catch (e) {}
  }
})();
