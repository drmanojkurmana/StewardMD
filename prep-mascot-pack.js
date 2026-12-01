/* PrepNucleus downloadable buddies (window.PREP_MASCOT_PACK). ES5.
   Owner 2026-11-29: a Gojo figure as the PrepNucleus buddy, "best quality possible compression, no compromise in quality
   of character", "downloadable on click selection (will stay in R2)".
   - A pack is built by tools/mascot/pack.py from the owner's sprite sheets: one WebP atlas per action (near-lossless,
     the generator's own pixels, never resized) plus manifest.json, which says per frame where his shoes are. It lives in
     the public R2 bucket stewardmd-public-media at media.stewardmd.in/mascots/<id>/<version>/ (content-addressed file
     names, immutable). tools/mascot/upload.mjs puts it there.
   - Nothing downloads until the student picks the buddy (Menu > Study buddy). The whole pack then downloads into Cache
     Storage ("smd-mascot-v1") with progress, and plays offline from then on. Remove deletes it again.
   - mount(id, host, opts) has prep-mascot.js's shape (cue("quiz", {kind, n}), state(), setHidden(), hold(), destroy()),
     so prep-buddy.js drives it like Nucleo. Frames are drawn on a canvas at the phone's pixel density, each lined up on
     the same shoe spot at the same shoe width. Only the actions in use stay decoded (LRU), so an old phone keeps memory.
   - Reduced motion: his first idle frame, still. Hidden document: no drawing.
   Pure helpers (fmtMB, cueAction, frameRect) load under node for tests. */
