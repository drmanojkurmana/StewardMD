import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const MVM = require("../mai-voice-mini.js");
const VOICE_SRC = readFileSync(new URL("../voice.js", import.meta.url), "utf8");

function sha256(buf) {
  return createHash("sha256").update(Buffer.from(buf)).digest("hex");
}

function makeSubtle() {
  return {
    digest: async (_alg, data) => {
      const h = createHash("sha256").update(Buffer.from(data)).digest();
      return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength);
    }
  };
}

function makeMemCaches() {
  const stores = new Map();
  return {
    stores,
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return {
        match: async (url) => map.has(url) ? { arrayBuffer: async () => map.get(url).slice(0) } : undefined,
        put: async (url, res) => { map.set(url, await res.arrayBuffer()); }
      };
    },
    delete: async (name) => stores.delete(name)
  };
}

function makeFixturePack(overrides = {}) {
  const encoder = new TextEncoder().encode("enc").buffer;
  const decoder = new TextEncoder().encode("dec").buffer;
  const joiner = new TextEncoder().encode("joi").buffer;
  const tokens = new TextEncoder().encode("\u2581hello 0\n\u2581world 1\n<blk> 4096\n").buffer;
  const blobs = {
    "encoder.int8.onnx": encoder,
    "decoder.int8.onnx": decoder,
    "joiner.int8.onnx": joiner,
    "tokens.txt": tokens
  };
  const pack = {
    id: "mai-voice-mini-test",
    baseUrl: "https://models.stewardmd.in/voice/test",
    cacheName: "smd-mvm-test",
    idbName: "smd_mvm_test",
    idbStore: "files",
    totalBytes: Object.values(blobs).reduce((a, b) => a + b.byteLength, 0),
    mb: 1,
    licence: { declared: "Apache-2.0", verified: true },
    files: {
      encoder: { name: "encoder.int8.onnx", bytes: encoder.byteLength, sha256: sha256(encoder) },
      decoder: { name: "decoder.int8.onnx", bytes: decoder.byteLength, sha256: sha256(decoder) },
      joiner: { name: "joiner.int8.onnx", bytes: joiner.byteLength, sha256: sha256(joiner) },
      tokens: { name: "tokens.txt", bytes: tokens.byteLength, sha256: sha256(tokens) }
    },
    ...overrides
  };
  return { pack, blobs };
}

function fakeStreamFetch(blobs, calls = []) {
  return async (url) => {
    calls.push(url);
    const name = url.split("/").pop();
    const buf = blobs[name];
    if (!buf) return { ok: false, status: 404 };
    let sent = false;
    return {
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => {
            if (sent) return { done: true };
            sent = true;
            return { done: false, value: new Uint8Array(buf) };
          }
        })
      },
      arrayBuffer: async () => buf.slice(0)
    };
  };
}

test("PACK is pinned to R2 host with verified licence, exact byte counts, and 64-hex SHA-256", () => {
  assert.equal(MVM.PACK.baseUrl, "https://models.stewardmd.in/voice/mai-voice-mini-v1");
  assert.equal(MVM.PACK.licence.verified, true);
  assert.equal(MVM.PACK.mb, 134);
  assert.equal(MVM.verified(MVM.PACK), true);
  assert.equal(MVM.PACK.files.encoder.bytes, 131415811);
  assert.equal(MVM.PACK.files.decoder.bytes, 5921946);
  assert.equal(MVM.PACK.files.joiner.bytes, 3386556);
  assert.equal(MVM.PACK.files.tokens.bytes, 62248);
  assert.equal(MVM.PACK.totalBytes, 140786561);
  for (const f of Object.values(MVM.PACK.files)) {
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
  }
});

test("fail-closed guard blocks unverified packs, size mismatches, and sha256 mismatches without caching", async () => {
  const { pack, blobs } = makeFixturePack();
  const caches = makeMemCaches();
  const unverified = { ...pack, licence: { verified: false } };
  assert.equal(MVM.verified(unverified), false);
  assert.equal(await MVM.isInstalled({ pack: unverified, caches, indexedDB: null }), false);
  await assert.rejects(() => MVM.download({ pack: unverified, caches, indexedDB: null, fetch: fakeStreamFetch(blobs), subtle: makeSubtle() }), /not verified/i);

  const badSha = { ...pack, files: { ...pack.files, tokens: { ...pack.files.tokens, sha256: "f".repeat(64) } } };
  await assert.rejects(() => MVM.download({ pack: badSha, caches, indexedDB: null, fetch: fakeStreamFetch(blobs), subtle: makeSubtle() }), /sha256 mismatch/i);
  assert.equal(await MVM.isInstalled({ pack, caches, indexedDB: null }), false);

  const badSize = { ...pack, files: { ...pack.files, joiner: { ...pack.files.joiner, bytes: 999 } } };
  await assert.rejects(() => MVM.download({ pack: badSize, caches: makeMemCaches(), indexedDB: null, fetch: fakeStreamFetch(blobs), subtle: makeSubtle() }), /size mismatch/i);
});

