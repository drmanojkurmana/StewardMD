/* PrepNucleus natural voice: Phonon 31M (Gradium, Apache-2.0, 31M parameters, 64.5 MB at 8 bits), one voice (the model's
 * default), run by the vendored phonon-tts WebAssembly runtime (vendor/phonon-tts, MIT or Apache-2.0) in a module worker.
 * It reads the text itself, so there is no phonemizer or lexicon. The model downloads from Hugging Face (pinned commit)
 * on the first tap of Play in a lesson (the lesson waits for it, then reads with it), is kept in the Cache API and works offline after that; no text or audio leaves
 * the phone. One <audio> element plays each rendered sentence (WebAudio is muted by the iOS silent switch), unlocked inside
 * the Play tap. After loading, a short phrase is timed once: slower than RTF_MAX (seconds of work per second of speech)
 * and the voice would stall between sentences, so usable() is false and the lesson keeps the system voice. Without this
 * file, without WebAssembly or workers, or on any failure the lesson speaks with the system voice.
 * window.SMD_PREP_VOICE = false switches it off (the UI tests do). Pure helpers load under node for tests.
 * API (window.PREP_VOICE): available(), state() none|downloading|loading|ready|error, progress() 0..1, error(), ready(),
 * usable(), rtf(), saved() (downloaded before), download(onProgress), init() -> Promise<bool ready>, unlock(), say(text, rate) -> Promise
 * (resolves when it has been spoken), render(text) -> Promise<Float32Array>, prefetch(text), stop(), idle(ms, soft) (release after ms unless used again; soft keeps playing speech), release(), remove(). */