(function (G) {
  "use strict";

  /* ================= pure ================= */
  var PACKS = {
    gojo: { id: "gojo", name: "Gojo", sub: "Reacts to every answer. Hollow Purple, full screen, every 5 in a row.", version: 4, approxBytes: 20398854, filmBytes: 5656128 },
    tanjiro: { id: "tanjiro", name: "Tanjiro", sub: "Reacts to every answer. Water Breathing on a perfect set.", version: 2, approxBytes: 5190772 },
    zenitsu: { id: "zenitsu", name: "Zenitsu", sub: "A new full-screen celebration every 5 in a row: Thunderclap and three thunder dragons.", version: 7, approxBytes: 31286756, filmBytes: 41292037 },
    inosuke: { id: "inosuke", name: "Inosuke", sub: "Reacts to every answer. Beast Breathing on a perfect set.", version: 2, approxBytes: 31451314 },
    giyu: { id: "giyu", name: "Giyu", sub: "Reacts to every answer. Water Dragon on a perfect set.", version: 2, approxBytes: 31888066 },
    rengoku: { id: "rengoku", name: "Rengoku", sub: "Reacts to every answer. Flame Breathing on a perfect set.", version: 2, approxBytes: 38498946 },
    mitsuri: { id: "mitsuri", name: "Mitsuri", sub: "Reacts to every answer. Love Breathing on a perfect set.", version: 2, approxBytes: 27004160 },
    muzan: { id: "muzan", name: "Muzan", sub: "Reacts to every answer. Blood Whips on a perfect set.", version: 2, approxBytes: 24011676 },
    sukuna: { id: "sukuna", name: "Sukuna", sub: "Reacts to every answer. Malevolent Shrine on a perfect set.", version: 2, approxBytes: 31790836 },
    luffy: { id: "luffy", name: "Luffy", sub: "Reacts to every answer. Gum-Gum Pistol on a perfect set.", version: 2, approxBytes: 32491538 },
    pikachu: { id: "pikachu", name: "Pikachu", sub: "Reacts to every answer. Thunderbolt on a perfect set.", version: 2, approxBytes: 17500412 }
  };
  function fmtMB(b) { return (Math.round((b || 0) / 104857.6) / 10).toFixed(1) + " MB"; }
  // A quiz cue (prep-buddy.js kinds) -> the pack action that plays, or a loop change. null: nothing to play.
  function cueAction(kind, n) {
    switch (kind) {
      case "right": case "back": case "pep": return "right";
      // 5 in a row and every 5 after (10, 15, ...): the power move, as a celebration (owner 2026-11-29, 2026-12-01)
      case "streak": return n >= 5 ? "power" : "streak";
      case "redeem": return "streak";
      case "wrong": return "wrong";
      case "slump": return "slump";
      case "perfect": return "power";
      case "done": return n >= 80 ? "streak" : n >= 50 ? "right" : "wrong";
      case "timeout": return "timeup";
      case "newq": return "newq";
      case "beckon": case "calm": case "hello": return "hello";
    }
    return null;
  }
  /* Where frame i of action meta goes: source rect in the atlas and the destination rect, so his shoes land on (fx, fy)
     at shoe width shoeW (all in canvas CSS px). */
  function frameRect(meta, i, fx, fy, shoeW) {
    if (meta.order) i = meta.order[i % meta.order.length];   // a loop played forward then back (video packs)
    var g = meta.gutter || 0, col = i % meta.cols, row = Math.floor(i / meta.cols), f = meta.feet[i] || meta.feet[0];
    var s = shoeW / f[2];
    return { sx: col * (meta.w + g), sy: row * (meta.h + g), sw: meta.w, sh: meta.h, dx: fx - f[0] * s, dy: fy - f[1] * s, dw: meta.w * s, dh: meta.h * s };
  }
  // The frame (0-based) where an action's haptic lands: the manifest's beat, else the first held frame, else frame 1.
  function beatFrame(meta) { return ((meta && (meta.beat || (meta.hold && meta.hold[0]))) || 1) - 1; }
  var PURE = { fmtMB: fmtMB, cueAction: cueAction, frameRect: frameRect, beatFrame: beatFrame, pickFilm: pickFilm, PACKS: PACKS };
  if (typeof document === "undefined") { G.PREP_MASCOT_PACK = { _pure: PURE }; return; }

  /* ================= storage ================= */
  var D = document, CACHE = "smd-mascot-v1";
  function mediaBase() { var b = G.SMD_MASCOT_MEDIA; return String(b || "https://media.stewardmd.in/").replace(/\/?$/, "/"); }
  function packBase(id) { var p = PACKS[id]; return mediaBase() + "mascots/" + id + "/" + p.version + "/"; }
  // a pack's full-screen celebration (manifest "cinema"): HEVC + alpha on Apple's WebView, VP9 + alpha elsewhere; the
  // phone downloads only the one it plays
  /* filmsOf(m): the pack's full-screen celebrations (manifest "cinemas": [{ tier: 5 | 10, ms, beats, webm, mp4 }]), each as
     the one file this phone plays: HEVC + alpha on Apple's WebView, VP9 + alpha elsewhere. Only those are downloaded. */
  function appleWV() { var ua = (G.navigator && G.navigator.userAgent) || ""; return /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Android|Chrome|CriOS/.test(ua); }
  function filmsOf(m) {
    var apple = appleWV();
    // "stack": one plain H.264 for every phone, colour over alpha, recombined in WebGL (tools/mascot/cinema.py). The older
    // per-platform files (VP9 / HEVC with alpha) only where they worked: never on Apple (a white wall on the iPad).
    return ((m && m.cinemas) || []).map(function (c) {
      var f = c.stack || (apple ? null : c.webm);
      return f ? { tier: c.tier, file: f.file, bytes: f.bytes, ms: c.ms, beats: c.beats, w: c.w, h: c.h, stacked: !!c.stack, at: c.at, sound: !!c.sound } : null;
    }).filter(Boolean);
  }
  /* pickFilm(films, n): which one plays at n in a row. A film with "at" plays at exactly that count, every time (owner
     2026-12-01: the "5 CORRECT STREAK" film at the first 5, and again at 5 after a broken streak). The others take
     turns at the other fives (owner: "all four alternately"): 10 the first, 15 the second, 20 the third... */
  // wide: the screen is sideways (an iPad in landscape): of a fixed film's versions, the one shaped like the screen
  function pickFilm(films, n, wide) {
    if (!films || !films.length) return null;
    var fixed = films.filter(function (f) { return f.at && f.at === n; });
    if (fixed.length) return fixed.filter(function (f) { return (f.w > f.h) === !!wide; })[0] || fixed[0];
    var rest = films.filter(function (f) { return !f.at; }); if (!rest.length) return null;
    var took = {}; films.forEach(function (f) { if (f.at && f.at < n && f.at % 5 === 0) took[f.at] = 1; });
    var skip = Object.keys(took).length;   // fives a fixed film took (its versions count once)
    var k = Math.max(0, Math.round(n / 5) - 1 - skip);
    return rest[k % rest.length];
  }
  function lsGet(k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) G.localStorage.removeItem(k); else G.localStorage.setItem(k, v); } catch (e) {} }
  function rec(id) { try { var r = JSON.parse(lsGet("smd_mascot_" + id) || "null"); return r && PACKS[id] && r.v === PACKS[id].version ? r : null; } catch (e) { return null; } }
  function canStore() { return !!(G.caches && G.fetch && G.Promise && G.URL && G.URL.createObjectURL); }
  function ready(id) { return !!(PACKS[id] && canStore() && rec(id)); }
  function getJSON(url) { return G.fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }); }

  var jobs = {};   // id -> { p: done 0..1, err, cancel, listeners: [] }
  function emit(id) { var j = jobs[id]; if (j) j.ls.forEach(function (f) { try { f(j); } catch (e) {} }); }
  /* install(id): manifest, then every atlas (two at a time) into Cache Storage. Each atlas must be a WebP of exactly the
     size the manifest says; anything else fails the install and nothing is marked ready. */
  function install(id, onProgress) {
    if (!PACKS[id]) return G.Promise.reject(new Error("unknown pack"));
    if (jobs[id] && !jobs[id].err && !jobs[id].done) { if (onProgress) jobs[id].ls.push(onProgress); return jobs[id].pr; }
    var j = jobs[id] = { p: 0, err: null, done: false, cancelled: false, ls: onProgress ? [onProgress] : [] };
    var base = packBase(id), cache, man, got = 0, total = 1, older = {}, pre = mediaBase() + "mascots/" + id + "/";
    j.pr = G.caches.open(CACHE).then(function (c) {
      cache = c;
      // a new version of a pack keeps most files (they are content-addressed): take those from the copy already on the
      // phone instead of downloading them again
      return c.keys().then(function (ks) { ks.forEach(function (rq) { if (rq.url.indexOf(pre) === 0 && rq.url.indexOf(base) !== 0) older[rq.url.split("/").pop()] = rq; }); }, function () {});
    }).then(function () { return getJSON(base + "manifest.json"); }).then(function (m) {
      if (!m || m.id !== id || !m.actions || !m.actions.idle) throw new Error("bad manifest");
      man = m; var cins = filmsOf(m); total = m.bytes || 1;
      cins.forEach(function (c) { total += c.bytes; });
      var names = Object.keys(m.actions), k = 0;
      function one() {
        if (j.cancelled) return G.Promise.reject(new Error("cancelled"));
        if (k >= names.length) return G.Promise.resolve();
        var a = m.actions[names[k++]], url = base + a.file;
        return cache.match(url).then(function (hit) {
          if (hit) { got += a.bytes; j.p = got / total; emit(id); return one(); }
          var old = older[a.file];
          return (old ? cache.match(old).then(function (r) { return r ? r.blob() : null; }, function () { return null; }) : G.Promise.resolve(null)).then(function (ob) {
            return ob && ob.size === a.bytes ? ob : G.fetch(url).then(function (r) {
            if (!r.ok) throw new Error("http " + r.status);
            return r.blob();
          });
          }).then(function (b) {
            if (b.size !== a.bytes || !/webp/.test(b.type || "image/webp")) throw new Error("size");
            if (j.cancelled) throw new Error("cancelled");
            return cache.put(url, new G.Response(b, { headers: { "Content-Type": "image/webp" } }));
          }).then(function () { got += a.bytes; j.p = got / total; emit(id); return one(); });
        });
      }
      function film(cin) {
        if (!cin || j.cancelled) return;
        var url = base + cin.file, type = /\.mp4$/.test(cin.file) ? "video/mp4" : "video/webm";
        return cache.match(url).then(function (hit) {
          if (hit) return;
          var old = older[cin.file];
          if (old) return cache.match(old).then(function (r) { return r && r.blob(); }).then(function (b) {
            if (!b || b.size !== cin.bytes) throw new Error("size");
            return cache.put(url, new G.Response(b, { headers: { "Content-Type": type } }));
          });
          return G.fetch(url).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.blob(); }).then(function (b) {
            if (b.size !== cin.bytes) throw new Error("size");
            if (j.cancelled) throw new Error("cancelled");
            return cache.put(url, new G.Response(b, { headers: { "Content-Type": type } }));
          });
        }).then(function () { got += cin.bytes; j.p = got / total; emit(id); });
      }
      return G.Promise.all([one(), one()]).then(function () {
        return cins.reduce(function (p, c) { return p.then(function () { return film(c); }); }, G.Promise.resolve());
      });
    }).then(function () {
      // the picker's thumbnail too, so after this one download nothing of the pack is ever fetched again
      return G.fetch(base + "thumb.webp").then(function (r) { return r.ok ? cache.put(base + "thumb.webp", r) : null; }, function () {});
    }).then(function () {
      return cache.put(base + "manifest.json", new G.Response(JSON.stringify(man), { headers: { "Content-Type": "application/json" } }));
    }).then(function () {
      // ask the phone to keep the cache under storage pressure (best effort; refused or absent is fine)
      try { if (G.navigator.storage && G.navigator.storage.persist) G.navigator.storage.persist().then(null, function () {}); } catch (e) {}
      var films = filmsOf(man).map(function (f) { return { tier: f.tier, file: f.file, ms: f.ms, beats: f.beats, w: f.w, h: f.h, stacked: f.stacked, at: f.at, sound: f.sound }; });
      lsSet("smd_mascot_" + id, JSON.stringify({ v: PACKS[id].version, bytes: man.bytes, at: Date.now(), films: films }));
      // the older versions' copies are not needed any more
      cache.keys().then(function (ks) { ks.forEach(function (rq) { if (rq.url.indexOf(pre) === 0 && rq.url.indexOf(base) !== 0) cache.delete(rq); }); }, function () {});
      j.done = true; j.p = 1; emit(id); delete jobs[id];
      return man;
    }, function (e) {
      j.err = j.cancelled ? "cancelled" : (G.navigator && G.navigator.onLine === false ? "offline" : "failed"); emit(id); delete jobs[id];
      throw e;
    });
    return j.pr;
  }
  function cancel(id) { if (jobs[id]) jobs[id].cancelled = true; }
  // remove(id): the cached files and the ready mark. A selected pack falls back to Nucleo.
  function remove(id) {
    cancel(id);
    if (thumbs[id]) { try { G.URL.revokeObjectURL(thumbs[id]); } catch (e) {} delete thumbs[id]; }
    lsSet("smd_mascot_" + id, null);
    if (lsGet("smd_prep_mascot") === id) lsSet("smd_prep_mascot", lsGet("smd_prep_mascot_look") || "nucleo");
    if (!canStore()) return G.Promise.resolve();
    var pre = mediaBase() + "mascots/" + id + "/";
    return G.caches.open(CACHE).then(function (c) {
      return c.keys().then(function (ks) { return G.Promise.all(ks.filter(function (rq) { return rq.url.indexOf(pre) === 0; }).map(function (rq) { return c.delete(rq); })); });
    });
  }

  /* ================= celebration =================
     celebrate(n, reduce) -> true when the selected buddy's full-screen celebration plays (owner 2026-11-29: "power move
     when 5 are correct, remove green screen, play on the MCQ screen"; 2026-12-01: "with all 5 achievements, in every
     module"). Called by every MCQ screen on 5, 10, 15... in a row (prep.js, prep-lessons.js, prep-medigram.js) and by the
     corner buddy's power cue; false means the caller shows its own confetti. Only the selected buddy, only when the
     buddy is on, never with reduced motion, and only from the phone's copy: nothing is fetched mid-set. While one plays
     another call is a no-op that returns true, so one streak never plays twice. A tap skips it. */
  var CEL = null;
  function reducedMotion() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  // another full-screen celebration on screen (the boss win, a milestone card): never two at once (owner 2026-12-01)
  function otherCele() {
    try { if (G.SMD_BOSS_CELE && G.SMD_BOSS_CELE._active && G.SMD_BOSS_CELE._active()) return true; } catch (e) {}
    try { var st = G.SMD_CELEBRATE && G.SMD_CELEBRATE._state && G.SMD_CELEBRATE._state(); if (st && st.showing) return true; } catch (e) {}
    return false;
  }
  function celebrate(n, reduce) {
    if (CEL || otherCele()) return true;   // true: the caller adds nothing either
    if (reduce || reducedMotion() || lsGet("smd_prep_buddy") === "0" || !canStore()) return false;
    var id = current(), r = PACKS[id] && rec(id);
    var fm = r && r.films && pickFilm(r.films, n || 5, (G.innerWidth || 0) > (G.innerHeight || 0));
    // an older install's alpha video never plays on Apple (it drew a white wall on the iPad, owner 2026-12-01)
    if (!fm || (!fm.stacked && appleWV()) || (fm.stacked && !glOK())) return false;
    var url = packBase(id) + fm.file, me = CEL = { t: [] };
    // he arrives: buzz now, in the same moment as the answer (owner 2026-12-01: "haptics should vibrate when he arrives")
    buzz();
    function fail() { if (CEL === me) CEL = null; try { if (G.SMD_CELEBRATE && G.SMD_CELEBRATE.confetti) G.SMD_CELEBRATE.confetti({ count: 140, haptic: true }); } catch (e) {} }
    G.caches.open(CACHE).then(function (k) { return k.match(url); }).then(function (res) { return res ? res.blob() : null; }).then(function (b) {
      if (CEL !== me) return;
      if (!b) return fail();
      css();
      var u = G.URL.createObjectURL(b), w = D.createElement("div"), v = D.createElement("video"), ended = false, beats = [];
      w.className = "pmp-cine"; w.setAttribute("aria-hidden", "true");
      // a film with its own sound plays it (the WebViews allow it: Capacitor sets no user-gesture rule for media)
      v.muted = !fm.sound; if (!fm.sound) v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.playsInline = true;
      v.preload = "auto"; v.src = u; v.defaultPlaybackRate = v.playbackRate = 1.5; w.appendChild(v);   // owner 2026-12-01: every video at 1.5x
      var gl = null, draw = null;
      if (fm.stacked) { v.className = "pmp-src"; var cv = D.createElement("canvas"); w.appendChild(cv); gl = stackGL(cv, fm); if (!gl) { G.URL.revokeObjectURL(u); return fail(); } draw = gl.draw; }
      D.body.appendChild(w); D.documentElement.classList.add("pmp-cine-on");
      function end(bad) {
        if (ended) return; ended = true;
        me.t.forEach(G.clearTimeout); try { v.pause(); } catch (e) {}
        if (gl) gl.free(); if (w.parentNode) w.parentNode.removeChild(w); G.URL.revokeObjectURL(u);
        D.documentElement.classList.remove("pmp-cine-on"); if (CEL === me) CEL = null;
        if (bad) fail();
      }
      me.end = end;
      v.addEventListener("ended", function () { end(false); });
      v.addEventListener("error", function () { end(true); });
      w.addEventListener("click", function () { end(false); });
      // the strikes buzz on the video's own clock (its play position), so they land on the frame even when the phone
      // starts it late; a timer ends it if the video never reports its end
      beats = (fm.beats || []).slice(); me.t.push(G.setTimeout(function () { end(false); }, (fm.ms || 10000) + 4000));
      function poll() {
        if (ended) return;
        var t = (v.currentTime || 0) * 1000;
        while (beats.length && t >= beats[0]) { beats.shift(); if (fm.sound) thud(); else buzz(); }
        if (draw && v.readyState >= 2) { try { draw(v); } catch (e) { return end(true); } }
        G.requestAnimationFrame ? G.requestAnimationFrame(poll) : G.setTimeout(poll, 33);
      }
      poll();
      // refused with sound (a phone's own rule): the same film, silent; refused again: the confetti
      var p = v.play(); if (p && p.then) p.then(null, function () { if (ended) return; v.muted = true; var q = v.play(); if (q && q.then) q.then(null, function () { end(true); }); });
    }, fail);
    return true;
  }
  /* stackGL(canvas, film): WebGL that draws a stacked film (premultiplied colour in the top half, alpha as grey in the
     bottom half) as a transparent picture, sized to fit the screen. null when WebGL is not there (the caller falls back
     to the confetti). */
  var glTried = null;
  function glOK() { if (glTried === null) { try { var c = D.createElement("canvas"); glTried = !!(c.getContext("webgl") || c.getContext("experimental-webgl")); } catch (e) { glTried = false; } } return glTried; }
  function stackGL(cv, fm) {
    var o = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
    var gl = cv.getContext("webgl", o) || cv.getContext("experimental-webgl", o); if (!gl) return null;
    function sh(type, src) { var x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}"));
    // colour from the top half, alpha from the bottom half; min() keeps the premultiplied colour within its alpha
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, "precision mediump float;uniform sampler2D t;varying vec2 v;void main(){vec3 c=texture2D(t,vec2(v.x,v.y*.5)).rgb;float a=texture2D(t,vec2(v.x,.5+v.y*.5)).r;gl_FragColor=vec4(min(c,vec3(a)),a);}"));
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    // fit the film (w x h, one half) inside the screen; never more pixels than the film has
    var fw = fm.w || 720, fh = fm.h || 1280, vw = G.innerWidth || 390, vh = G.innerHeight || 844, s = Math.min(vw / fw, vh / fh);
    var dpr = Math.min(G.devicePixelRatio || 1, 3), cw = Math.round(fw * s), chh = Math.round(fh * s);
    cv.style.width = cw + "px"; cv.style.height = chh + "px";
    cv.width = Math.min(fw, Math.round(cw * dpr)); cv.height = Math.min(fh, Math.round(chh * dpr));
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return {
      draw: function (video) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      free: function () { try { gl.deleteTexture(tx); gl.deleteBuffer(b); gl.deleteProgram(pr); var ext = gl.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext(); } catch (e) {} }
    };
  }
  // the hits of a film with sound (owner: "haptics high vibration according to the video"): three heavy pulses
  function thud() { if (D.hidden) return; var H = G.SMD_HAPTICS; if (!H || !H.heavy) return buzz(); try { H.heavy(); } catch (e) {} G.setTimeout(function () { try { H.heavy(); } catch (e) {} }, 70); G.setTimeout(function () { try { H.heavy(); } catch (e) {} }, 140); }
  function buzz() { if (D.hidden) return; try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.celebrate) G.SMD_HAPTICS.celebrate(); } catch (e) {} }

  /* ================= player ================= */
  var seq = 0, DECODE_PX = 24e6;   // ~96 MB of decoded atlases at most, besides idle
  /* mount(id, host, opts): the buddy. opts: reduceMotion, hideKey, sleepMs, onTap, height (figure height, px).
     Returns null when the pack is not ready (prep-buddy.js then mounts Nucleo). */
  function mount(id, host, opts) {
    if (!ready(id)) return null;
    opts = opts || {};
    css();
    var reduce = !!opts.reduceMotion, hideKey = opts.hideKey || "smd_prep_buddy_off", sleepMs = opts.sleepMs || 60000;
    var el = D.createElement("div"); el.className = "pmp"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<canvas class="pmp-cv"></canvas><div class="pmp-hit"></div><button type="button" class="pmp-tab" aria-label="Show the PrepNucleus buddy" tabindex="-1">&#8249;</button>';
    host.appendChild(el);
    var cv = el.querySelector("canvas"), cx = cv.getContext("2d"), hit = el.querySelector(".pmp-hit"), tab = el.querySelector(".pmp-tab");
    var base = packBase(id), man = null, imgs = {}, lru = [], dead = false, hidden = false, timer = 0;
    var tens = 0, asleep = false, lastInput = Date.now(), play = null, loopI = 0, me = ++seq;
    var W = 0, H = 0, FX = 0, FY = 0, SHOE = 0;

    function size() {
      var hw = host.clientWidth || 84, hh = host.clientHeight || 112, dpr = Math.min(3, G.devicePixelRatio || 1);
      // the canvas reaches past his box so effects (rings, orbs, sparkles) are not clipped; his shoes sit at the box bottom
      W = Math.round(hw * 3); H = Math.round(hh * 1.9);
      cv.style.width = W + "px"; cv.style.height = H + "px"; cv.style.left = Math.round((hw - W) / 2) + "px"; cv.style.top = Math.round(hh - H * 0.82) + "px";
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      try { cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high"; } catch (e) {}
      FX = W / 2; FY = H * 0.82 - 2;
      if (man) { var a = man.actions.idle, f = a.feet[0]; SHOE = f[2] * ((opts.height || hh) / f[1]); }
    }
    // image(name): the decoded atlas, from Cache Storage (a blob URL); at most 5 kept besides idle
    function image(name) {
      if (imgs[name]) { lru = lru.filter(function (n) { return n !== name; }); if (name !== "idle") lru.push(name); return imgs[name]; }
      var url = base + man.actions[name].file;
      imgs[name] = G.caches.open(CACHE).then(function (c) { return c.match(url); }).then(function (r) {
        if (!r) throw new Error("missing " + name);
        return r.blob();
      }).then(function (b) {
        return new G.Promise(function (ok, no) {
          var im = new G.Image(), u = G.URL.createObjectURL(b);
          im.onload = function () { im._u = u; ok(im); };
          im.onerror = function () { G.URL.revokeObjectURL(u); no(new Error("decode " + name)); };
          im.src = u;
        });
      });
      imgs[name].then(null, function () { delete imgs[name]; lsSet("smd_mascot_" + id, null); });   // evicted: the picker offers the download again
      // keep the decoded atlases (besides idle) under DECODE_PX pixels: a 512 px character's action is ~8 MP (32 MB)
      if (name !== "idle") { lru.push(name); trim(name); }
      return imgs[name];
    }
    function px(n) { var a = man && man.actions[n]; return a ? a.cols * (a.w + (a.gutter || 0)) * Math.ceil(a.frames / a.cols) * (a.h + (a.gutter || 0)) : 0; }
    function trim(keep) {
      var total = 0; lru.forEach(function (n) { total += px(n); });
      while (lru.length > 1 && total > DECODE_PX) { var old = lru[0] === keep ? lru.splice(1, 1)[0] : lru.shift(); total -= px(old); drop(old); }
    }
    function drop(name) { var p = imgs[name]; delete imgs[name]; if (p) p.then(function (im) { try { G.URL.revokeObjectURL(im._u); } catch (e) {} }, function () {}); }
    /* Motion (owner 2026-11-29: "transitioning is so fake, looks sluggish"): the generator's frames are far apart, so each
       frame dissolves into the next on screen (fadeMs, at the display's rate) instead of cutting, a new action eases in
       over a longer fade, and each beat gives a small squash-and-stretch pop from his feet. */
    var cur = null, prev = null, raf = 0, popT0 = -1e9, POP_MS = 420;
    function now() { return G.performance && G.performance.now ? G.performance.now() : Date.now(); }
    function draw(name, i, fadeMs) {
      return image(name).then(function (im) {
        if (dead) return;
        var t = now();
        // mid-fade: the outgoing picture is whichever of the two shows more
        var out = cur && cur.fade && prev && (t - cur.t0) / cur.fade < 0.5 ? prev : cur;
        prev = out; cur = { im: im, name: name, i: i, t0: t, fade: reduce || !prev ? 0 : fadeMs || 0 };
        kick();
      });
    }
    function kick() { if (!raf && !dead) raf = (G.requestAnimationFrame || function (f) { return G.setTimeout(function () { f(now()); }, 16); })(render); }
    function blit(f, alpha) {
      if (!f || alpha <= 0) return;
      var r = frameRect(man.actions[f.name], f.i, FX, FY, SHOE);
      cx.globalAlpha = alpha; cx.drawImage(f.im, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    }
    function render() {
      raf = 0; if (dead || !cur || !man) return;
      var t = now(), k = cur.fade ? Math.min(1, (t - cur.t0) / cur.fade) : 1, pt = t - popT0, more = k < 1;
      k = k * k * (3 - 2 * k);   // smoothstep
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height);
      var dpr = cv.width / (W || 1), sx = 1, sy = 1;
      if (pt < POP_MS && !reduce) { var e = Math.exp(-pt / 110) * Math.cos(pt / 52); sy = 1 + 0.07 * e; sx = 1 - 0.045 * e; more = true; }
      // scaled about his shoes, so he squashes onto the ground rather than floating
      cx.setTransform(dpr * sx, 0, 0, dpr * sy, dpr * FX * (1 - sx), dpr * FY * (1 - sy));
      // "lighter" adds premultiplied pixels: prev*(1-k) + cur*k is a true blend, no see-through dip mid-fade
      if (k < 1 && prev) { cx.globalCompositeOperation = "lighter"; blit(prev, 1 - k); blit(cur, k); cx.globalCompositeOperation = "source-over"; }
      else blit(cur, 1);
      cx.globalAlpha = 1; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (more && !D.hidden && !hidden) kick();
    }
    function beat(name) { if (!reduce) { popT0 = now(); kick(); } if (opts.onBeat) try { opts.onBeat(name); } catch (e) {} }
    // the loop that is playing when no one-shot is: idle, tense, panic or asleep
    function loopName() { return tens === 1 ? "tense" : tens === 2 ? "panic" : asleep ? "sleep" : "idle"; }
    function tick() {
      timer = 0; if (dead) return;
      if (reduce) { draw(play ? play.name : loopName(), 0, 0); return; }
      if (D.hidden || hidden) { timer = G.setTimeout(tick, 400); return; }
      var a, i, ms;
      if (play) {
        a = man.actions[play.name]; i = play.i++;
        if (i >= (play.end != null ? play.end : a.frames)) { var done = play.done; play = null; loopI = 0; if (done) done(); return tick(); }
        // one-shots a little quicker than the sheet's timing; the peak is held only slightly (it was 1.8x: sluggish)
        ms = a.rt ? a.ms : a.ms * 0.8 * (a.hold && i + 1 >= a.hold[0] && i + 1 <= a.hold[1] ? 1.25 : 1);
        draw(play.name, i, i === 0 ? 150 : ms * 0.6);
        if (i === (play.beat != null ? play.beat : beatFrame(a))) beat(play.wake ? "wake" : play.name);
      } else {
        if (!tens && !asleep && man.actions.sleep && Date.now() - lastInput > sleepMs) { sleep(); return tick(); }
        var n = loopName(); a = man.actions[n];
        if (n === "sleep") { var f0 = (a.loopFrom || 1) - 1, f1 = (a.loopTo || a.frames) - 1; i = f0 + (loopI++ % (f1 - f0 + 1)); }
        else i = loopI++ % (a.order ? a.order.length : a.frames);
        ms = a.ms;
        draw(n, i, i === 0 && !cur || (cur && cur.name !== n) ? 170 : ms * 0.7);
      }
      timer = G.setTimeout(tick, ms);
    }
    function restart() { if (timer) G.clearTimeout(timer); timer = 0; tick(); }
    function start(name, done) {
      if (!man || !man.actions[name]) return;
      // starts once its atlas is decoded: the frames are never skipped while it loads
      var p = { name: name, i: 0, done: done }; play = p;
      image(name).then(function () { if (play === p && !dead) restart(); }, function () { if (play === p) { play = null; restart(); } });
    }
    // dozing off: the sheet's first frames once (up to loopFrom), then the asleep loop (loopFrom..loopTo) until woken
    function sleep() { asleep = true; loopI = 0; play = { name: "sleep", i: 0, end: (man.actions.sleep.loopFrom || 1) - 1, beat: -1 }; }
    function wake() {
      lastInput = Date.now();
      if (!asleep) return false;
      asleep = false;
      var a = man.actions.sleep, from = a.loopTo || a.frames;
      play = { name: "sleep", i: from, beat: from, wake: true }; restart();   // the sheet's wake-up frames, then idle
      return true;
    }
    // The full-screen celebration is celebrate() below (one overlay for the whole app); he steps out of his corner by
    // CSS while it plays. Without one (or with reduced motion) his power atlas plays instead.
    function cinema() { return celebrate(0, reduce); }
    function onQuiz(kind, n) {
      if (!man) return;
      if (CEL) return;   // the celebration is never cut short
      if (wake() && kind !== "tense") return;
      if (kind === "tense") { n = n | 0; if (n === tens) return; tens = n; if (n) { play = null; loopI = 0; restart(); beat(n === 2 ? "panic" : "tense"); } return; }
      if (kind === "timeout") tens = 0;
      var name = cueAction(kind, n);
      if (!name || (tens && name !== "timeup")) return;
      if (play && play.name === "power") return;   // the signature move is never cut short
      if (name === "power" && cinema()) return;
      start(name);
    }

    // input: tap = hello + opts.onTap; swipe left hides him (kept in hideKey); the tab brings him back
    var pd = null;
    function onDown(e) { e.stopPropagation(); pd = { x: e.clientX, y: e.clientY, moved: false }; }
    function onMove(e) { if (!pd) return; var dx = e.clientX - pd.x; if (Math.abs(dx) > 8 || Math.abs(e.clientY - pd.y) > 8) pd.moved = true; if (pd.moved && dx < 0) cv.style.transform = "translateX(" + Math.round(dx) + "px)"; }
    function onUp(e) {
      if (!pd) return; var was = pd, dx = e.clientX - was.x; pd = null; cv.style.transform = "";
      if (dx < -56) { setHidden(true, true); return; }
      if (!was.moved) { beat("tap"); if (!wake() && !tens) start("hello"); if (opts.onTap) { try { opts.onTap(); } catch (x) {} } }
    }
    function onCancel() { pd = null; cv.style.transform = ""; }
    function onDocDown() { if (!dead) wake(); }
    hit.addEventListener("pointerdown", onDown); hit.addEventListener("pointermove", onMove);
    hit.addEventListener("pointerup", onUp); hit.addEventListener("pointercancel", onCancel);
    D.addEventListener("pointerdown", onDocDown, true);
    tab.addEventListener("click", function () { setHidden(false, true); });
    function setHidden(h, persist) {
      hidden = !!h; el.classList.toggle("hid", hidden);
      if (persist) lsSet(hideKey, hidden ? "1" : "0");
      if (!hidden && persist) start("hello");
    }
    setHidden(lsGet(hideKey) === "1", false);
    function onResize() { if (man) { size(); if (reduce) tick(); } }
    G.addEventListener("resize", onResize);

    G.caches.open(CACHE).then(function (c) { return c.match(base + "manifest.json"); }).then(function (r) {
      if (!r) throw new Error("no manifest"); return r.json();
    }).then(function (m) {
      if (dead) return;
      man = m; size();
      return image("idle").then(function () {
        if (dead) return; tick();
        // the reactions a set needs first, decoded ahead so the first answer is not late
        G.setTimeout(function () { if (!dead) ["right", "wrong"].forEach(function (n) { if (man.actions[n]) image(n); }); }, 600);
      });
    }).then(null, function () { if (!dead) { lsSet("smd_mascot_" + id, null); el.classList.add("hid"); } });

    return {
      el: el,
      cue: function (kind, data) { try { if (kind === "quiz") onQuiz(data && data.kind, data && data.n); } catch (e) {} },
      state: function () {
        return { style: id, face: CEL ? "power" : play ? play.name : loopName(), cinema: !!CEL, gesture: play ? play.name : "rest", mood: 0, hidden: hidden, reduce: reduce, tension: tens, sleepy: asleep ? 2 : 0, ready: !!man };
      },
      setHidden: function (h) { setHidden(h, true); },
      beats: true,   // calls opts.onBeat on each action's beat frame (prep-buddy.js haptics)
      hold: function () {},
      leftAlone: function (ms) { lastInput = Date.now() - ms; },
      destroy: function () {
        dead = true; if (timer) G.clearTimeout(timer); if (raf && G.cancelAnimationFrame) G.cancelAnimationFrame(raf);
        D.removeEventListener("pointerdown", onDocDown, true); G.removeEventListener("resize", onResize);
        Object.keys(imgs).forEach(drop);
        if (el.parentNode) el.parentNode.removeChild(el);
      }
    };
  }

  /* ================= picker (Menu > Study buddy) ================= */
  var CSS = ".pmp{position:absolute;inset:0;pointer-events:none}" +
    ".pmp-cine-on .pmp .pmp-cv{opacity:0;transition:opacity 160ms ease}" +
    ".pmp-cine{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;pointer-events:auto;background:transparent}" +
    ".pmp-cine video{width:100vw;height:100vh;object-fit:contain;background:transparent;pointer-events:none}" +
    ".pmp-cine video.pmp-src{position:absolute;left:0;top:0;width:2px;height:2px;opacity:.01}" +
    ".pmp-cine canvas{display:block;pointer-events:none;background:transparent}" +
    ".pmp-cv{position:absolute;pointer-events:none}" +
    ".pmp-hit{position:absolute;inset:-4px;pointer-events:auto;cursor:pointer;touch-action:pan-y;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}" +
    ".pmp-tab{display:none;position:absolute;right:0;bottom:8px;width:22px;height:40px;border:1px solid var(--pn-edge,#d5dde6);border-right:0;border-radius:10px 0 0 10px;background:var(--pn-card,#fff);color:var(--pn-mut,#556079);font:700 15px/1 system-ui,sans-serif;pointer-events:auto;padding:0}" +
    ".pmp.hid .pmp-cv,.pmp.hid .pmp-hit{display:none}.pmp.hid .pmp-tab{display:block}" +
    // 13 looks are taller than a phone: cap the sheet and scroll only the list, so a drag scrolls instead of closing it.
    ".pmp-wrap .pn-sheet{max-height:calc(100% - 24px - env(safe-area-inset-top,0px));min-height:0;overflow:hidden}" +
    ".pmp-wrap .pn-sheet-b{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}" +
    ".pmp-wrap .pn-sheet-h{display:flex;align-items:center;justify-content:space-between;gap:12px}" +
    ".pmp-list{display:grid;gap:8px;margin:0;padding:0}" +
    ".pmp-opt{display:grid;grid-template-columns:56px 1fr auto;align-items:center;gap:12px;width:100%;min-height:72px;padding:10px 14px 10px 10px;border:1px solid var(--pn-edge,#e3e1da);border-radius:var(--pn-r-md,12px);background:var(--pn-card,#fff);color:inherit;font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:border-color var(--pn-d-quick,180ms) ease,transform var(--pn-d-press,120ms) var(--pn-ease,ease)}" +
    ".pmp-opt:active{transform:scale(.985)}" +
    ".pmp-opt[aria-checked=true]{border-color:var(--pn-pri,#0f3460);box-shadow:inset 0 0 0 1px var(--pn-pri,#0f3460)}" +
    ".pmp-opt:focus-visible{outline:2px solid var(--pn-pri,#0f3460);outline-offset:2px}" +
    ".pmp-th{width:56px;height:56px;border-radius:10px;background:var(--pn-s1,#ebe9e3);display:grid;place-items:center;overflow:hidden}" +
    ".pmp-th{position:relative}.pmp-th img{width:100%;height:100%;object-fit:contain}" +
    ".pmp-th .pmp-nuc{right:auto;bottom:auto;left:50%;top:50%;transform:translate(-50%,-50%) scale(.66)!important}" +
    ".pmp-tx{min-width:0}.pmp-tx b{display:block;font-weight:650;font-size:16px}" +
    ".pmp-tx small{display:block;color:var(--pn-mut,#556079);font-size:13px;line-height:1.35;margin-top:2px}" +
    ".pmp-st{font-size:13px;font-weight:600;color:var(--pn-mut,#556079);white-space:nowrap;font-variant-numeric:tabular-nums}" +
    ".pmp-st.on{color:var(--pn-pri,#0f3460)}" +
    ".pmp-bar{grid-column:2 / 4;height:4px;border-radius:2px;background:var(--pn-s1,#ebe9e3);overflow:hidden;margin-top:2px}" +
    ".pmp-bar i{display:block;height:100%;width:0;background:var(--pn-pri,#0f3460);transition:width .25s linear}" +
    ".pmp-err{grid-column:2 / 4;color:var(--pn-bad,#b42318);font-size:13px;margin:0}" +
    ".pmp-sub{display:flex;gap:4px;justify-content:flex-end;margin:2px 0 0}" +
    ".pmp-sub button{min-height:40px;padding:0 12px;border:0;border-radius:var(--pn-r-md,12px);background:none;color:var(--pn-mut,#556079);font-family:inherit;font-weight:550;font-size:14px;line-height:1;cursor:pointer}" +
    ".pmp-sub button:active{background:var(--pn-s1,#ebe9e3)}" +
    ".pmp-note{color:var(--pn-mut,#556079);font-size:13px;margin:12px 2px 0}" +
    ".pmp-pv{display:grid;gap:6px;text-align:center}" +
    ".pmp-back{justify-self:start;min-height:44px;padding:0 10px;border:0;border-radius:var(--pn-r-md,12px);background:none;color:var(--pn-pri,#0f3460);font:inherit;font-weight:600;font-size:15px}" +
    ".pmp-back:active{background:var(--pn-s1,#ebe9e3)}" +
    ".pmp-stage{display:grid;place-items:center;height:min(46vh,340px);border-radius:var(--pn-r-lg,16px);background:var(--pn-s1,#ebe9e3);overflow:hidden}" +
    ".pmp-stage img{height:100%;width:auto;max-width:100%;object-fit:contain}" +
    ".pmp-pv h3{margin:8px 0 0;font-size:20px;font-weight:700}" +
    ".pmp-pvsub{margin:0;color:var(--pn-mut,#556079);font-size:14px}" +
    ".pmp-pvsize{margin:2px 0 6px;color:var(--pn-mut,#556079);font-size:13px}" +
    ".pmp-pv .pmp-bar{position:relative;display:block;height:4px;margin:4px 0}" +
    ".pmp-pvact{display:grid;margin-top:4px}.pmp-pvact .pn-btn{min-height:48px;width:100%}" +
    "@media (prefers-reduced-motion: reduce){.pmp-opt,.pmp-bar i{transition:none}}";
  function css() { if (D.getElementById("pmp-css")) return; var s = D.createElement("style"); s.id = "pmp-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function current() { var v = lsGet("smd_prep_mascot"); return PACKS[v] && ready(v) ? v : v === "maik" ? "maik" : "nucleo"; }
  // smd_prep_mascot also holds Nucleo's look (prep-mascot.js LOOKS): picking a character keeps the look aside, so
  // picking Nucleo again brings that look back.
  function pickChar(id) {
    var v = lsGet("smd_prep_mascot") || "";
    if (id === "nucleo") { if (PACKS[v] || !v) lsSet("smd_prep_mascot", lsGet("smd_prep_mascot_look") || "nucleo"); return; }
    if (!PACKS[v] && v !== "maik" && v) lsSet("smd_prep_mascot_look", v);
    lsSet("smd_prep_mascot", id);
  }
  function label() { var c = current(); return isOff() ? "Off" : c === "maik" ? "MaiK" : PACKS[c] ? PACKS[c].name : "Nucleo"; }
  // Off is prep-buddy.js's own switch (smd_prep_buddy "0", the Settings On/Off chips), so both places agree
  function isOff() { return lsGet("smd_prep_buddy") === "0"; }
  function setOn(v) { if (G.PREP_BUDDY && G.PREP_BUDDY.settingsAct) G.PREP_BUDDY.settingsAct("p-buddy", v ? "1" : "0"); else lsSet("smd_prep_buddy", v ? null : "0"); }

  var thumbs = {};   // id -> blob URL of the cached thumbnail
  var pick = null;   // the open picker { wrap, ico, onClose, err: {id: text} }
  function closePicker() {
    if (!pick) return false;
    var p = pick; pick = null;
    try { if (p.wrap.parentNode) p.wrap.parentNode.removeChild(p.wrap); } catch (e) {}
    try { if (p.ret && p.ret.focus) p.ret.focus(); } catch (e) {}
    if (p.onClose) try { p.onClose(); } catch (e) {}
    return true;
  }
  function optHtml(id) {
    var on = id === "off" ? isOff() : !isOff() && current() === id, j = jobs[id], st, bar = "", err = "", th, name, sub, size = "";
    if (id === "off") { name = "Off"; sub = "No study buddy in practice sets."; th = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>'; st = on ? "Selected" : ""; }
    else if (id === "nucleo") {
      name = "Nucleo"; sub = "PrepNucleus's own. Built in.";
      // Nucleo himself, at rest (his own CSS supplies the colours and hides the other faces)
      if (G.PREP_MASCOT && G.PREP_MASCOT.svg) { try { if (G.PREP_MASCOT.css) G.PREP_MASCOT.css(); } catch (e) {} th = '<span class="pnm pmp-nuc" data-face="normal" data-pose="rest">' + G.PREP_MASCOT.svg("pmpN") + "</span>"; } else th = "";
      st = on ? "Selected" : "";
    } else {
      var p = PACKS[id], r = rec(id);
      name = p.name; sub = p.sub;
      th = ready(id) ? '<img alt="" decoding="async">' : '<img alt="" src="' + esc(packBase(id) + "thumb.webp") + '" decoding="async" onerror="this.style.visibility=\'hidden\'">';
      // before the download: the atlases plus the celebration films in the format this phone takes (sizeOf)
      size = sizeOf(id);
      if (j && !j.err) { st = Math.round(j.p * 100) + "%"; bar = '<span class="pmp-bar" role="progressbar" aria-label="Downloading ' + esc(name) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(j.p * 100) + '"><i style="width:' + (j.p * 100).toFixed(1) + '%"></i></span>'; }
      else if (ready(id)) st = on ? "Selected" : "Downloaded";
      else st = "Download " + size;
      if (pick && pick.err[id]) err = '<p class="pmp-err" role="alert">' + esc(pick.err[id]) + "</p>";
    }
    return '<button type="button" class="pmp-opt" role="radio" aria-checked="' + on + '" data-pmp="pick" data-id="' + id + '">' +
      '<span class="pmp-th" aria-hidden="true">' + th + '</span><span class="pmp-tx"><b>' + esc(name) + "</b><small>" + esc(sub) + "</small></span>" +
      '<span class="pmp-st' + (on ? " on" : "") + '">' + esc(st) + "</span>" + bar + err + "</button>" +
      (PACKS[id] ? '<div class="pmp-sub"><button type="button" data-pmp="preview" data-id="' + id + '" aria-label="Preview ' + esc(name) + '">Preview</button>' +
        (j && !j.err ? '<button type="button" data-pmp="cancel" data-id="' + id + '">Cancel download</button>' : ready(id) ? '<button type="button" data-pmp="remove" data-id="' + id + '">Remove download (' + esc(size) + ")</button>" : "") + "</div>" : "");
  }
  function sizeOf(id) {
    var p = PACKS[id], r = rec(id);
    var fb = p.filmBytes || 0;   // the celebration films: one set for every phone
    return fmtMB(r ? r.bytes + (r.films ? fb : 0) : p.approxBytes + fb);
  }
  /* The preview (owner 2026-12-01: "preview at study buddy to see and select each model"): his idle, a right answer and
     his power move (preview.webp, tools/mascot/preview.py, ~0.4 to 1 MB, fetched only when opened), then the same
     Download / Use button as his row. Reduced motion: his still picture. */
  function previewHtml(id) {
    var p = PACKS[id], j = jobs[id], on = !isOff() && current() === id, size = sizeOf(id), act, bar = "", err = "";
    if (j && !j.err) {
      act = '<button type="button" class="pn-btn" data-pmp="cancel" data-id="' + id + '">Cancel download</button>';
      bar = '<span class="pmp-bar" role="progressbar" aria-label="Downloading ' + esc(p.name) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(j.p * 100) + '"><i style="width:' + (j.p * 100).toFixed(1) + '%"></i></span>';
    } else if (on) act = '<button type="button" class="pn-btn pri" disabled>Selected</button>';
    else act = '<button type="button" class="pn-btn pri" data-pmp="pick" data-id="' + id + '">' + (ready(id) ? "Use " + esc(p.name) : "Download and use (" + esc(size) + ")") + "</button>";
    if (pick && pick.err[id]) err = '<p class="pmp-err" role="alert">' + esc(pick.err[id]) + "</p>";
    var src = packBase(id) + (reducedMotion() ? "thumb.webp" : "preview.webp");
    return '<div class="pmp-pv"><button type="button" class="pmp-back" data-pmp="list">&#8249; All buddies</button>' +
      '<div class="pmp-stage"><img src="' + esc(src) + '" alt="' + esc(p.name) + ': standing, a right answer and his power move" decoding="async" onerror="this.src=\'' + esc(packBase(id) + "thumb.webp") + '\'"></div>' +
      "<h3>" + esc(p.name) + '</h3><p class="pmp-pvsub">' + esc(p.sub) + "</p>" +
      '<p class="pmp-pvsize">' + (ready(id) ? "On this phone (" + esc(size) + "). Works offline." : "One download of " + esc(size) + ", then it stays on this phone.") + "</p>" +
      bar + err + '<div class="pmp-pvact">' + act + "</div></div>";
  }
  function paintPicker() {
    if (!pick) return;
    var list = pick.wrap.querySelector(".pmp-list"), f = D.activeElement, fid = f && f.getAttribute && f.getAttribute("data-id"), fk = f && f.getAttribute && f.getAttribute("data-pmp");
    var note = pick.wrap.querySelector(".pmp-note"), foot = pick.wrap.querySelector(".pn-sheet-act");
    if (foot) foot.hidden = !!pick.view;   // the preview has its own button; one primary action at a time
    if (pick.view) {
      // keep the playing preview image when only the button or the progress changes
      var img = list.querySelector(".pmp-stage img"), keep = img && list.getAttribute("data-view") === pick.view ? img : null;
      list.setAttribute("data-view", pick.view); list.removeAttribute("role");
      list.innerHTML = previewHtml(pick.view);
      if (keep) { var ni = list.querySelector(".pmp-stage img"); ni.parentNode.replaceChild(keep, ni); }
      if (note) note.hidden = true;
      if (fk) { var fb2 = list.querySelector('[data-pmp="' + fk + '"]'); if (fb2) fb2.focus(); }
      return;
    }
    list.removeAttribute("data-view"); list.setAttribute("role", "radiogroup"); if (note) note.hidden = false;
    list.innerHTML = ["off", "nucleo"].concat(Object.keys(PACKS)).map(optHtml).join("");
    // a downloaded character's thumbnail comes from the phone's copy, never from R2 again
    Object.keys(PACKS).forEach(function (id) {
      if (!ready(id)) return;
      var im = list.querySelector('.pmp-opt[data-id="' + id + '"] img'); if (!im) return;
      if (thumbs[id]) { im.src = thumbs[id]; return; }
      im.removeAttribute("src");
      G.caches.open(CACHE).then(function (c) { return c.match(packBase(id) + "thumb.webp"); }).then(function (r) { return r && r.blob(); }).then(function (b) {
        if (!b) return; thumbs[id] = G.URL.createObjectURL(b);
        var cur = pick && pick.wrap.querySelector('.pmp-opt[data-id="' + id + '"] img'); if (cur) cur.src = thumbs[id];
      }, function () {});
    });
    if (fid) { var back = list.querySelector('[data-pmp="' + fk + '"][data-id="' + fid + '"]') || list.querySelector('[data-id="' + fid + '"]'); if (back) back.focus(); }
  }
  function choose(id) {
    if (id === "off") { setOn(false); paintPicker(); return; }
    if (id === "nucleo" || ready(id)) { pickChar(id); setOn(true); paintPicker(); return; }
    if (!canStore()) { pick.err[id] = "This phone cannot keep downloads for PrepNucleus."; paintPicker(); return; }
    delete pick.err[id];
    install(id, function () { paintPicker(); }).then(function () {
      pickChar(id); setOn(true); paintPicker();
    }, function () {
      var j = { offline: "You are offline. Connect and tap to try again.", cancelled: "" };
      if (pick) { var m = G.navigator && G.navigator.onLine === false ? j.offline : "Download did not finish. Tap to try again."; if (m) pick.err[id] = m; paintPicker(); }
    });
    paintPicker();
  }
  /* openPicker(root, o): the Study buddy sheet over PrepNucleus. o.ico(name) draws PrepNucleus icons, o.onClose runs
     after it closes (the menu redraws its row). */
  function openPicker(root, o) {
    o = o || {};
    if (!root) return false;
    closePicker(); css();
    var wrap = D.createElement("div");
    wrap.className = "pn-sheet-wrap pmp-wrap";
    wrap.innerHTML = '<div class="pn-scrim" data-pmp="close"></div>' +
      '<section class="pn-sheet" role="dialog" aria-modal="true" aria-labelledby="pmpT" tabindex="-1">' +
      '<span class="pn-grab" aria-hidden="true"></span>' +
      '<div class="pn-sheet-h"><h2 id="pmpT">Study buddy</h2><button type="button" class="pn-ib" data-pmp="close" aria-label="Close">' + (o.ico ? o.ico("close") : "&times;") + "</button></div>" +
      '<div class="pn-sheet-b"><div class="pmp-list" role="radiogroup" aria-labelledby="pmpT"></div>' +
      '<p class="pmp-note">A downloaded buddy stays on this phone and works offline.</p></div>' +
      '<div class="pn-sheet-act"><button type="button" class="pn-btn pri" data-pmp="close">Done</button></div></section>';
    pick = { wrap: wrap, onClose: o.onClose, err: {}, ret: D.activeElement };
    wrap.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-pmp]"); if (!b || !pick) return;
      var k = b.getAttribute("data-pmp"), id = b.getAttribute("data-id");
      e.stopPropagation();
      if (k === "close") closePicker();
      else if (k === "preview") { pick.view = id; paintPicker(); var bk = pick.wrap.querySelector(".pmp-back"); if (bk) bk.focus(); try { pick.wrap.querySelector(".pn-sheet-b").scrollTop = 0; } catch (x) {} }
      else if (k === "list") { var was = pick.view; pick.view = null; paintPicker(); var pb = pick.wrap.querySelector('[data-pmp="preview"][data-id="' + was + '"]'); if (pb) pb.focus(); }
      else if (k === "pick") choose(id);
      else if (k === "cancel") cancel(id);
      else if (k === "remove") remove(id).then(paintPicker, paintPicker);
    });
    root.appendChild(wrap);
    paintPicker();
    try { wrap.querySelector(".pn-sheet").focus(); } catch (e) {}
    return true;
  }

  G.PREP_MASCOT_PACK = {
    _pure: PURE, PACKS: PACKS, ready: ready, install: install, cancel: cancel, remove: remove, mount: mount,
    openPicker: openPicker, back: function () { if (pick && pick.view) { pick.view = null; paintPicker(); return true; } return closePicker(); }, current: current, label: label, celebrate: celebrate,
    celebrating: function () { return !!CEL; }, _stackGL: stackGL   // for the WebKit check (test/webkit-stack-check.html)
  };
})(typeof window !== "undefined" ? window : this);