test("download caches all 4 files, serves offline without refetch, and remove clears cache", async () => {
  const { pack, blobs } = makeFixturePack();
  const caches = makeMemCaches();
  const calls = [];
  const ticks = [];
  await MVM.download({
    pack,
    caches,
    indexedDB: null,
    fetch: fakeStreamFetch(blobs, calls),
    subtle: makeSubtle(),
    onProgress: (p) => ticks.push(p)
  });
  assert.equal(calls.length, 4);
  assert.equal(ticks[ticks.length - 1], 1);
  assert.equal(await MVM.isInstalled({ pack, caches, indexedDB: null }), true);

  const calls2 = [];
  await MVM.download({ pack, caches, indexedDB: null, fetch: fakeStreamFetch(blobs, calls2), subtle: makeSubtle() });
  assert.equal(calls2.length, 0, "cached download must not hit network");

  await MVM.remove({ pack, caches, indexedDB: null });
  assert.equal(await MVM.isInstalled({ pack, caches, indexedDB: null }), false);
});

test("DSP and SentencePiece helpers preserve exact mel shape, silence floor, resampling, and Indic scripts", () => {
  const { extractNemoMel, resampleTo16k, parseTokensTxt, decodeTokens, LOG_SIL } = MVM._internal;
  const sil = new Float32Array(16000);
  const feat = extractNemoMel(sil);
  assert.equal(feat.nFrames, 101);
  assert.equal(feat.mel.length, 80 * 101);
  for (let i = 0; i < feat.mel.length; i++) {
    assert.ok(Math.abs(feat.mel[i] - LOG_SIL) < 1e-5, "silence frame must equal log(2^-24)");
  }
  const rs = resampleTo16k(new Float32Array(48000).fill(0.25), 48000);
  assert.equal(rs.length, 16000);
  assert.ok(Math.abs(rs[100] - 0.25) < 1e-5);

  const vocab = parseTokensTxt("\u2581hello 0\n\u2581नमस्ते 1\n\u2581నమస్తే 2\n\u2581வணக்கம் 3\n\u2581ನಮಸ್ಕಾರ 4\n<blk> 4096\n");
  assert.equal(decodeTokens([0, 4096, 1, 2, 3, 4], vocab), "hello नमस्ते నమస్తే வணக்கம் ನಮಸ್ಕಾರ");
});

test("transcribePCM feeds exact ONNX tensor contract, LOG_SIL tail pad, stride 112/121, and emits live partials", async () => {
  const { pack, blobs } = makeFixturePack();
  const seenEnc = [], seenDec = [], seenJoi = [];
  let jStep = 0;
  const seq = [0, 4096, 1, 4096];
  function Tensor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; }
  const fakeOrt = {
    Tensor,
    InferenceSession: {
      create: async (bytes) => {
        const tag = new TextDecoder().decode(bytes);
        if (tag === "enc") return {
          run: async (feeds) => {
            seenEnc.push(feeds);
            return {
              outputs: { data: new Float32Array(512 * 1), dims: [1, 512, 1] },
              encoded_lengths: { data: [1n] },
              cache_last_channel_next: feeds.cache_last_channel,
              cache_last_time_next: feeds.cache_last_time,
              cache_last_channel_next_len: new Tensor("int64", new BigInt64Array([1n]), [1])
            };
          }
        };
        if (tag === "dec") return {
          run: async (feeds) => {
            seenDec.push(feeds);
            return {
              outputs: new Tensor("float32", new Float32Array(640), [1, 640, 1]),
              states: feeds["states.1"],
              "74": feeds["onnx::LSTM_3"]
            };
          }
        };
        return {
          run: async (feeds) => {
            seenJoi.push(feeds);
            const logits = new Float32Array(4097).fill(-5);
            logits[seq[jStep++] ?? 4096] = 5;
            return { outputs: { data: logits, dims: [1, 1, 1, 4097] } };
          }
        };
      }
    }
  };
  const partials = [];
  const text = await MVM.transcribePCM(new Float32Array(16000), {
    pack,
    ort: fakeOrt,
    skipVerify: true,
    loadBytes: async (_p, f) => blobs[f.name],
    onPartial: (t) => partials.push(t)
  });
  assert.equal(text, "hello world");
  assert.ok(partials.includes("hello"));
  assert.ok(seenEnc.length >= 2, "1s audio + 1.5s tail pad spans multiple 112-frame chunks");
  assert.deepEqual(Object.keys(seenEnc[0]).sort(), ["audio_signal", "cache_last_channel", "cache_last_channel_len", "cache_last_time", "length"]);
  assert.equal(seenEnc[0].audio_signal.type, "float32");
  assert.deepEqual(seenEnc[0].audio_signal.dims, [1, 80, 121]);
  assert.equal(seenEnc[0].length.type, "int64");
  assert.ok(Math.abs(seenEnc[seenEnc.length - 1].audio_signal.data[120] - MVM._internal.LOG_SIL) < 1e-5);
  assert.deepEqual(Object.keys(seenDec[0]).sort(), ["onnx::LSTM_3", "states.1", "target_length", "targets"]);
  assert.equal(seenDec[0].targets.type, "int32");
  assert.deepEqual(Object.keys(seenJoi[0]).sort(), ["decoder_outputs", "encoder_outputs"]);
  assert.ok(seenJoi.length >= 4);
});