(function (G) {
  "use strict";
  var SR = 24000, BASE = "/vendor/phonon-tts/", RTF_MAX = 1.3, RTF_KEY = "prep_voice_rtf_phonon", HAVE_KEY = "prep_voice_have_phonon";

  /* ---------- pure ---------- */
  function wavBlob(f32) {
    var n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i;
    function str(o, s) { for (var k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); }
    str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) { var s = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true); }
    return buf;
  }
  // The first few milliseconds fade in, so a clip never starts with a click.
  function fadeIn(a) { var out = new Float32Array(a), lead = Math.min(out.length, 480); for (var i = 0; i < lead; i++) out[i] *= i / lead; return out; }
  // Loudness per 20 ms frame, 0..1 (peak = 1), so the voice-mode waves can follow the sentence as it plays.
  function envOf(f32) {
    var fr = SR / 50, n = Math.ceil(f32.length / fr), out = new Float32Array(n), mx = 1e-6, i, j;
    for (i = 0; i < n; i++) { var s2 = 0, a = i * fr, b = Math.min(f32.length, a + fr); for (j = a; j < b; j++) s2 += f32[j] * f32[j]; out[i] = Math.sqrt(s2 / Math.max(1, b - a)); if (out[i] > mx) mx = out[i]; }
    for (i = 0; i < n; i++) out[i] = Math.sqrt(out[i] / mx);
    return out;
  }
  // 16-bit little-endian PCM as base64, for the live voice engine (it plays the sentence through the echo canceller).
  function pcmB64(f32) {
    var n = f32.length, b = new Uint8Array(n * 2), i, s, bin = "";
    for (i = 0; i < n; i++) { s = Math.max(-1, Math.min(1, f32[i])); s = s < 0 ? s * 32768 : s * 32767; s = s | 0; b[i * 2] = s & 255; b[i * 2 + 1] = (s >> 8) & 255; }
    for (i = 0; i < b.length; i += 32768) bin += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64");
  }
  var PURE = { wavBlob: wavBlob, fadeIn: fadeIn, envOf: envOf, pcmB64: pcmB64, SR: SR, RTF_MAX: RTF_MAX };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }
  if (G.PREP_VOICE) return;   // already loaded (smd-speak.js loads it outside PrepNucleus): one model, one state

  /* ---------- engine ---------- */
  // memo[text] = { p: Promise<Float32Array>, c: AbortController|null, done, want }: each render has its own controller, so
  // stop() cancels only the sentence being spoken and a page's pre-rendered first sentence survives the Play tap (owner
  // 2026-11-13: Play waited about 5 s). idleT: the model stays loaded a while after a lesson closes (idle()).
  var st = { s: "none", p: 0, err: "", rtf: 0 }, lib = null, tts = null, boot = null, cbs = [], memo = {}, keys = [], saying = null, pre = null, idleT = 0, audio = null, env = null, cur = null, tok = 0;
  function can() { return G.SMD_PREP_VOICE !== false && !!(G.WebAssembly && G.Worker && G.caches && G.Audio); }
  function tell() { for (var i = 0; i < cbs.length; i++) { try { cbs[i](st.p); } catch (e) {} } }
  function load() {
    return (lib ? Promise.resolve(lib) : import(BASE + "index.js").then(function (m) { lib = m; return m; })).then(function (m) {
      var files = {};
      return m.PhononTTS.load({
        lang: "en", quant: "q8", threads: 1, device: "cpu",
        workerUrl: BASE + "worker.js", wasmUrl: BASE + "wasm/phonon_tts_bg.wasm", simdWasmUrl: BASE + "wasm/phonon_tts_simd_bg.wasm",
        onProgress: function (x) {
          files[x.file] = { l: x.loaded || 0, t: x.total || 0 };
          var l = 0, t = 0, k;
          for (k in files) { l += files[k].l; t += files[k].t; }
          if (t > 0) { st.p = Math.min(0.98, l / t); tell(); }
        }
      });
    });
  }
  function synth(text) {
    if (memo[text]) return memo[text];
    var c = typeof G.AbortController === "function" ? new G.AbortController() : null, e = { c: c, done: false, want: false };
    e.p = tts.synth(text, c ? { signal: c.signal } : {}).then(fadeIn);
    e.p.then(function () { e.done = true; }, function () { e.done = true; if (memo[text] === e) delete memo[text]; });
    memo[text] = e; keys.push(text);
    if (keys.length > 10) { var old = keys.shift(); if (memo[old] && !memo[old].want) delete memo[old]; }
    return e;
  }
  function cancel(e) { if (e && !e.done) { try { if (e.c) e.c.abort(); } catch (x) {} } }
  // Render ahead. A newer prefetch drops an older one nobody is waiting for (a page that was turned past).
  function prefetch(text) {
    if (st.s !== "ready" || !text) return;
    if (pre && pre !== text && memo[pre] && !memo[pre].want && !memo[pre].done) { cancel(memo[pre]); delete memo[pre]; }
    pre = text;
    synth(text).p.catch(function () {});
  }
  // Seconds of work per second of speech, from one short phrase, kept on the phone.
  function bench() {
    var old = 0, phrase = "This is a short test of the voice.";
    try { old = parseFloat(G.localStorage.getItem(RTF_KEY)); } catch (e) {}
    if (old > 0) { st.rtf = old; return Promise.resolve(); }
    var t0 = Date.now();
    return synth(phrase).p.then(function (a) {
      st.rtf = ((Date.now() - t0) / 1000) / (a.length / SR);
      try { G.localStorage.setItem(RTF_KEY, String(st.rtf)); } catch (e) {}
      delete memo[phrase];
    });
  }
  function download(onP) {
    wake();
    if (!can()) { st.s = "error"; st.err = "unsupported"; return Promise.reject(new Error("unsupported")); }
    if (onP) cbs.push(onP);
    if (boot) return boot;
    st.s = "downloading"; st.p = 0; st.err = "";
    boot = load().then(function (t) { tts = t; st.s = "loading"; st.p = 0.99; tell(); return bench(); })
      .then(function () { st.s = "ready"; st.p = 1; keep(); tell(); cbs = []; }, function (e) { boot = null; st.s = "error"; st.err = String(e && e.message || e); cbs = []; throw e; });
    return boot;
  }
  /* Downloaded once: remember it, and ask the phone to keep this storage so it is not cleared to free space
     (otherwise iOS and Android may evict Cache API data, and the next Play would download again). */
  function keep() {
    try { G.localStorage.setItem(HAVE_KEY, "1"); } catch (e) {}
    try { var S = G.navigator && G.navigator.storage; if (S && S.persist) S.persist().catch(function () {}); } catch (e) {}
  }
  function saved() { try { return G.localStorage.getItem(HAVE_KEY) === "1"; } catch (e) { return false; } }
  // A voice downloaded before loads from the phone when a lesson opens.
  // Returns a promise that settles when the voice is ready (or will not load), so the lesson can pre-render its first sentence.
  function init() {
    wake();
    if (!can()) return Promise.resolve(false);
    if (boot) return boot.then(function () { return true; }, function () { return false; });
    if (st.s !== "none") return Promise.resolve(st.s === "ready");
    if (saved()) return download().then(function () { return true; }, function () { return false; });
    return G.caches.keys().then(function (ks) {
      if (ks.some(function (k) { return /phonon/i.test(k); }) && st.s === "none") return download().then(function () { return true; }, function () { return false; });
      return false;
    }, function () { return false; });
  }
  // Leaving a lesson: keep the model loaded for ms (default 2 min) so the next lesson starts at once, then release it.
  function wake() { if (idleT) { G.clearTimeout(idleT); idleT = 0; } }
  // soft: only arm the timer (a warm-up), never cut speech that is playing now. Any later say() or init() disarms it.
  function idle(ms, soft) { if (!soft) stop(); wake(); idleT = G.setTimeout(function () { idleT = 0; release(); }, ms || 120000); }
  function unlock() {
    if (!audio) { audio = new G.Audio(); audio.preload = "auto"; }
    try { audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAICuAAACABAAZGF0YQAAAAA="; var pr = audio.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
  }
  function stop() {
    tok++;
    try { if (audio) { audio.pause(); audio.removeAttribute("src"); } } catch (e) {}
    if (saying) { var e = memo[saying]; if (e) { e.want = false; if (!e.done) { cancel(e); delete memo[saying]; } } saying = null; }
    if (cur) { cur(); cur = null; }
  }
  function say(text, rate) {
    if (st.s !== "ready") return Promise.reject(new Error("not ready"));
    wake();
    var my = ++tok, e = synth(text);
    e.want = true; saying = text;
    return e.p.then(function (wave) {
      if (memo[text] === e) e.want = false;
      if (my !== tok) return;
      return new Promise(function (res, rej) {
        if (!audio) audio = new G.Audio();
        var url = G.URL.createObjectURL(new G.Blob([wavBlob(wave)], { type: "audio/wav" })), done = function () { cur = null; try { G.URL.revokeObjectURL(url); } catch (e) {} };
        cur = function () { done(); res(); };
        audio.onended = function () { done(); res(); };
        audio.onerror = function () { done(); rej(new Error("audio")); };
        audio.src = url; env = envOf(wave);
        audio.playbackRate = rate || 1;   // the speed the lesson asks for; pitch is kept
        var pr = audio.play(); if (pr && pr.catch) pr.catch(function (e) { done(); rej(e); });
      });
    });
  }
  // The rendered sentence itself (Float32 at SR), for a player outside this file (the live voice engine).
  function render(text) {
    if (st.s !== "ready") return Promise.reject(new Error("not ready"));
    wake();
    var e = synth(text); e.want = true;
    return e.p.then(function (w) { if (memo[text] === e) e.want = false; return w; });
  }
  // How loud the sentence playing now is, 0..1 (0 when nothing plays).
  function level() { try { if (!audio || audio.paused || !env) return 0; return env[Math.floor(audio.currentTime * 50)] || 0; } catch (e) { return 0; } }
  function release() {
    stop();
    wake();
    var t = tts; tts = null; boot = null; memo = {}; keys = []; cbs = []; pre = null; saying = null;
    if (st.s === "ready" || st.s === "loading") st = { s: "none", p: 0, err: "", rtf: st.rtf };
    try { if (t && t.dispose) t.dispose(); } catch (e) {}
  }
  function remove() {
    release(); try { G.localStorage.removeItem(RTF_KEY); G.localStorage.removeItem(HAVE_KEY); } catch (e) {}
    return lib && lib.clearCache ? lib.clearCache() : Promise.resolve();
  }
  G.PREP_VOICE = {
    available: can, state: function () { return st.s; }, progress: function () { return st.p; }, error: function () { return st.err; },
    ready: function () { return st.s === "ready"; }, usable: function () { return st.s === "ready" && !(st.rtf > RTF_MAX); }, rtf: function () { return st.rtf || 0; },
    download: download, init: init, saved: saved, unlock: unlock, say: say, render: render, prefetch: prefetch,
    stop: stop, level: level, idle: idle, release: release, remove: remove, _pure: PURE
  };
})(typeof window !== "undefined" ? window : this);
