/* endoreport-capture.js - Endoscopy Clinical Reporting: image sources and the 30-second rolling buffer.
   ES5 with Promises. window.ENDOREPORT_CAPTURE. Uses ENDOREPORT_SYNC for timing and image checks.

   Sources (each frame is labelled with where it came from; a monitor photograph is never called a digital image):
   - "camera":  the phone's rear camera pointed at the endoscopy monitor (label "monitor-photo").
   - "whep":    a WebRTC stream received from a device on the local network (label "digital"). Receive only, no
                internet relay servers, local addresses only.
   - "native":  an external capture device through the native EndoCapture component (label "digital"). Offered only
                when the app build includes the component; it reports no device when the system lists none. RTSP is
                not supported by any source in this build.
   - "import":  still images the clinician picks from the processor's own export (label "import").
   - "none":    dictation only.

   Frames are sampled about 6 times a second. Each sample is cropped to the calibrated screen area, checked for blank,
   frozen, blocked, blurred, glare and flicker bands, and kept in memory for 30 seconds as a JPEG. Nothing is written
   to disk until a photograph is chosen; then the chosen frame is flattened (perspective), cropped to the lit
   endoscope field, optionally averaged with neighbouring frames to reduce flicker, and handed back for encrypted
   storage. The buffer is destroyed on case switch, lock, background or stop. */