function loadVoiceEnv({ whisperPresent = false, miniInstalled = false } = {}) {
  const ls = new Map();
  const calls = { miniStream: 0, miniDl: 0, miniRm: 0, whisper: 0 };
  let installed = miniInstalled;
  const miniMock = {
    PACK: MVM.PACK,
    isInstalled: async () => installed,
    download: async (o) => { calls.miniDl++; if (o && o.onProgress) { o.onProgress(0.5); o.onProgress(1); } installed = true; return true; },
    remove: async () => { calls.miniRm++; installed = false; return true; },
    startStream: (o) => { calls.miniStream++; if (o && o.onState) o.onState("listening"); return { stop: () => {}, flush: () => {}, flushLive: () => {} }; }
  };
  const win = {
    navigator: { userAgent: "Mozilla/5.0 (iPhone)", language: "en-IN", maxTouchPoints: 5 },
    localStorage: {
      getItem: (k) => ls.has(k) ? ls.get(k) : null,
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: (k) => ls.delete(k)
    },
    document: {
      getElementById: () => null,
      createElement: () => ({ id: "", textContent: "", setAttribute() {} }),
      head: { appendChild() {} },
      documentElement: { appendChild() {} }
    },
    Capacitor: {
      Plugins: whisperPresent ? { Whisper: { startTranscribe() {} } } : {},
      getPlatform: () => whisperPresent ? "ios" : "web"
    },
    SMD_NATIVE: whisperPresent ? {
      whisperModelInstalled: async () => ({ installed: false }),
      transcribeWhisper: () => { calls.whisper++; return () => {}; }
    } : undefined,
    SMD_MAI_VOICE_MINI: miniMock,
    confirm: () => true,
    toast: () => {},
    setTimeout,
    clearTimeout
  };
  win.window = win;
  vm.runInNewContext(VOICE_SRC, { ...win, console });
  return { win, ls, calls, setInstalled: (v) => { installed = v; } };
}

test("voice.js keeps Whisper routing unchanged by default and routes to Mai-Voice Mini only when installed and enabled", async () => {
  const env = loadVoiceEnv({ whisperPresent: true, miniInstalled: false });
  await env.win.SMD_VOICE.checkMini();
  assert.notEqual(env.win.SMD_VOICE.pickModel("en"), "mai-voice-mini");
  env.win.SMD_VOICE.listen({ engine: "clinical", language: "en" });
  assert.equal(env.calls.whisper, 1);
  assert.equal(env.calls.miniStream, 0);

  // Once installed and enabled, pickModel and listen route to Mai-Voice Mini.
  env.setInstalled(true);
  await env.win.SMD_VOICE.checkMini();
  env.ls.set("smd_mai_voice_mini_use", "1");
  assert.equal(env.win.SMD_VOICE.pickModel("en"), "mai-voice-mini");
  assert.equal(env.win.SMD_VOICE.pickModel("te"), "mai-voice-mini");
  const ses = env.win.SMD_VOICE.listen({ engine: "clinical", language: "hi" });
  assert.equal(ses.engine, "Mai-Voice Mini (on-device)");
  assert.equal(env.calls.miniStream, 1);
  assert.equal(env.calls.whisper, 1);
});

test("voice.js modelSettingsHTML renders Mai-Voice Mini even without the native Whisper plugin", () => {
  const env = loadVoiceEnv({ whisperPresent: false, miniInstalled: false });
  const html = env.win.SMD_VOICE.modelSettingsHTML();
  assert.match(html, /data-smdv-ms/);
  assert.match(html, /Mai-Voice Mini/);
  assert.match(html, /data-smdv-ms-mini/);
  assert.doesNotMatch(html, /—/, "no em dash in new Voice models copy");
});

