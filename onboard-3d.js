/* StewardMD 3D onboarding, the app's side (onboard-3d.js). window.SMD_OB3D. ES5, no library.
   The page itself is onboard-3d-world.html (built from vault/design/onboarding-3d-real by build.mjs; never edit it by hand).
   It opens in a frame of its own, so neither side's styles or scripts can touch the other, and it takes the place of the
   "Who are you?", story and toolkit steps of onboard-v2.js. It hands back { role, specialty, first, tools } (tools are
   home.js acts) and leaves. Before sign-in the "Sign in" pill of onboard-v2.js stays on top of it, as on every other screen.

   Owner, 2026-12-28: "Switch on for all", "make it progress download at start and only start after everything is downloaded
   to full". Its places and models (about 58 MB) are NOT in the app: onboard-3d-pack.json lists them in 512 KB parts, each
   named after its own bytes, and the phone fetches them from the public media host (tools/onboard-3d-media.mjs), checks every
   one and keeps it. The page opens only when all of them are there. A dropped download carries on where it stopped, a second
   visit downloads nothing, and only a phone that really shows the tour downloads it. Skip shows only when the download is still
   not finished after SKIP_MS (owner, 2026-12-28: "Then give him a skip button").

   Same day: "swarm like transition doent look better. Overall opening app first 5 secs doesn't look good". So the opening is one
   picture: this loader stands exactly where the start-up logo stands (same place, size and background, index.html
   #smdBootSplash), its bar fills with the bytes that really arrived, and when all is there the logo travels to the capsule and
   becomes the logo printed on it, while the scene opens in a circle around it. The quote screen is left out on that way in.

   Falls back to the steps it replaces, so nobody is ever stuck: switched off, no WebGL 2 or a slow software one, a phone with
   little memory (all three are asked before anything is downloaded), not ready within READY_MS of the last byte, or an error.
   Flag smd_ob3d (localStorage, or ?ob3d=): "0" off, "1" on even with little memory, "lite" the first 3D tour of 26 Dec 2026
   (onboard-3d.html, one file, no download). To bring that one back for everybody: WORLD = false below. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);
  var WORLD = true, READY_MS = 25000, SKIP_MS = 60000, ROLES = ["student", "intern", "resident", "consultant", "mo", "clinic"];
  var SRC = "/onboard-3d-world.html?v=ob3w11-uifix1", LITE = "/onboard-3d.html?v=ob3d2-capsule1", LIST = "/onboard-3d-pack.json?v=ob3w1";
  var MEDIA = "https://media.stewardmd.in/onboard-3d/", STORE = "smd-ob3d-v1", KEY = "https://stewardmd.in/__smd_ob3d/";

  /* ================= pure ================= */
  // on: the flag. env: { webgl2, memory (GB, or undefined when the phone does not say), died (the app was closed while the tour was up) }.
  function allowed(on, env) {
    if (on === "0" || !env.webgl2) return false;
    return on === "1" || !(env.died || (env.memory && env.memory < 3.5));   // under 4 GB: the line sits between what 3 GB and 4 GB phones report (owner, 2026-12-30)
  }
  // Nothing from the frame is trusted as it comes: a known role, a short text, plain act ids.
  function clean(d) {
    if (!d || ROLES.indexOf(d.role) < 0) return null;
    var act = function (a) { return typeof a === "string" && /^[a-z0-9]{2,24}$/.test(a); };
    return { role: d.role, specialty: typeof d.specialty === "string" && d.specialty.length < 60 ? d.specialty : null, first: act(d.first) ? d.first : null,
      tools: (d.tools && d.tools.length ? [].slice.call(d.tools) : []).filter(act).slice(0, 12), other: d.other === true };
  }
  var TAB = null;
  function crc32(b) {
    var i, k, n, c = 0xffffffff;
    if (!TAB) { TAB = new Uint32Array(256); for (i = 0; i < 256; i++) { n = i; for (k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; TAB[i] = n >>> 0; } }
    for (i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // which parts hold a file, and what to cut out of each: [[part number, from, to], ...]
  function cuts(list, name) {
    var f = Object.prototype.hasOwnProperty.call(list.files, name) ? list.files[name] : null, out = [], P = list.part, a, b, k; if (!f) return null;
    for (a = f[0], b = f[0] + f[1]; a < b; a = (k + 1) * P) { k = Math.floor(a / P); out.push([k, a - k * P, Math.min(P, b - k * P)]); }
    return out;
  }
  function mb(n) { return (n / 1e6).toFixed(1); }
  // The 3D files are let out to the app. A web page that is refused every one of them (online, and not a single byte) shows the first tour instead of waiting for ever.
  function refused(s, n) { return s.trouble === "lost" && !s.got ? n + 1 : 0; }
  var PURE = { refused: refused, allowed: allowed, clean: clean, crc32: crc32, cuts: cuts, mb: mb, ROLES: ROLES, WORLD: WORLD, SRC: SRC, LITE: LITE };

  /* ================= the download =================
     loader(list, env) -> { start(), stop(), file(name), got(), total }. env: { fetches: [fn...], cache, base, tell(state), wait(ms, fn), online() }.
     state: { got, total, new: bytes that have to come over the network, trouble: null | "offline" | "lost" } */
  function makeLoad(list, env) {
    var n = list.parts.length, have = new Array(n), mem = {}, flying = {}, done = 0, top = 0, stopped = false, trouble = null, need = 0, recent = [];
    function got() { var g = done, k; for (k in flying) g += flying[k]; return top = Math.max(top, Math.min(g, list.total)); }   // a part that has to be fetched again never moves the bar back
    function tell() { if (!stopped) env.tell({ got: got(), total: list.total, need: need, trouble: trouble }); }
    function right(k, b) { return !!b && b.byteLength === list.parts[k][1] && crc32(new Uint8Array(b)) === list.parts[k][2]; }
    function read(k) {   // a part that is already on the phone
      if (mem[k]) return Promise.resolve(mem[k]);
      if (!env.cache) return Promise.resolve(null);
      return env.cache.match(KEY + list.parts[k][0]).then(function (r) { return r ? r.arrayBuffer() : null; }).catch(function () { return null; });
    }
    function keep(k, b) {
      if (!env.cache) { mem[k] = b; return Promise.resolve(); }
      return env.cache.put(KEY + list.parts[k][0], new Response(b, { headers: { "Content-Type": "application/octet-stream" } })).catch(function () { mem[k] = b; });   // no room on the phone: it stays in memory for this visit
    }
    // One try. Gives up when no byte has come for 20 s. Bytes are counted as they arrive where the phone tells them, else per part.
    function once(k, f) {
      return new Promise(function (ok, no) {
        var ab = typeof AbortController !== "undefined" ? new AbortController() : null, over = false, t = null;
        function end(e, b) { if (over) return; over = true; env.clear(t); if (e) { delete flying[k]; try { if (ab) ab.abort(); } catch (x) {} no(e); } else ok(b); }
        function alive() { env.clear(t); t = env.wait(20000, function () { end(new Error("stalled")); }); }
        flying[k] = 0; alive();
        f(env.base + list.parts[k][0] + ".bin", ab ? { signal: ab.signal, credentials: "omit" } : { credentials: "omit" }).then(function (r) {
          if (!r || !r.ok) throw new Error("http " + (r && r.status)); alive();
          var rd = r.body && r.body.getReader ? r.body.getReader() : null;
          if (!rd) return r.arrayBuffer();
          var L = [], size = 0;
          return (function more() { return rd.read().then(function (x) {
            if (over || stopped) throw new Error("stopped");
            if (x.done) { var o = new Uint8Array(size), at = 0; L.forEach(function (c) { o.set(c, at); at += c.length; }); return o.buffer; }
            L.push(x.value); size += x.value.length; flying[k] = Math.min(size, list.parts[k][1]); alive(); if (trouble) trouble = null; tell(); return more(); }); })();
        }).then(function (b) { if (!right(k, b)) throw new Error("not the right bytes"); end(null, b); }).catch(function (e) { end(e); });
      });
    }
    function pull(k, go) {
      if (stopped) return Promise.reject(new Error("stopped"));
      var f = env.fetches[go % env.fetches.length];
      return once(k, f).then(function (b) { return keep(k, b); }).then(function () { have[k] = 1; delete flying[k]; done += list.parts[k][1]; trouble = null; tell(); }, function (e) {
        delete flying[k];
        if (stopped) throw e;
        if (go >= env.fetches.length - 1) { trouble = env.online() ? "lost" : "offline"; tell(); }
        return new Promise(function (r) { env.wait(go < env.fetches.length ? 50 : Math.min(8000, 700 * go), r); }).then(function () { return pull(k, go + 1); });
      });
    }
    return {
      total: list.total, got: got, stop: function () { stopped = true; },
      start: function () {   // first what the phone has (checked again, byte by byte), then the rest, four at a time
        var i = 0, todo = [];
        return (function look() {
          if (stopped) return Promise.reject(new Error("stopped"));
          if (i >= n) return Promise.resolve();
          var k = i++; return read(k).then(function (b) { if (right(k, b)) { have[k] = 1; done += list.parts[k][1]; } else { todo.push(k); need += list.parts[k][1]; } if (k % 12 === 11) tell(); return look(); });
        })().then(function () {
          tell(); var j = 0; function lane() { return j < todo.length ? pull(todo[j++], 0).then(lane) : Promise.resolve(); }
          return Promise.all([lane(), lane(), lane(), lane()]);
        }).then(function () { tell(); });
      },
      file: function (name) {   // -> ArrayBuffer, or a rejection when the tour has no such file
        var c = cuts(list, name); if (!c) return Promise.reject(new Error("no " + name));
        return Promise.all(c.map(function (x) {
          var r = recent.filter(function (q) { return q[0] === x[0]; })[0]; if (r) return r[1];
          var p = read(x[0]).then(function (b) { return b || pull(x[0], 0).then(function () { return read(x[0]); }); }); recent.unshift([x[0], p]); recent.length = Math.min(recent.length, 4); return p;
        })).then(function (B) {
          var o = new Uint8Array(list.files[name][1]), at = 0; B.forEach(function (b, q) { var u = new Uint8Array(b, c[q][1], c[q][2] - c[q][1]); o.set(u, at); at += u.length; }); return o.buffer;
        });
      },
      tidy: function () {   // parts of an older version go once the new ones are all there
        if (!env.cache || !env.cache.keys) return; var ok = {}; list.parts.forEach(function (p) { ok[KEY + p[0]] = 1; });
        env.cache.keys().then(function (K) { K.forEach(function (r) { if (!ok[r.url]) env.cache.delete(r); }); }).catch(function () {});
      }
    };
  }
  PURE.makeLoad = makeLoad;
  if (NODE) { module.exports = PURE; return; }

  /* ================= the app ================= */
  var D = G.document, box = null, frame = null, timer = 0, settle = null, gl = null, load = null, world = true;
  function flag() {
    try { var q = (G.location.search.match(/[?&]ob3d=([^&]+)/) || [])[1]; if (q != null) return q === "0" || q === "lite" ? q : "1"; return G.localStorage.getItem("smd_ob3d"); } catch (e) { return null; }
  }
  // The tour takes about 750 MB. An iPhone never tells the page its memory (navigator.deviceMemory), so the native side is asked; it answers in a few ms.
  var ram = 0, asked = 0, looks = 0, BUSY = "smd_ob3d_busy", died = false;
  try { died = G.localStorage.getItem(BUSY) === "1"; } catch (e) {}
  try {
    var C = G.Capacitor;
    if (C && C.nativePromise && C.isNativePlatform()) {
      asked = 1;
      C.nativePromise("Llama", "available", {}).then(function (a) { ram = (Number(a && a.totalMemory) || 0) / 1e9; asked = 0; }, function () { asked = 0; });
    }
  } catch (e) { asked = 0; }
  // Counted in looks (onboard-v2.js looks every 100 ms), not in clock time: a busy start-up can hold the answer back for seconds. A phone that never answers goes on after 30.
  function asking() { return !!asked && ++looks < 30; }
  // Set while the 3D page itself is open (not during the download, which needs little memory). Still there at the next start: the phone closed the app under it, so that phone keeps the steps from then on.
  function busy(on) { if (died) return; try { if (on) G.localStorage.setItem(BUSY, "1"); else G.localStorage.removeItem(BUSY); } catch (e) {} }
  D.addEventListener("visibilitychange", function () { if (frame && frame.src) busy(!D.hidden); });
  G.addEventListener("pagehide", function () { busy(false); });
  function full() { return WORLD && flag() !== "lite"; }
  function webgl2() {
    if (gl !== null) return gl;
    try { var x = D.createElement("canvas").getContext("webgl2", flag() === "1" ? {} : { failIfMajorPerformanceCaveat: true }); gl = !!x; var l = x && x.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); } catch (e) { gl = false; }
    return gl;
  }
  function can() {
    var f = flag(); if (f === "0") return false;
    if (!full()) { try { if (f !== "1" && G.matchMedia("(prefers-reduced-motion: reduce)").matches) return false; } catch (e) {} }
    return allowed(f === "lite" ? null : f, { webgl2: webgl2(), memory: ram || (G.navigator && G.navigator.deviceMemory), died: died });
  }
  function reduced() { try { return G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  // The Display setting shrinks or grows the whole page (home.js: documentElement.style.zoom). Safari does not pass that on
  // into a frame, which then comes out too large for its box, so it is cancelled on ours (as fig-viewer.js does).
  function unzoom() { var z = parseFloat(D.documentElement.style.zoom) || 1; return z === 1 ? "" : String(1 / z); }
  var watch = null;
  function fit() { if (box) box.style.zoom = unzoom(); }

  /* The loader is the start-up screen itself, carried on: every number below is the one in index.html's #smdBootSplash (dark). */
  var loader = null, slowTimer = 0, splashForm = "";
  try { var f0 = D.querySelector("#smdBootSplash .sbs-form"); if (f0) splashForm = f0.outerHTML.replace(/sbsfm(\d)/g, "ob3fm$1"); } catch (e) {}
  // The StewardMD mark, for a visit after the start-up screen is long gone.
  var MARK_PATH = "M-0.308,-2.585L-0.444,-2.622L-0.591,-2.646L-0.664,-2.650L-0.849,-2.647L-1.024,-2.619L-1.124,-2.591L-1.238,-2.553L-1.371,-2.490L-1.459,-2.438L-1.550,-2.377L-1.667,-2.284L-1.727,-2.225L-1.823,-2.114L-1.924,-1.967L-2.005,-1.814L-2.057,-1.688L-2.105,-1.517L-2.126,-1.397L-2.127,-1.121L-2.109,-0.990L-2.087,-0.899L-2.045,-0.764L-1.990,-0.638L-1.901,-0.488L-1.805,-0.369L-1.636,-0.214L-1.240,0.182L-1.225,0.188L-1.193,0.173L-1.155,0.135L-1.137,0.126L-0.981,-0.009L-0.940,-0.035L-0.925,-0.056L-0.925,-0.071L-0.975,-0.129L-1.504,-0.655L-1.532,-0.690L-1.591,-0.781L-1.648,-0.905L-1.689,-1.022L-1.710,-1.134L-1.710,-1.363L-1.688,-1.470L-1.639,-1.611L-1.606,-1.688L-1.537,-1.805L-1.463,-1.893L-1.362,-1.993L-1.271,-2.062L-1.191,-2.111L-1.124,-2.143L-1.033,-2.177L-0.942,-2.202L-0.827,-2.221L-0.632,-2.220L-0.520,-2.200L-0.397,-2.162L-0.282,-2.111L-0.170,-2.042L-0.082,-1.967L0.423,-1.457L0.444,-1.445L0.473,-1.445L0.494,-1.454L0.523,-1.484L0.737,-1.639L0.767,-1.666L0.773,-1.678L0.764,-1.704L0.275,-2.193L0.181,-2.299L0.085,-2.378L0.000,-2.438L-0.182,-2.534Z M2.327,-0.849L2.292,-0.890L2.200,-0.977L2.099,-1.058L2.024,-1.108L1.874,-1.183L1.757,-1.227L1.680,-1.247L1.445,-1.284L1.344,-1.284L1.125,-1.249L0.933,-1.191L0.851,-1.153L0.757,-1.100L0.648,-1.021L0.355,-0.770L0.048,-0.516L-0.053,-0.423L-0.187,-0.317L-0.422,-0.112L-0.915,0.292L-1.357,0.665L-1.443,0.715L-1.513,0.740L-1.570,0.755L-1.653,0.762L-1.736,0.762L-1.829,0.749L-1.924,0.711L-1.983,0.673L-2.015,0.670L-2.120,0.743L-2.245,0.849L-2.321,0.902L-2.333,0.920L-2.333,0.931L-2.306,0.961L-2.250,1.002L-2.096,1.087L-2.002,1.124L-1.849,1.158L-1.711,1.171L-1.601,1.166L-1.451,1.140L-1.301,1.093L-1.160,1.021L-1.037,0.931L-0.930,0.836L-0.607,0.568L-0.436,0.416L-0.217,0.238L0.043,0.015L0.150,-0.069L0.295,-0.197L0.517,-0.378L0.595,-0.450L0.711,-0.539L0.883,-0.690L0.994,-0.768L1.062,-0.802L1.202,-0.851L1.309,-0.873L1.478,-0.873L1.636,-0.837L1.736,-0.799L1.830,-0.749L1.968,-0.640L2.004,-0.605L2.027,-0.602L2.327,-0.834Z M1.140,-0.341L1.125,-0.341L1.099,-0.323L0.975,-0.209L0.846,-0.103L0.834,-0.088L0.834,-0.068L0.881,-0.015L1.099,0.198L1.215,0.303L1.733,0.821L1.801,0.918L1.832,0.977L1.871,1.080L1.907,1.219L1.917,1.285L1.916,1.418L1.891,1.563L1.851,1.692L1.810,1.777L1.761,1.854L1.689,1.943L1.601,2.030L1.478,2.118L1.401,2.158L1.254,2.208L1.149,2.227L0.997,2.227L0.851,2.202L0.739,2.165L0.654,2.124L0.495,2.010L-0.194,1.322L-0.200,1.301L-0.197,1.284L-0.167,1.254L-0.141,1.240L-0.095,1.193L-0.009,1.122L0.056,1.059L0.541,0.640L0.541,0.620L0.502,0.567L0.320,0.382L0.300,0.370L0.285,0.370L0.264,0.379L0.148,0.470L0.068,0.549L-0.275,0.836L-0.536,1.066L-0.617,1.144L-0.787,1.290L-0.784,1.313L-0.701,1.401L0.239,2.339L0.322,2.402L0.422,2.466L0.595,2.552L0.689,2.588L0.821,2.624L0.925,2.640L1.043,2.649L1.227,2.640L1.334,2.619L1.484,2.577L1.611,2.521L1.716,2.463L1.857,2.362L1.926,2.303L2.026,2.193L2.096,2.102L2.145,2.027L2.223,1.883L2.277,1.736L2.311,1.601L2.331,1.485L2.331,1.230L2.306,1.088L2.268,0.947L2.243,0.877L2.142,0.677L2.048,0.552L1.663,0.166L1.491,0.007L1.341,-0.150Z";
  var BACK = "radial-gradient(125% 90% at 50% 18%,#0d5049 0%,#08302b 55%,#061f1c 100%)";
  function splash() { var s = D.getElementById("smdBootSplash"); return s && !s.classList.contains("sbs-hide") ? s : null; }
  function css() {
    if (D.getElementById("smdOb3dLoaderCss")) return;
    var st = D.createElement("style"), L = "#smdOb3dLoader"; st.id = "smdOb3dLoaderCss";
    st.textContent =
      L + "{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;-webkit-font-smoothing:antialiased;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif}" +
      L + " .c{display:flex;flex-direction:column;align-items:center;gap:16px;transform:translateY(calc(-3% * var(--z,1))) scale(var(--z,1));position:relative}" +
      L + " .m{position:relative;width:107px;height:107px;flex:0 0 auto;color:#fff;will-change:transform}" +
      L + " .m svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;color:#fff;filter:drop-shadow(0 0 10px rgba(79,214,194,.45));transition:filter .3s ease}" +
      L + " .sbs-fill{fill:currentColor}" + L + " .sbs-mpath{fill:none;stroke:#fff;stroke-width:64;stroke-linecap:round;stroke-linejoin:round}" +
      L + " .w{font-size:30px;font-weight:800;letter-spacing:-.02em;color:#fff}" + L + " .w span{color:#4fd6c2}" +
      L + " .t{font-size:13.5px;font-weight:600;letter-spacing:.005em;color:#8fd8cf;margin-top:-4px}" +
      L + " .b{width:132px;height:3px;border-radius:999px;background:rgba(255,255,255,.15);overflow:hidden;margin-top:4px}" +
      L + " .b>span{display:block;width:100%;height:100%;border-radius:999px;background:#4fd6c2;box-shadow:0 0 12px #4fd6c2;transform-origin:0 50%;transform:scaleX(var(--p,0));transition:transform .35s cubic-bezier(.22,.61,.21,1)}" +
      L + " .u{position:absolute;top:100%;left:50%;width:300px;margin:14px 0 0 -150px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center}" +
      L + " .n{font-size:13px;line-height:18px;min-height:18px;color:rgba(255,255,255,.72);font-variant-numeric:tabular-nums}" +
      L + " .k{pointer-events:auto;min-width:88px;height:44px;margin:0;padding:0 20px;border:0;background:none;color:rgba(255,255,255,.86);font-family:inherit;font-weight:600;font-size:14px;line-height:44px;font-family:inherit;font-size:14px;font-weight:600}" +
      L + " .f{position:absolute;left:0;right:0;bottom:calc(34px * var(--z,1));transform:scale(var(--z,1));transform-origin:50% 100%;display:flex;flex-direction:column;align-items:center;gap:6px}" +
      L + " .f span{font-size:10.5px;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.45)}" + L + " .f img{height:53px;width:auto;object-fit:contain}" +
      L + " .bg{position:absolute;inset:0;background:" + BACK + "}" +
      "html.smd-ob3d-on #smdOb2Pre button{color:#fff!important;border-color:rgba(255,255,255,.3)!important;background:linear-gradient(180deg,rgba(36,64,62,.86),rgba(14,33,31,.84))!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 6px 20px rgba(0,0,0,.24)!important}" +
      L + " .g{transition:opacity .22s ease}" + L + ".go .g{opacity:0}" + L + ".go .m svg{filter:none}" +
      "@media (max-height:520px){" + L + " .f{display:none}}";
    D.head.appendChild(st);
  }
  function showLoader() {
    css(); loader = D.createElement("div"); loader.id = "smdOb3dLoader"; var sp = D.getElementById("smdBootSplash"); loader.style.setProperty("--z", String(sp ? (parseFloat(D.documentElement.style.zoom) || 1) * (parseFloat(sp.style.zoom) || 1) : 1));   // drawn at exactly the size of the start-up screen it takes over
    loader.setAttribute("role", "status"); loader.setAttribute("aria-live", "polite"); loader.setAttribute("aria-label", "Loading the 3D tour");
    var svg = splashForm || "<svg viewBox='-2.95 -2.95 5.9 5.9' aria-hidden='true'><path fill='currentColor' d='" + MARK_PATH + "'/></svg>";
    loader.innerHTML = "<div class='c'><div class='m'>" + svg + "</div><div class='w g'>Steward<span>MD</span></div><div class='t g'>Built by clinicians, for clinicians</div><div class='b g'><span></span></div>" +
      "<div class='u g'><div class='n' data-say></div>" + (world ? "<button type='button' class='k' data-skip style='visibility:hidden'>Skip</button>" : "") + "</div></div>" +
      "<div class='f g'><span>developed by</span><img src='/maik-logo-white.png' alt='MaiK' height='44'></div>";
    var k = loader.querySelector("[data-skip]"); if (k) { k.addEventListener("click", function () { end(null); }); slowTimer = G.setTimeout(function () { k.style.visibility = "visible"; }, SKIP_MS); }
    box.appendChild(loader);
  }
  function say(t) { var e = loader && loader.querySelector("[data-say]"); if (e && e.textContent !== t) e.textContent = t; }
  // p: 0 to 1, the bytes that are on the phone. The start-up screen's own bar, still on top for its first seconds, shows the same.
  function bar(p) {
    if (loader) loader.style.setProperty("--p", String(p));
    var s = splash(), b = s && s.querySelector(".sbs-bar>span"); if (b) { b.style.animation = "none"; b.style.width = "100%"; b.style.transformOrigin = "0 50%"; b.style.transition = "transform .35s cubic-bezier(.22,.61,.21,1)"; b.style.transform = "scaleX(" + p + ")"; }
  }
  function told(s) {
    bar(s.got / s.total);
    if (s.got >= s.total) { G.clearTimeout(slowTimer); var k = loader && loader.querySelector("[data-skip]"); if (k) k.style.visibility = "hidden"; return say("Opening"); }
    if (!s.need) return;
    say(s.trouble === "offline" ? "No internet. The download carries on by itself when you are back online."
      : s.trouble === "lost" ? "The connection was lost at " + mb(s.got) + " MB. Trying again."
      : "Downloading your 3D tour: " + mb(s.got) + " of " + mb(s.total) + " MB");
  }
  // The capsule grows out from behind the logo and carries it to its place, where it becomes the capsule's own printed logo.
  // at(): where that printed logo is right now ({x, y, h, turn}); asked again on every frame, so the two meet even while the capsule moves.
  function reveal(at) {
    // to(false, go): the capsule's own print waits until the logo has landed, so there is only ever one; go moves the capsule with it
    function to(show, go) { try { return typeof at === "function" ? at(show, go) : at || null; } catch (e) { return null; } }
    var l = loader, f = frame, b = box; loader = null; if (!l || !f) return;
    var m = l.querySelector(".m"), r = m.getBoundingClientRect(), o = b.getBoundingClientRect(), z = o.width / b.offsetWidth || 1;
    var cx = (r.left + r.width / 2 - o.left) / z, cy = (r.top + r.height / 2 - o.top) / z, first = to(false);
    function open1() { f.style.clipPath = f.style.webkitClipPath = "none"; }
    if (reduced() || !first || !m.animate) { to(true); open1(); l.classList.add("go"); l.style.transition = "opacity .2s"; l.style.opacity = "0"; G.setTimeout(function () { l.remove(); }, 260); return; }
    var ink = 0; try { var g = m.querySelector("svg"), q = 1e9, w = -1e9; [].forEach.call(g.querySelectorAll(".sbs-fill").length ? g.querySelectorAll(".sbs-fill") : g.querySelectorAll("path"), function (e) { var x = e.getBBox(); q = Math.min(q, x.y); w = Math.max(w, x.y + x.height); }); ink = (w - q) / g.viewBox.baseVal.height * 107; } catch (e) {}
    // One move, one easing: the green gives way to the sky under the logo while the capsule grows out from behind it and carries it to its place.
    var MS = 1350, Z = parseFloat(l.style.getPropertyValue("--z")) || 1, t0 = 0, last = first, bg = D.createElement("div"); bg.className = "bg"; l.insertBefore(bg, l.firstChild); l.classList.add("go"); open1();
    to(false, { x: cx, y: cy, e: 0, k: 0 });
    G.requestAnimationFrame(function step() {
      if (box !== b) return; var t = G.performance.now(); t0 = t0 || t; var u = Math.max(0, Math.min(1, (t - t0 - 180) / MS)), e = u * u * u * (u * (u * 6 - 15) + 10), k = Math.pow(e, .42), done = u >= 1;
      var a = last = to(done, done ? null : { x: cx, y: cy, e: e, k: k }) || last;
      bg.style.opacity = String(1 - Math.min(1, e / .5));
      m.style.transform = "translate(" + (a.x - cx) * e / Z + "px," + (a.y - cy) * e / Z + "px) rotate(" + (a.turn || 0) * e + "rad) scale(" + (1 + (a.h / Z / (ink || 88) - 1) * e) + ")";
      if (!done) return G.requestAnimationFrame(step);
      if (!m.done) { m.done = t; bg.remove(); try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.light) G.SMD_HAPTICS.light(); } catch (x) {} }
      var o1 = 1 - (t - m.done) / 240; m.style.opacity = String(Math.max(0, o1)); if (o1 > 0) return G.requestAnimationFrame(step);
      G.setTimeout(function () { l.remove(); }, 0);
    });
  }
  // The start-up screen lifts first (its own time, unchanged); only then does the logo move.
  function whenClear(go) { var s = splash(); if (!s) return go(); var n = 0; (function w() { if (!splash() || ++n > 400) return G.setTimeout(go, 470); G.setTimeout(w, 40); })(); }

  // A frame gets no safe areas of its own, so they are measured here.
  function insets() {
    var p = D.createElement("div"); p.style.cssText = "zoom:" + (unzoom() || 1) + ";position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)";
    D.body.appendChild(p); var c = G.getComputedStyle(p), r = { top: parseFloat(c.paddingTop) || 0, bottom: parseFloat(c.paddingBottom) || 0 }; p.remove(); return r;
  }
  function close() {
    busy(false); G.clearTimeout(timer); G.clearTimeout(slowTimer); loader = null; D.documentElement.classList.remove("smd-ob3d-on"); if (watch) { watch.disconnect(); watch = null; }
    if (load) { load.stop(); load = null; }
    if (box) {
      var b = box, f = frame; box = frame = null; try { delete G.SMD_OB3D_HOST; } catch (e) { G.SMD_OB3D_HOST = null; }
      b.style.pointerEvents = "none"; b.style.opacity = "0";
      G.setTimeout(function () { try { f.src = "about:blank"; } catch (e) {} b.remove(); }, 380);   // the blank page gives the graphics memory back at once
    }
  }
  function end(v) { var s = settle; settle = null; close(); if (s) s(v); }

  function online() { return !(G.navigator && G.navigator.onLine === false); }
  function fetches() {   // the web view's own fetch tells the bytes as they come; the native one is the way round when a host refuses it
    var a = []; try { if (typeof G.CapacitorWebFetch === "function") a.push(G.CapacitorWebFetch.bind(G)); } catch (e) {} a.push(function (u, o) { return G.fetch(u, o); }); return a;
  }
  function native() { try { return !!(G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function getAll() {
    var no = 0, shut = null, gate = new Promise(function (_, bad) { shut = bad; }); gate.catch(function () {});
    var mine = box, base = typeof G.SMD_OB3D_MEDIA === "string" ? G.SMD_OB3D_MEDIA : MEDIA;
    return Promise.all([G.fetch(LIST).then(function (r) { if (!r.ok) throw new Error("no list"); return r.json(); }), G.caches ? G.caches.open(STORE).catch(function () { return null; }) : null]).then(function (x) {
      if (box !== mine || !mine) throw new Error("closed");
      load = makeLoad(x[0], { fetches: fetches(), cache: x[1], base: base, tell: function (s) { told(s); no = refused(s, no); if (no >= 8 && !native()) { load.stop(); shut(new Error("refused")); } }, online: online, clear: function (t) { G.clearTimeout(t); }, wait: function (ms, fn) {
        var t = G.setTimeout(done, ms), on = false; function done() { if (on) return; on = true; G.clearTimeout(t); G.removeEventListener("online", back1); fn(); } function back1() { if (ms < 20000) done(); } G.addEventListener("online", back1); return t; } });
      var L = load; return Promise.race([gate, L.start()]).then(function () { if (load === L) L.tidy(); });
    });
  }

  // open({ pre }) -> Promise of the cleaned answer, or null when the steps it replaces should run instead.
  function open(o) {
    if (box) return Promise.resolve(null);
    return new Promise(function (resolve) {
      settle = resolve; world = full();
      box = D.createElement("div"); box.id = "smdOb3d"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Set up StewardMD");
      box.style.cssText = "position:fixed;inset:0;z-index:2147482100;overflow:hidden;background:#08302b " + BACK + ";transition:opacity .35s ease";
      var up = false, mine = box;
      G.SMD_OB3D_HOST = {
        pre: !!(o && o.pre), insets: insets,
        haptics: function () { return G.SMD_HAPTICS || null; },
        ready: function (at) { up = true; G.clearTimeout(timer); whenClear(function () { if (box === mine) { reveal(at); try { frame.contentWindow.focus(); } catch (e) {} } }); },
        done: function (d) { end(clean(d)); },
        fail: function () { end(null); }
      };
      if (world) G.SMD_OB3D_HOST.file = function (n) { return load ? load.file(n) : Promise.reject(new Error("closed")); };
      frame = D.createElement("iframe"); frame.title = "Set up StewardMD"; frame.style.cssText = "position:absolute;inset:0;z-index:2;display:block;width:100%;height:100%;border:0;clip-path:circle(0px at 50% 45%);-webkit-clip-path:circle(0px at 50% 45%)";
      frame.onload = function () { try { frame.contentWindow.addEventListener("error", function () { if (!up) end(null); }); } catch (e) { end(null); } };
      frame.onerror = function () { end(null); };
      function begin() { busy(true); timer = G.setTimeout(function () { if (!up) end(null); }, READY_MS); frame.src = world ? SRC : LITE; }
      if (world) D.documentElement.classList.add("smd-ob3d-on");
      box.appendChild(frame); D.body.appendChild(box); fit(); showLoader();
      if (G.MutationObserver) { watch = new G.MutationObserver(fit); watch.observe(D.documentElement, { attributes: true, attributeFilter: ["style"] }); }
      if (!world) { say("Opening"); bar(1); return begin(); }
      getAll().then(function () { if (box === mine) { say("Opening"); begin(); } }, function (e) {
        if (box !== mine) return; if (!e || e.message !== "refused") return end(null);
        world = false; load = null; delete G.SMD_OB3D_HOST.file; D.documentElement.classList.remove("smd-ob3d-on"); say("Opening"); bar(1); begin();
      });
    });
  }
  // Android back: one step back inside; false when there is nothing to go back to.
  function back() { try { return !!(frame && frame.contentWindow.SMD_OB3D_BACK && frame.contentWindow.SMD_OB3D_BACK()); } catch (e) { return false; } }

  G.SMD_OB3D = { can: can, asking: asking, open: open, close: function () { settle = null; close(); }, back: back, active: function () { return !!box; }, full: full, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