(function (G) {
  "use strict";
  var S = function () { return G.ENDOREPORT_SYNC; };

  function privateHost(h) {
    h = String(h || "").toLowerCase();
    if (/\.local$/.test(h)) return true;
    var m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return false;
    var a = +m[1], b = +m[2];
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
  }
  function parseStreamUrl(u) {
    try {
      var url = new URL(u);
      if (url.username || url.password) return { ok: false, reason: "Put no password in the address. Enter it in the device's own settings instead." };
      if (!privateHost(url.hostname)) return { ok: false, reason: "Only devices on the local hospital network can be used (an address such as 192.168.x.x or name.local)." };
      if (url.protocol === "rtsp:" || url.protocol === "rtsps:") return { ok: true, kind: "rtsp", url: url };
      if (url.protocol === "http:" || url.protocol === "https:") return { ok: true, kind: "whep", url: url };
      return { ok: false, reason: "This kind of address is not supported." };
    } catch (e) { return { ok: false, reason: "That address could not be read." }; }
  }
  function nativePlugin() { try { var P = G.Capacitor && G.Capacitor.Plugins; return P && P.EndoCapture ? P.EndoCapture : null; } catch (e) { return null; } }
  function nativeAvailable() {
    try { return !!(G.Capacitor && (!G.Capacitor.getPlatform || G.Capacitor.getPlatform()!=="android") && G.Capacitor.isPluginAvailable && G.Capacitor.isPluginAvailable("EndoCapture") && nativePlugin()); } catch (e) { return false; }
  }

  /* ---------------- the pipeline ---------------- */
  function Pipeline(opts) {
    opts = opts || {};
    this.caseId = opts.caseId;
    this.clock = opts.clock || new (S().Clock)();
    this.ring = new (S().Ring)({ spanMs: opts.spanMs || 30000, max: opts.max || 220, caseId: opts.caseId });
    this.fps = opts.fps || 6;
    this.maxW = opts.maxW || 1024;
    this.quad = opts.quad || null;            // calibrated screen corners in source pixels
    this.mask = opts.mask || null;            // inner mask: fraction box { x, y, w, h } of the flattened screen to keep
    this.onStatus = opts.onStatus || function () {};
    this.onFrame = opts.onFrame || null;
    this.source = null; this.video = null; this.stream = null; this.timer = null; this.prevLuma = null;
    this.status = { state: "idle", warnings: [], label: "", lastFrameAt: 0, frames: 0 };
    this.work = null; this.small = null; this.busy = false; this.lostSince = 0;
  }
  Pipeline.prototype.setStatus = function (patch) {
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) this.status[k] = patch[k];
    try { this.onStatus(this.status); } catch (e) {}
  };
  Pipeline.prototype.canvas = function (w, h) {
    var c = G.document.createElement("canvas"); c.width = w; c.height = h; return c;
  };
  // Start a camera, a WebRTC stream or a video element that something else feeds.
  Pipeline.prototype.start = function (src) {
    var self = this;
    this.stop("restart");
    this.clock.restart("source");
    var generation=this.generation;
    this.source = src;
    this.muted=false; this.lostSince=0; this.status.lastFrameAt=0;
    this.setStatus({ state: "starting", label: src.label || "", kind: src.kind });
    var p;
    if (src.kind === "camera") p = startCamera(src);
    else if (src.kind === "whep") p = startWhep(src);
    else if (src.kind === "element") p = Promise.resolve({ video: src.element, stream: src.element.srcObject || null });
    else if (src.kind === "native") p = nativeAvailable() ? startNative(src, function (reason) { if (generation===self.generation) self.feedLost(reason); }) : Promise.reject(new Error("native-unavailable"));
    else p = Promise.reject(new Error("unknown-source"));
    return p.then(function (r) {
      if (generation!==self.generation) {
        if (r.stream && r.stream.getTracks) r.stream.getTracks().forEach(function (track) { track.stop(); });
        if (r.pc) r.pc.close();
        if (r.video && r.video.stopNative) r.video.stopNative();
        throw new Error("source-changed");
      }
      self.video = r.video; self.stream = r.stream; self.pc = r.pc || null; self.nat = r.nat || null;
      if (self.stream && self.stream.getVideoTracks) self.stream.getVideoTracks().forEach(function (t) {
        t.onended = function () { if (generation===self.generation) { self.muted=true; self.feedLost("ended"); } };
        t.onmute = function () { if (generation===self.generation) { self.muted=true; self.feedLost("muted"); } };
        t.onunmute = function () { if (generation===self.generation) { self.muted=false; self.prevLuma=null; } };
      });
      self.setStatus({ state: "live", label: src.label || "", origin: (src.kind === "whep" || src.kind === "native") ? "digital" : (src.kind === "element" ? (src.origin || "monitor-photo") : "monitor-photo") });
      self.timer = G.setInterval(function () { self.tick(); }, Math.round(1000 / self.fps));
      return self.status;
    }, function (e) {
      if (generation===self.generation) self.setStatus({ state: "error", error: errorText(e) });
      throw e;
    });
  };
  function errorText(e) {
    var m = (e && (e.name==="Error" ? e.message : e.name || e.message)) || "";
    if (/NotAllowed|Permission/i.test(m)) return "Camera permission is off for StewardMD. Turn it on in Settings, then try again.";
    if (/NotFound|Overconstrained/i.test(m)) return "No camera could be opened.";
    if (m === "native-unavailable") return "The native capture component is not part of this app build.";
    if (m === "native-not-wired") return "The native capture component is present but not enabled in this build.";
    if (m === "no-device") return "No capture device is connected. Connect it, then try again.";
    if (m === "native-unsupported") return "This phone does not offer external capture devices.";
    if (/whep/i.test(m)) return "The network stream did not answer. Check the device address and that it is on the same network.";
    return "The image source could not start.";
  }
  // External capture device through the native EndoCapture component. Frames arrive as small JPEGs and are
  // drawn into a canvas that stands in for a video element: tick() reads videoWidth, videoHeight and readyState
  // from it like any video. readyState drops below 2 when no frame has come for 1.5 s, which tick() reports as a
  // lost feed. Nothing here keeps frames beyond the canvas; the ring buffer does that as for every other source.
  function towerSources() {
    return Promise.resolve().then(function () {
      if (!nativeAvailable()) throw new Error("native-unavailable");
      return nativePlugin().listSources();
    }).then(function (r) {
      return ((r && r.sources) || []).filter(function (x) { return x && x.id!=null && String(x.id).length; });
    });
  }
  function startNative(src, lost) {
    var N = nativePlugin(), subs = [], last = 0, painting = false, alive = true;
    var cv = G.document.createElement("canvas"); cv.width = 2; cv.height = 2;
    var shim = {
      el: cv, videoWidth: 0, videoHeight: 0, srcObject: null,
      play: function () { return Promise.resolve(); },
      pause: function () {}
    };
    Object.defineProperty(cv, "videoWidth", { get: function () { return shim.videoWidth; } });
    Object.defineProperty(cv, "videoHeight", { get: function () { return shim.videoHeight; } });
    Object.defineProperty(cv, "readyState", { get: function () { return shim.videoWidth && (Date.now() - last) < 1500 ? 4 : 1; } });
    cv.play = shim.play; cv.pause = shim.pause;
    function onFrame(d) {
      if (!alive || painting || !d || !d.jpeg) return;
      painting = true;
      var im = new G.Image();
      im.onload = function () {
        painting = false; if (!alive) return;
        if (cv.width !== im.width || cv.height !== im.height) { cv.width = im.width; cv.height = im.height; }
        cv.getContext("2d").drawImage(im, 0, 0);
        shim.videoWidth = im.width; shim.videoHeight = im.height; last = Date.now();
      };
      im.onerror = function () { painting = false; };
      im.src = "data:image/jpeg;base64," + d.jpeg;
    }
    function add(ev, fn) { try { var h = N.addListener(ev, fn); if (h && h.then) h.then(function (x) { if (alive) subs.push(x); else x.remove(); }); else subs.push(h); } catch (e) {} }
    cv.stopNative = function () { alive = false; subs.forEach(function (h) { try { h.remove(); } catch (e) {} }); subs = []; try { N.stop(); } catch (e) {} };
    add("endoFrame", onFrame);
    add("endoState", function (event) {
      if (!alive || !event || (event.state!=="lost" && event.state!=="error")) return;
      alive=false; shim.videoWidth=0; shim.videoHeight=0;
      lost(event.reason || "device");
    });
    return Promise.resolve().then(function () { return N.listSources(); }).then(function (r) {
      var list = (r && r.sources) || [];
      if (!list.length) throw new Error(r && r.supported === false ? "native-unsupported" : "no-device");
      var pick=src.deviceId!=null ? list.filter(function (x) { return String(x.id)===String(src.deviceId); })[0] : (list.length===1 ? list[0] : null);
      if (!pick) throw new Error("no-device");
      return N.start({ id: pick.id, maxWidth: 960, fps: 6 }).then(function () {
        return { video: cv, stream: null, nat: { name: pick.name } };
      });
    }).catch(function (e) { cv.stopNative(); throw new Error((e && (e.code || e.message)) || "no-device"); });
  }
  function startCamera(src) {
    var md = G.navigator && G.navigator.mediaDevices;
    if (!md || !md.getUserMedia) return Promise.reject(new Error("NotFound"));
    var cons = { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } };
    if (src.deviceId) cons.video.deviceId = { exact: src.deviceId };
    return md.getUserMedia(cons).then(function (stream) {
      var v = G.document.createElement("video");
      v.muted = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.srcObject = stream;
      return Promise.resolve(v.play()).then(function () {
        lockCamera(stream);
        return { video: v, stream: stream };
      });
    });
  }
  // Ask the camera to hold focus, exposure and white balance once framed. Browsers that cannot do this ignore it; the
  // screen then says that locking is not available on this device.
  function lockCamera(stream) {
    var t = stream.getVideoTracks()[0]; if (!t || !t.getCapabilities) return { locked: false };
    var cap = {}; try { cap = t.getCapabilities() || {}; } catch (e) {}
    var adv = {};
    if (cap.focusMode && cap.focusMode.indexOf("manual") >= 0) adv.focusMode = "manual";
    if (cap.exposureMode && cap.exposureMode.indexOf("manual") >= 0) adv.exposureMode = "manual";
    if (cap.whiteBalanceMode && cap.whiteBalanceMode.indexOf("manual") >= 0) adv.whiteBalanceMode = "manual";
    if (!Object.keys(adv).length) return { locked: false };
    try { t.applyConstraints({ advanced: [adv] }); } catch (e) {}
    return { locked: true, modes: adv };
  }
  // WebRTC receive only (WHEP: one HTTP POST with the offer, the answer comes back). No ICE servers: host candidates only.
  function startWhep(src) {
    var chk = parseStreamUrl(src.url);
    if (!chk.ok || chk.kind !== "whep") return Promise.reject(new Error("whep-address"));
    if (!G.RTCPeerConnection) return Promise.reject(new Error("whep-unsupported"));
    var pc = new G.RTCPeerConnection({ iceServers: [] });
    pc.addTransceiver("video", { direction: "recvonly" });
    var v = G.document.createElement("video"); v.muted = true; v.setAttribute("playsinline", "");
    var got = new Promise(function (res) { pc.ontrack = function (e) { v.srcObject = e.streams && e.streams[0] ? e.streams[0] : new G.MediaStream([e.track]); res(); }; });
    return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () {
      return waitIce(pc, 1500);
    }).then(function () {
      return G.fetch(chk.url.toString(), { method: "POST", headers: { "Content-Type": "application/sdp" }, body: pc.localDescription.sdp, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
    }).then(function (r) {
      if (!r.ok) throw new Error("whep-" + r.status);
      return r.text();
    }).then(function (sdp) {
      return pc.setRemoteDescription({ type: "answer", sdp: sdp });
    }).then(function () {
      return Promise.race([got, new Promise(function (_, rej) { G.setTimeout(function () { rej(new Error("whep-timeout")); }, 8000); })]);
    }).then(function () {
      return Promise.resolve(v.play()).then(function () { return { video: v, stream: v.srcObject, pc: pc }; });
    }).catch(function (e) { try { pc.close(); } catch (x) {} throw e; });
  }
  function waitIce(pc, ms) {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise(function (res) {
      var done = false; function fin() { if (!done) { done = true; res(); } }
      pc.onicegatheringstatechange = function () { if (pc.iceGatheringState === "complete") fin(); };
      G.setTimeout(fin, ms);
    });
  }
  Pipeline.prototype.feedLost = function (why) {
    if (this.status.state!=="lost") {
      this.clock.restart("feed-lost");
      this.ring.clear(this.caseId);
      if (why!=="stalled") this.prevLuma=null;
    }
    if (!this.lostSince) this.lostSince = this.clock.now();
    this.setStatus({ state: "lost", lost: why, warnings: ["Image feed lost"] });
    if (this.onFrame) try { this.onFrame(null); } catch (e) {}   // the screen blanks its preview
  };
  // One sample: crop, check, encode, buffer.
  Pipeline.prototype.tick = function () {
    var v = this.video; if (!v || this.busy || this.muted) return;
    var vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh || v.readyState < 2) { if (this.status.state === "live" && this.clock.now() - (this.status.lastFrameAt || 0) > 1500) this.feedLost("no-frames"); return; }
    var stamp = this.clock.stamp();
    var bb = this.quad ? bbox(this.quad, vw, vh) : { x: 0, y: 0, w: vw, h: vh };
    var k = Math.min(1, this.maxW / bb.w), cw = Math.max(2, Math.round(bb.w * k)), ch = Math.max(2, Math.round(bb.h * k));
    if (!this.work || this.work.width !== cw || this.work.height !== ch) this.work = this.canvas(cw, ch);
    var ctx = this.work.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(v, bb.x, bb.y, bb.w, bb.h, 0, 0, cw, ch);
    // metrics on a small grey copy of the flattened screen
    var sw = 160, sh = Math.max(2, Math.round(160 * ch / cw));
    if (!this.small) this.small = this.canvas(sw, sh);
    this.small.width = sw; this.small.height = sh;
    var sctx = this.small.getContext("2d", { willReadFrequently: true });
    sctx.drawImage(this.work, 0, 0, sw, sh);
    var rgba = sctx.getImageData(0, 0, sw, sh).data;
    var luma = S().lumaFromRGBA(rgba, sw, sh, 1);
    if (this.quad) {
      var lq = this.quad.map(function (p) { return { x: (p.x - bb.x) * sw / bb.w, y: (p.y - bb.y) * sh / bb.h }; });
      var flat = S().warp(luma.data, sw, sh, lq, sw, sh, 1);
      if (flat) luma = { w: sw, h: sh, data: flat };
    }
    var mask = this.mask ? boxMask(this.mask, luma.w, luma.h) : null;
    var m = S().assess(luma, this.prevLuma, { mask: mask });
    this.prevLuma = luma;
    var self = this;
    this.busy = true;
    var captureCase=this.caseId, source=this.video;
    this.work.toBlob(function (blob) {
      self.busy = false;
      if (!blob || source!==self.video || self.caseId!==captureCase || self.clock.epoch!==stamp.epoch) return;
      var f = { t: stamp.t, epoch: stamp.epoch, caseId: self.caseId, metrics: m, blob: blob, crop: { bb: bb, scale: k, w: cw, h: ch }, origin: self.status.origin || "monitor-photo" };
      var lost = m.blank || m.frozen;
      if (lost && self.status.state==="lost") return;
      if (!lost && self.status.state==="lost") {
        self.clock.restart("reconnected");
        f.epoch=self.clock.epoch; f.t=self.clock.now();
      }
      self.ring.push(f);
      if (lost && !self.lostSince) self.lostSince = stamp.t;
      if (!lost) self.lostSince = 0;
      var longLost = self.lostSince && stamp.t - self.lostSince > 2000;
      if (longLost) { self.feedLost("stalled"); return; }
      self.setStatus({ state: "live", warnings: m.warnings, lastFrameAt: stamp.t, frames: self.status.frames + 1, quality: m.score, buffered: self.ring.items.length });
      if (self.onFrame) try { self.onFrame(f); } catch (e) {}
    }, "image/jpeg", 0.85);
  };
  function bbox(q, vw, vh) {
    var xs = q.map(function (p) { return p.x; }), ys = q.map(function (p) { return p.y; });
    var x0 = Math.max(0, Math.floor(Math.min.apply(null, xs))), y0 = Math.max(0, Math.floor(Math.min.apply(null, ys)));
    var x1 = Math.min(vw, Math.ceil(Math.max.apply(null, xs))), y1 = Math.min(vh, Math.ceil(Math.max.apply(null, ys)));
    return { x: x0, y: y0, w: Math.max(2, x1 - x0), h: Math.max(2, y1 - y0) };
  }
  function boxMask(b, w, h) {
    var m = new Uint8Array(w * h), x0 = Math.floor(b.x * w), y0 = Math.floor(b.y * h), x1 = Math.ceil((b.x + b.w) * w), y1 = Math.ceil((b.y + b.h) * h);
    for (var y = Math.max(0, y0); y < Math.min(h, y1); y++) for (var x = Math.max(0, x0); x < Math.min(w, x1); x++) m[y * w + x] = 1;
    return m;
  }
  // Keep frames around a speech onset until the photo is decided.
  Pipeline.prototype.pin = function (t, epoch, id) { return this.ring.pin(t, epoch, 3000, 1000, id); };
  Pipeline.prototype.unpin = function (id) { this.ring.unpin(id); };
  Pipeline.prototype.now = function () { return this.clock.stamp(); };
  Pipeline.prototype.latest = function () { return this.ring.items[this.ring.items.length - 1] || null; };
  // "Capture now": the best frame of the last half second. "Save the previous view": the best frame of the scene before.
  Pipeline.prototype.captureNow = function () {
    var st = this.clock.stamp();
    var fr = this.ring.window(st.t - 700, st.t, st.epoch).filter(function (f) { return f.metrics && f.metrics.score > 0; });
    fr.sort(function (a, b) { return b.metrics.score - a.metrics.score; });
    return this.status.state==="live" && fr.length ? fr[0] : null;
  };
  Pipeline.prototype.previousView = function () {
    var st = this.clock.stamp();
    var fr = this.ring.window(st.t - 30000, st.t, st.epoch);
    var sc = S().scenes(fr);
    if (sc.length < 2) return null;
    var prev = sc[sc.length - 2].frames.filter(function (f) { return f.metrics && f.metrics.score > 0; });
    prev.sort(function (a, b) { return b.metrics.score - a.metrics.score; });
    return prev[0] || null;
  };
  // Turn a buffered frame into the stored photograph: flatten, crop to the lit field, reduce flicker with neighbours.
  // Returns Promise<{ blob, width, height, transform[] }>.
  Pipeline.prototype.finish = function (f, opts) {
    opts = opts || {};
    if (!f || f.caseId!==this.caseId || f.epoch!==this.clock.epoch) return Promise.reject(new Error("frame-owner"));
    var self = this, transform = [];
    var neighbours = opts.noAverage ? [] : this.ring.window(f.t - 400, f.t + 400, f.epoch).filter(function (x) { return x !== f && x.caseId===f.caseId && x.metrics && f.metrics &&
        x.metrics.score>0 && !x.metrics.blurred && !x.metrics.overexposed && !x.metrics.underexposed &&
        S().hamming64(x.metrics.dhash,f.metrics.dhash)<=6;
    }).sort(function (a,b) { return Math.abs(a.t-f.t)-Math.abs(b.t-f.t); }).slice(0, 3);
    return Promise.all([f].concat(neighbours).map(function (x) { return decode(x.blob); })).then(function (imgs) {
      var base = imgs[0], w = base.width, h = base.height;
      var c = self.canvas(w, h), ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(base, 0, 0);
      var px = ctx.getImageData(0, 0, w, h);
      var outW = w, outH = h, data = px.data;
      if (self.quad) {
        var bb = f.crop.bb, k = f.crop.scale;
        var q = self.quad.map(function (p) { return { x: (p.x - bb.x) * k, y: (p.y - bb.y) * k }; });
        var size = S().quadSize(q, 1280);
        var flat = S().warp(data, w, h, q, size.w, size.h, 4);
        if (flat) { data = flat; outW = size.w; outH = size.h; transform.push("perspective"); }
      }
      if (neighbours.length && !opts.noAverage) {
        var frames = [{ data: data }];
        imgs.slice(1).forEach(function (im) {
          var cc = self.canvas(w, h), cx = cc.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0);
          var d = cx.getImageData(0, 0, w, h).data;
          if (self.quad) { var bb2 = f.crop.bb, k2 = f.crop.scale; var q2 = self.quad.map(function (p) { return { x: (p.x - bb2.x) * k2, y: (p.y - bb2.y) * k2 }; }); d = S().warp(d, w, h, q2, outW, outH, 4); }
          if (d && d.length === data.length) frames.push({ data: d });
        });
        var avg = S().temporalAverage(frames, { maxDiff: 6 });
        if (avg.applied) { data = avg.data; transform.push("averaged " + avg.used + " frames"); }
      }
      // crop to the lit endoscope field
      var lum = S().lumaFromRGBA(data, outW, outH, 4), field = S().findField(lum), crop = null;
      if (field && field.bbox && field.fill > 0.15 && field.fill < 0.98) {
        crop = { x: field.bbox.x * 4, y: field.bbox.y * 4, w: field.bbox.w * 4, h: field.bbox.h * 4 };
        crop.x = Math.max(0, crop.x - 4); crop.y = Math.max(0, crop.y - 4); crop.w = Math.min(outW - crop.x, crop.w + 8); crop.h = Math.min(outH - crop.y, crop.h + 8);
        transform.push("cropped to field");
      }
      var oc = self.canvas(outW, outH), octx = oc.getContext("2d");
      var id = octx.createImageData(outW, outH); id.data.set(data); octx.putImageData(id, 0, 0);
      var fin = oc;
      if (crop) { fin = self.canvas(crop.w, crop.h); fin.getContext("2d").drawImage(oc, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h); }
      return new Promise(function (res) { fin.toBlob(function (b) { res({ blob: b, width: fin.width, height: fin.height, transform: transform, origin: f.origin }); }, "image/jpeg", 0.9); });
    });
  };
  function decode(blob) {
    if (G.createImageBitmap) return G.createImageBitmap(blob);
    return new Promise(function (res, rej) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); res(im); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("decode")); }; im.src = u; });
  }
  // Destroy the buffer and release the camera.
  Pipeline.prototype.stop = function (why) {
    this.generation=(this.generation || 0)+1;
    if (this.timer) { G.clearInterval(this.timer); this.timer = null; }
    if (this.stream && this.stream.getTracks) this.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    if (this.pc) { try { this.pc.close(); } catch (e) {} this.pc = null; }
    if (this.video && this.video.stopNative) { try { this.video.stopNative(); } catch (e) {} }
    else if (this.video) { try { this.video.pause(); this.video.srcObject = null; } catch (e) {} }
    this.video = null; this.stream = null; this.prevLuma = null;
    this.ring.clear(this.caseId);
    this.setStatus({ state: why === "restart" ? "starting" : "idle", warnings: [] });
  };
  Pipeline.prototype.switchCase = function (newCaseId) {
    this.prevLuma=null; this.lostSince=null;
    this.ring.clear(newCaseId); this.caseId = newCaseId; this.clock.restart("case");
  };

  // Propose the screen corners from one frame of a video element (the clinician confirms or drags them).
  function proposeCorners(video) {
    var vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
    var w = 240, h = Math.round(240 * vh / vw), c = G.document.createElement("canvas"); c.width = w; c.height = h;
    var ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(video, 0, 0, w, h);
    var l = S().lumaFromRGBA(ctx.getImageData(0, 0, w, h).data, w, h, 1);
    var r = S().findScreen(l); if (!r) return null;
    return { quad: r.quad.map(function (p) { return { x: p.x * vw / w, y: p.y * vh / h }; }), confidence: r.confidence };
  }
  function listCameras() {
    var md = G.navigator && G.navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return Promise.resolve([]);
    return md.enumerateDevices().then(function (ds) { return ds.filter(function (d) { return d.kind === "videoinput"; }).map(function (d, i) { return { id: d.deviceId, label: d.label || ("Camera " + (i + 1)) }; }); });
  }

  G.ENDOREPORT_CAPTURE = {
    towerSources:towerSources, Pipeline: Pipeline, parseStreamUrl: parseStreamUrl, privateHost: privateHost, nativeAvailable: nativeAvailable,
    proposeCorners: proposeCorners, listCameras: listCameras, lockCamera: lockCamera, errorText: errorText
  };
})(typeof window !== "undefined" ? window : this);