test("voice-ambient.js skips Whisper probeModel for Mai-Voice Mini and reports Mai-Voice Mini chip", async () => {
  const ambSrc = readFileSync(new URL("../voice-ambient.js", import.meta.url), "utf8");
  const listened = [];
  const models = [];
  const win = {
    localStorage: { getItem: () => null, setItem() {} },
    SMD_VOICE: {
      oneModelReady: () => false,
      probeModel: () => "small-q8_0",
      pickModel: () => "mai-voice-mini",
      modelCode: (k) => k === "mai-voice-mini" ? "Mai-Voice Mini" : k,
      listen: (o) => { listened.push(o); return { stop() {}, flush() {} }; }
    },
    setTimeout,
    clearTimeout
  };
  win.window = win;
  vm.runInNewContext(ambSrc, { ...win, console });
  const ses = win.SMD_AMBIENT.start({
    language: "auto",
    model: "mai-voice-mini",
    onModel: (c) => models.push(c)
  });
  assert.equal(listened.length, 1);
  assert.equal(listened[0].model, "mai-voice-mini");
  assert.equal(models[0], "Mai-Voice Mini");
  ses.stop();
});

test("OPD Queue/EMR, Scribe sheet, and MaiK Ask all expose Mai-Voice Mini selection without em dashes", () => {
  const opdSrc = readFileSync(new URL("../opd-emr.js", import.meta.url), "utf8");
  const homeSrc = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  assert.match(opdSrc, /data-oe-inp="voice-model"/);
  assert.match(opdSrc, /value="mai-voice-mini"/);
  assert.match(opdSrc, /model: opdLive\(\) \? opdLive\(\)\.key : opdMiniSelected\(\) \? "mai-voice-mini" : undefined/);
  assert.match(VOICE_SRC, /aria-label="' \+ LIVE\[m\[0\]\]\.name/); assert.match(VOICE_SRC, /name: "Mai-Voice Mini"/);
  assert.match(VOICE_SRC, /setMiniUse/);
  assert.match(homeSrc, /data-eng="mai-voice-mini"/);
  assert.match(homeSrc, /engine: mini \? engine :/); assert.match(homeSrc, /"mai-voice-mini": "Mai-Voice Mini"/);
});

function makeMemIdb() {
  const db = new Map();
  return {
    db,
    open: () => {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const fakeDb = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          transaction: () => {
            const tx = { oncomplete: null, onerror: null, error: null };
            tx.objectStore = () => ({
              put: (val, key) => { db.set(key, val); queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); }); },
              get: (key) => { const r = { result: null, onsuccess: null, onerror: null }; queueMicrotask(() => { r.result = db.get(key); if (r.onsuccess) r.onsuccess(); }); return r; },
              getKey: (key) => { const r = { result: null, onsuccess: null, onerror: null }; queueMicrotask(() => { r.result = db.has(key) ? key : undefined; if (r.onsuccess) r.onsuccess(); }); return r; }
            });
            return tx;
          }
        };
        req.result = fakeDb;
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    },
    deleteDatabase: () => {
      const req = { onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => { db.clear(); if (req.onsuccess) req.onsuccess(); });
      return req;
    }
  };
}

test("Cache API rejection falls back to IndexedDB and remains readable offline", async () => {
  const { pack, blobs } = makeFixturePack();
  const rejectingCaches = {
    open: async () => ({
      match: async () => undefined,
      put: async () => { throw new Error("QuotaExceededError"); }
    }),
    delete: async () => true
  };
  const idb = makeMemIdb();
  const calls = [];
  await MVM.download({
    pack,
    caches: rejectingCaches,
    indexedDB: idb,
    fetch: fakeStreamFetch(blobs, calls),
    subtle: makeSubtle()
  });
  assert.equal(calls.length, 4);
  assert.equal(idb.db.size, 4);
  assert.equal(await MVM.isInstalled({ pack, caches: rejectingCaches, indexedDB: idb }), true);

  const calls2 = [];
  await MVM.download({ pack, caches: rejectingCaches, indexedDB: idb, fetch: fakeStreamFetch(blobs, calls2), subtle: makeSubtle() });
  assert.equal(calls2.length, 0, "IDB fallback must satisfy offline checks without refetch");
});

test("pure-JS SHA-256 fallback matches Node crypto when WebCrypto subtle is absent", async () => {
  const { pack, blobs } = makeFixturePack();
  const caches = makeMemCaches();
  await MVM.download({
    pack,
    caches,
    indexedDB: null,
    fetch: fakeStreamFetch(blobs),
    subtle: null
  });
  assert.equal(await MVM.isInstalled({ pack, caches, indexedDB: null }), true);
});
