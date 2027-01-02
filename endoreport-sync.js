/* endoreport-sync.js - Endoscopy Clinical Reporting: timing, the rolling frame buffer, photo choice and image checks.
   ES5, pure maths on plain arrays (no DOM, no camera). window.ENDOREPORT_SYNC, module.exports for node tests.

   Timing: every frame and every speech event carries a time on one monotonic clock (ms), with an epoch number that
   changes whenever the clock or the stream restarts. Times from different epochs are never compared. When speech
   timing is not measured (the speech engine reports text only), nothing is linked automatically: the clinician
   chooses the photograph.

   Photo choice: speech onset is pinned when the voice starts (not when the words arrive). Frames from 3 s before to
   1 s after onset are ranked by how close they are to onset, sharpness, glare, exposure, blur, motion and whether the
   view is blocked. If the scene changed inside the window, the view that held while the clinician started speaking
   wins. The best frame and up to two alternatives go back; if none is good enough the answer is "choose".

   Image checks work on a grey (luma) image { w, h, data: Uint8ClampedArray|Array } so they run the same in node, a
   web worker, or on canvas pixels. */
(function (G) {
  "use strict";

  /* ---------------- clock and epochs ---------------- */
  function Clock(nowFn) {
    this.now = nowFn || function () { return (G.performance && G.performance.now) ? G.performance.now() : Date.now(); };
    this.epoch = 1; this.wallAtZero = Date.now() - this.now();
  }
  Clock.prototype.stamp = function () { return { t: this.now(), epoch: this.epoch }; };
  Clock.prototype.restart = function (why) { this.epoch++; this.lastRestart = { epoch: this.epoch, why: why || "", t: this.now() }; return this.epoch; };
  // Map a time from another clock (for example a native capture clock) once two shared marks are known.
  function linearMap(a1, b1, a2, b2) {
    // returns f(aTime) -> bTime; with one mark only an offset is used
    if (a2 == null || b2 == null || a2 === a1) { var off = b1 - a1; return function (x) { return x + off; }; }
    var k = (b2 - b1) / (a2 - a1);
    if (!(k > 0.98 && k < 1.02)) { var off2 = b1 - a1; return function (x) { return x + off2; }; }   // refuse a wild drift estimate
    return function (x) { return b1 + (x - a1) * k; };
  }

  /* ---------------- rolling buffer (metadata; pixels live wherever the caller keeps them) ---------------- */
  function Ring(opts) {
    opts = opts || {};
    this.span = opts.spanMs || 30000;      // keep 30 s
    this.max = opts.max || 600;            // hard cap on frames held
    this.items = [];
    this.pins = [];
    this.caseId = opts.caseId || null;
    this.dropped = 0;
    this.onEvict = opts.onEvict || null;
  }
  Ring.prototype.push = function (f) {
    // f: { t, epoch, key, metrics, caseId }
    if (this.caseId && f.caseId && f.caseId !== this.caseId) return false;   // a frame for another case is refused
    var last = this.items[this.items.length - 1];
    if (last && last.epoch === f.epoch && f.t < last.t) return false;          // time went backwards inside one epoch
    this.items.push(f);
    this.trim(f.t, f.epoch);
    return true;
  };
  Ring.prototype.isPinned = function (it) {
    for (var i = 0; i < this.pins.length; i++) { var p = this.pins[i]; if (p.epoch === it.epoch && it.t >= p.from && it.t <= p.to) return true; }
    return false;
  };
  Ring.prototype.trim = function (now, epoch) {
    var keep = [], self = this;
    this.items.forEach(function (it) {
      var old = it.epoch !== epoch ? true : (now - it.t > self.span);
      if (old && !self.isPinned(it)) { self.dropped++; if (self.onEvict) self.onEvict(it); }
      else keep.push(it);
    });
    while (keep.length > this.max) {
      var idx = -1;
      for (var i = 0; i < keep.length; i++) if (!this.isPinned(keep[i])) { idx = i; break; }
      if (idx < 0) break;
      var ev = keep.splice(idx, 1)[0]; this.dropped++; if (this.onEvict) this.onEvict(ev);
    }
    this.items = keep;
  };
  // Pin a window around a speech onset so its frames survive until the photo is chosen.
  Ring.prototype.pin = function (t, epoch, before, after, id) {
    var p = { id: id || ("pin" + t), epoch: epoch, from: t - (before == null ? 3000 : before), to: t + (after == null ? 1000 : after), at: t };
    this.pins.push(p); return p;
  };
  Ring.prototype.unpin = function (id) { this.pins = this.pins.filter(function (p) { return p.id !== id; }); };
  Ring.prototype.window = function (from, to, epoch) { return this.items.filter(function (it) { return it.epoch === epoch && it.t >= from && it.t <= to; }); };
  // Destroy everything: a case switch, a lock, or the app going to the background.
  Ring.prototype.clear = function (newCaseId) {
    var self = this;
    this.items.forEach(function (it) { if (self.onEvict) self.onEvict(it); });
    this.items = []; this.pins = []; this.caseId = newCaseId || null;
  };

  /* ---------------- scene changes ---------------- */
  function hamming64(a, b) {
    // a, b: 16-char hex strings
    if (!a || !b || a.length !== b.length) return 64;
    var d = 0;
    for (var i = 0; i < a.length; i++) { var x = parseInt(a.charAt(i), 16) ^ parseInt(b.charAt(i), 16); while (x) { d += x & 1; x >>= 1; } }
    return d;
  }
  // Split frames (sorted by time) into scenes where the difference hash jumps.
  function scenes(frames, threshold) {
    threshold = threshold == null ? 12 : threshold;
    var out = [], cur = null;
    frames.forEach(function (f) {
      var h = f.metrics && f.metrics.dhash;
      if (!cur || (h && cur.hash && hamming64(h, cur.hash) > threshold)) { cur = { from: f.t, to: f.t, frames: [f], hash: h }; out.push(cur); }
      else { cur.frames.push(f); cur.to = f.t; if (h) cur.hash = h; }
    });
    return out;
  }

  /* ---------------- choosing a photograph ---------------- */
  // Quality score from 0 to 1 for one frame's metrics. Hard failures return 0.
  function qualityScore(m) {
    if (!m) return 0;
    if (m.blank || m.frozen || m.occluded || m.noScope) return 0;
    var sharp = clamp01((m.sharpness - 20) / 180);
    var expo = 1 - clamp01(Math.abs((m.mean == null ? 120 : m.mean) - 120) / 110);
    var glare = 1 - clamp01((m.glare || 0) / 0.08);
    var motion = 1 - clamp01((m.motion || 0) / 30);
    var band = 1 - clamp01((m.banding || 0) / 0.6);
    return 0.38 * sharp + 0.18 * expo + 0.16 * glare + 0.18 * motion + 0.10 * band;
  }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  var MIN_QUALITY = 0.35;

  // Choose frames for one speech event. ev: { onset, epoch, timing: "measured"|"none" }.
  // Returns { status: "auto"|"choose"|"none", best, alternatives[], reason }.
  function choose(ring, ev, opts) {
    opts = opts || {};
    var before = opts.before == null ? 3000 : opts.before, after = opts.after == null ? 1000 : opts.after;
    if (!ev || ev.timing !== "measured" || ev.onset == null) return { status: "choose", best: null, alternatives: [], reason: "speech time not measured" };
    if (ring.caseId && ev.caseId !== ring.caseId) return { status: "none", best: null, alternatives: [], reason: "event belongs to another case" };
    if (typeof ev.onset !== "number" || !isFinite(ev.onset) || ev.epoch == null)
      return { status:"choose", best:null, alternatives:[], reason:"invalid speech time" };
    var frames = ring.window(ev.onset - before, ev.onset + after, ev.epoch).filter(function (f) {
      return !ring.caseId || f.caseId === ring.caseId;
    });
    if (!frames.length) return { status: "choose", best: null, alternatives: [], reason: "no frames near the time you spoke" };
    var sc = scenes(frames, opts.sceneThreshold);
    // the scene that held at onset (or the last one that started before onset)
    var hold = null;
    sc.forEach(function (s) { if (s.from <= ev.onset) hold = s; });
    if (!hold) hold = sc[0];
    var at=hold.frames.filter(function (f) { return f.t<=ev.onset; }).pop();
    var stable=at && at.metrics && qualityScore(at.metrics)>0 && hold.frames.some(function (f) {
      return f.t<at.t && at.t-f.t<=400 && qualityScore(f.metrics)>0 &&
        hamming64(f.metrics.dhash,at.metrics.dhash)<=10;
    });
    var ranked = frames.map(function (f) {
      var q = qualityScore(f.metrics);
      var dt = f.t - ev.onset;
      var prox = dt <= 0 ? 1 - Math.min(1, -dt / before) * 0.5 : 1 - Math.min(1, dt / after) * 0.8;   // earlier is safer than later
      var inHold = hold && f.t >= hold.from && f.t <= hold.to ? 1 : 0;
      return { frame: f, q: q, score: q <= 0 ? 0 : (0.55 * q + 0.25 * prox + 0.20 * inHold), dt: dt, scene: inHold ? "held" : "changed" };
    }).filter(function (r) { return r.score > 0; });
    ranked.sort(function (a, b) { return b.score - a.score || Math.abs(a.dt) - Math.abs(b.dt); });
    if (!ranked.length) return { status: "choose", best: null, alternatives: [], reason: "every frame near that time was blank, blurred, blocked or frozen" };
    // alternatives must look different from the best (not three copies of one view)
    var best = ranked[0], alts = [];
    for (var i = 1; i < ranked.length && alts.length < 2; i++) {
      var h1 = best.frame.metrics && best.frame.metrics.dhash, h2 = ranked[i].frame.metrics && ranked[i].frame.metrics.dhash;
      var dup = alts.some(function (a) { return a.frame.metrics && ranked[i].frame.metrics && hamming64(a.frame.metrics.dhash, ranked[i].frame.metrics.dhash) <= 4; });
      if ((!h1 || !h2 || hamming64(h1, h2) > 4) && !dup) alts.push(ranked[i]);
    }
    if (alts.length < 2) for (var j = 1; j < ranked.length && alts.length < 2; j++) if (alts.indexOf(ranked[j]) < 0) alts.push(ranked[j]);
    var m=best.frame.metrics, reason="";
    if (best.q<MIN_QUALITY || !isFinite(best.q) || m.blurred || m.overexposed || m.underexposed || m.banding>0.35)
      reason="check image quality";
    else if (best.scene!=="held") reason="the view changed while you were speaking";
    else if (hold.from>ev.onset || ev.onset-hold.to>500 || Math.abs(best.dt)>750)
      reason="no close view at speech onset";
    else if (!stable || ev.onset-at.t>350 || hamming64(m.dhash,at.metrics.dhash)>10)
      reason="check the view at speech onset";
    var status=reason ? "choose" : "auto";
    return { status: status, best: best, alternatives: alts, reason: reason, scenes: sc.length };
  }

  /* ---------------- image checks (luma) ---------------- */
  // RGBA (canvas) to luma, optionally downscaled by an integer step.
  function lumaFromRGBA(rgba, w, h, step) {
    step = step || 1;
    var ow = Math.floor(w / step), oh = Math.floor(h / step), out = new Uint8ClampedArray(ow * oh);
    for (var y = 0; y < oh; y++) for (var x = 0; x < ow; x++) {
      var i = ((y * step) * w + (x * step)) * 4;
      out[y * ow + x] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    }
    return { w: ow, h: oh, data: out };
  }
  function stats(img, mask) {
    var n = 0, s = 0, s2 = 0, d = img.data;
    for (var i = 0; i < d.length; i++) { if (mask && !mask[i]) continue; n++; s += d[i]; s2 += d[i] * d[i]; }
    var mean = n ? s / n : 0; return { mean: mean, std: n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : 0, n: n };
  }
  function laplacianVar(img, mask) {
    var w = img.w, h = img.h, d = img.data, n = 0, s = 0, s2 = 0;
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var i = y * w + x; if (mask && !mask[i]) continue;
      var v = 4 * d[i] - d[i - 1] - d[i + 1] - d[i - w] - d[i + w];
      n++; s += v; s2 += v * v;
    }
    if (!n) return 0; var m = s / n; return s2 / n - m * m;
  }
  function glareFrac(img, mask) {
    var d = img.data, n = 0, g = 0;
    for (var i = 0; i < d.length; i++) { if (mask && !mask[i]) continue; n++; if (d[i] >= 250) g++; }
    return n ? g / n : 0;
  }
  function darkFrac(img, mask) {
    var d = img.data, n = 0, k = 0;
    for (var i = 0; i < d.length; i++) { if (mask && !mask[i]) continue; n++; if (d[i] <= 12) k++; }
    return n ? k / n : 0;
  }
  // The black surround of an endoscope image (the area outside the round or octagonal view) is dark but is not a
  // blocked view. Dark pixels joined to the image edge are left out when judging whether the view is blocked.
  function fieldMask(img, mask) {
    var w = img.w, h = img.h, d = img.data, out = new Uint8Array(w * h), stack = [], i;
    for (i = 0; i < out.length; i++) out[i] = mask && !mask[i] ? 0 : 1;
    function seed(x, y) { var j = y * w + x; if (out[j] && d[j] <= 20) { out[j] = 0; stack.push(j); } }
    for (var x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); }
    for (var y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }
    while (stack.length) {
      var k = stack.pop(), kx = k % w, ky = (k - kx) / w;
      if (kx > 0) seed(kx - 1, ky); if (kx < w - 1) seed(kx + 1, ky);
      if (ky > 0) seed(kx, ky - 1); if (ky < h - 1) seed(kx, ky + 1);
    }
    return out;
  }
  // 64-bit difference hash as 16 hex characters.
  // Taken over the central 60% of the picture, which is inside the round endoscopic view, so the hash follows what
  // the scope is looking at rather than the fixed outline of the view.
  function dhash(img) {
    var gw = 9, gh = 8, bits = [], W = img.w, H = img.h;
    var ox = Math.floor(W * 0.2), oy = Math.floor(H * 0.2), w = Math.max(gw, Math.floor(W * 0.6)), h = Math.max(gh, Math.floor(H * 0.6));
    if (ox + w > W) { ox = 0; w = W; } if (oy + h > H) { oy = 0; h = H; }
    function cell(cx, cy) {
      var x0 = ox + Math.floor(cx * w / gw), x1 = Math.max(x0 + 1, ox + Math.floor((cx + 1) * w / gw));
      var y0 = oy + Math.floor(cy * h / gh), y1 = Math.max(y0 + 1, oy + Math.floor((cy + 1) * h / gh)), s = 0, n = 0;
      for (var y = y0; y < y1 && y < H; y++) for (var x = x0; x < x1 && x < W; x++) { s += img.data[y * W + x]; n++; }
      return n ? s / n : 0;
    }
    for (var y = 0; y < gh; y++) { var row = []; for (var x = 0; x < gw; x++) row.push(cell(x, y)); for (var k = 0; k < 8; k++) bits.push(row[k] > row[k + 1] ? 1 : 0); }
    var hex = "";
    for (var b = 0; b < 64; b += 4) hex += ((bits[b] << 3) | (bits[b + 1] << 2) | (bits[b + 2] << 1) | bits[b + 3]).toString(16);
    return hex;
  }
  function meanAbsDiff(a, b, mask) {
    if (!a || !b || a.w !== b.w || a.h !== b.h) return null;
    var n = 0, s = 0;
    for (var i = 0; i < a.data.length; i++) { if (mask && !mask[i]) continue; n++; s += Math.abs(a.data[i] - b.data[i]); }
    return n ? s / n : 0;
  }
  // Flicker shows as horizontal bands on a phone photo of a monitor: the row means swing while the column means do not.
  function bandingScore(img, mask) {
    var w = img.w, h = img.h, rows = [], cols = [], y, x;
    for (y = 0; y < h; y++) { var s = 0, n = 0; for (x = 0; x < w; x++) { var i = y * w + x; if (mask && !mask[i]) continue; s += img.data[i]; n++; } rows.push(n ? s / n : null); }
    for (x = 0; x < w; x++) { var s2 = 0, n2 = 0; for (y = 0; y < h; y++) { var j = y * w + x; if (mask && !mask[j]) continue; s2 += img.data[j]; n2++; } cols.push(n2 ? s2 / n2 : null); }
    function hiPass(a) {
      var v = a.filter(function (q) { return q != null; }); if (v.length < 8) return 0;
      var e = 0, k = 4;
      for (var i = k; i < v.length - k; i++) { var m = 0; for (var j = -k; j <= k; j++) m += v[i + j]; m /= (2 * k + 1); e += Math.abs(v[i] - m); }
      return e / (v.length - 2 * k);
    }
    var r = hiPass(rows), c = hiPass(cols);
    return r <= 0.5 ? 0 : clamp01((r - c) / (r + 1));
  }
  // All checks for one frame. prev: the previous frame's luma (same size) for motion and freeze detection.
  function assess(img, prev, opts) {
    opts = opts || {};
    var mask = opts.mask || null;
    var st = stats(img, mask), lap = laplacianVar(img, mask), gl = glareFrac(img, mask), dk = darkFrac(img, mask);
    var motion = prev ? meanAbsDiff(img, prev, mask) : null;
    var m = {
      mean: round(st.mean, 1), std: round(st.std, 1), sharpness: round(lap, 1), glare: round(gl, 4), dark: round(dk, 4),
      motion: motion == null ? null : round(motion, 2), banding: round(bandingScore(img, mask), 3), dhash: dhash(img)
    };
    m.blank = st.std < 4 || st.mean < 8 || dk > 0.92;
    m.frozen = motion != null && motion < (opts.freezeLevel == null ? 0.15 : opts.freezeLevel) && !m.blank ? true : false;
    var field = fieldMask(img, mask), fieldN = 0;
    for (var fi = 0; fi < field.length; fi++) fieldN += field[fi];
    var dkField = fieldN ? darkFrac(img, field) : 1;
    m.field = round(fieldN / field.length, 3);
    // The centre of the view is always inside the field, so a dark block that reaches the surround is still caught there.
    var centre = new Uint8Array(img.w * img.h), cx0 = Math.floor(img.w * 0.3), cx1 = Math.ceil(img.w * 0.7), cy0 = Math.floor(img.h * 0.3), cy1 = Math.ceil(img.h * 0.7);
    for (var cy = cy0; cy < cy1; cy++) for (var cx = cx0; cx < cx1; cx++) { var ci = cy * img.w + cx; centre[ci] = mask && !mask[ci] ? 0 : 1; }
    var dkCentre = darkFrac(img, centre);
    m.occluded = opts.occlusion != null ? !!opts.occlusion : ((dkField > 0.55 || dkCentre > 0.6) && !m.blank);
    m.blurred = lap < (opts.blurLevel == null ? 25 : opts.blurLevel);
    m.overexposed = st.mean > 225 || gl > 0.2;
    m.underexposed = st.mean < 30;
    m.warnings = [];
    if (m.blank) m.warnings.push("Image is blank");
    if (m.frozen) m.warnings.push("Image looks frozen");
    if (m.occluded) m.warnings.push("View may be blocked");
    if (m.blurred && !m.blank) m.warnings.push("Image is blurred");
    if (m.overexposed) m.warnings.push("Too bright or glare");
    if (m.underexposed && !m.blank) m.warnings.push("Too dark");
    if (m.banding > 0.35) m.warnings.push("Screen flicker bands");
    m.score = round(qualityScore(m), 3);
    return m;
  }
  function round(x, n) { var p = Math.pow(10, n); return Math.round(x * p) / p; }

  /* ---------------- finding the endoscope image on the monitor ---------------- */
  function otsu(img) {
    var hist = new Array(256), i, n = img.data.length;
    for (i = 0; i < 256; i++) hist[i] = 0;
    for (i = 0; i < n; i++) hist[img.data[i]]++;
    var sum = 0; for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, th = 0;
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; var wF = n - wB; if (!wF) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; th = i; }
    }
    return th;
  }
  // Largest 4-connected region above a threshold. Returns { mask, count, bbox, points[] } (points are its pixels' x,y).
  function largestRegion(img, th) {
    var w = img.w, h = img.h, lab = new Int32Array(w * h), cur = 0, best = { id: 0, count: 0 }, stack = [];
    for (var i = 0; i < w * h; i++) {
      if (lab[i] || img.data[i] <= th) continue;
      cur++; var count = 0; stack.push(i); lab[i] = cur;
      while (stack.length) {
        var p = stack.pop(); count++;
        var x = p % w, y = (p - x) / w;
        if (x > 0 && !lab[p - 1] && img.data[p - 1] > th) { lab[p - 1] = cur; stack.push(p - 1); }
        if (x < w - 1 && !lab[p + 1] && img.data[p + 1] > th) { lab[p + 1] = cur; stack.push(p + 1); }
        if (y > 0 && !lab[p - w] && img.data[p - w] > th) { lab[p - w] = cur; stack.push(p - w); }
        if (y < h - 1 && !lab[p + w] && img.data[p + w] > th) { lab[p + w] = cur; stack.push(p + w); }
      }
      if (count > best.count) best = { id: cur, count: count };
    }
    var mask = new Uint8Array(w * h), minx = w, miny = h, maxx = -1, maxy = -1;
    for (var j = 0; j < w * h; j++) if (lab[j] === best.id && best.id) {
      mask[j] = 1; var xx = j % w, yy = (j - xx) / w;
      if (xx < minx) minx = xx; if (xx > maxx) maxx = xx; if (yy < miny) miny = yy; if (yy > maxy) maxy = yy;
    }
    return { mask: mask, count: best.count, bbox: best.count ? { x: minx, y: miny, w: maxx - minx + 1, h: maxy - miny + 1 } : null };
  }
  // Corner estimate of a bright quadrilateral: the region pixels that are extreme along x+y and x-y.
  function quadFromMask(mask, w, h) {
    var tl = null, tr = null, br = null, bl = null, a, b;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      a = x + y; b = x - y;
      if (!tl || a < tl.s) tl = { x: x, y: y, s: a };
      if (!br || a > br.s) br = { x: x, y: y, s: a };
      if (!tr || b > tr.s) tr = { x: x, y: y, s: b };
      if (!bl || b < bl.s) bl = { x: x, y: y, s: b };
    }
    if (!tl) return null;
    return [{ x: tl.x, y: tl.y }, { x: tr.x, y: tr.y }, { x: br.x, y: br.y }, { x: bl.x, y: bl.y }];
  }
  function quadArea(q) { var s = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; }
  // Find the bright screen area in a camera frame. Returns { quad, area, confidence } or null. The clinician confirms
  // the corners once per room; this only proposes them.
  function findScreen(img) {
    var w = img.w, h = img.h, th = otsu(img);
    var reg = largestRegion(img, th);
    // A lit region touching the frame edges is the room, not a screen.
    var regOk = reg.count >= w * h * 0.04 && edgeCount(reg.mask, w, h) <= (w + h) * 0.25;
    if (regOk) {
      var q = quadFromMask(reg.mask, w, h), area = q ? quadArea(q) : 0, fill = reg.count / Math.max(1, area);
      // A lit region that fills its own corners is the whole screen (a bright picture edge to edge).
      if (q && fill >= 0.85 && fill <= 1.08) return { quad: q, area: area, threshold: th, kind: "lit", confidence: round(clamp01((fill - 0.6) / 0.35) * clamp01(area / (w * h * 0.15)), 3) };
    }
    // Otherwise the picture (round or octagonal) sits on a black screen. Its diagonal extremes would be a square INSIDE
    // the picture and cut it, so find the black panel instead: the part of the frame the room cannot reach.
    var panel = darkPanel(img);
    if (panel) return panel;
    if (!regOk) return null;
    // Room too dark to see the panel edge: a box that holds the whole picture with a margin, never one inside it.
    var b = reg.bbox, mx = b.w * 0.06, my = b.h * 0.06;
    var x0 = Math.max(0, b.x - mx), y0 = Math.max(0, b.y - my), x1 = Math.min(w - 1, b.x + b.w - 1 + mx), y1 = Math.min(h - 1, b.y + b.h - 1 + my);
    var bq = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    return { quad: bq, area: quadArea(bq), threshold: th, kind: "picture-box", confidence: 0.55 };
  }
  function edgeCount(mask, w, h) {
    var e = 0, x, y;
    for (x = 0; x < w; x++) { if (mask[x]) e++; if (mask[(h - 1) * w + x]) e++; }
    for (y = 0; y < h; y++) { if (mask[y * w]) e++; if (mask[y * w + w - 1]) e++; }
    return e;
  }
  // The room is everything joined to the frame edge that is clearly brighter than a black screen. The largest part it
  // cannot reach is the screen (black panel plus the picture on it, however bright or dark the picture is). Null when
  // the room is too dark to tell apart, the shape is not a screen, or nothing is shown on it.
  function darkPanel(img) {
    var w = img.w, h = img.h, d = img.data, n = w * h, ring = [], x, y, i, bw = Math.max(1, Math.round(Math.min(w, h) * 0.04));
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (x < bw || y < bw || x >= w - bw || y >= h - bw) ring.push(d[y * w + x]);
    ring.sort(function (a, b) { return a - b; });
    var room = ring[ring.length >> 1]; if (room < 25) return null;
    var t2 = room * 0.6, R = new Uint8Array(n), st = [];
    function seed(j) { if (!R[j] && d[j] > t2) { R[j] = 1; st.push(j); } }
    for (x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
    while (st.length) {
      var p = st.pop(); x = p % w; y = (p - x) / w;
      if (x > 0) seed(p - 1); if (x < w - 1) seed(p + 1); if (y > 0) seed(p - w); if (y < h - 1) seed(p + w);
    }
    // largest part the room did not reach
    var lab = new Int32Array(n), cur = 0, best = 0, bestN = 0;
    for (i = 0; i < n; i++) {
      if (R[i] || lab[i]) continue;
      cur++; var cnt = 0; st.push(i); lab[i] = cur;
      while (st.length) {
        var q0 = st.pop(); cnt++; x = q0 % w; y = (q0 - x) / w;
        var nb = [x > 0 ? q0 - 1 : -1, x < w - 1 ? q0 + 1 : -1, y > 0 ? q0 - w : -1, y < h - 1 ? q0 + w : -1];
        for (var k = 0; k < 4; k++) { var j = nb[k]; if (j >= 0 && !R[j] && !lab[j]) { lab[j] = cur; st.push(j); } }
      }
      if (cnt > bestN) { bestN = cnt; best = cur; }
    }
    if (!best || bestN < n * 0.06) return null;
    var m = new Uint8Array(n), lit = 0;
    for (i = 0; i < n; i++) if (lab[i] === best) { m[i] = 1; if (d[i] > t2) lit++; }
    if (edgeCount(m, w, h) > (w + h) * 0.1 || lit < bestN * 0.05) return null;
    var q = quadFromMask(m, w, h); if (!q) return null;
    var span = 0;   // rows counted edge to edge, so dim parts of the picture are not holes
    for (y = 0; y < h; y++) { var a = -1, b = -1; for (x = 0; x < w; x++) if (m[y * w + x]) { if (a < 0) a = x; b = x; } if (a >= 0) span += b - a + 1; }
    var area = quadArea(q), fill = span / Math.max(1, area);
    if (fill < 0.85 || fill > 1.1) return null;
    return { quad: q, area: area, threshold: t2, kind: "panel", confidence: round(clamp01((fill - 0.6) / 0.35) * clamp01(area / (w * h * 0.15)), 3) };
  }
  // Endoscope images sit inside a dark mask on the monitor. Find the lit field in an already-flattened image.
  function findField(img) {
    var th = Math.max(18, Math.min(60, otsu(img) * 0.5));
    var reg = largestRegion(img, th);
    if (!reg.count) return null;
    return { bbox: reg.bbox, mask: reg.mask, fill: round(reg.count / (img.w * img.h), 3) };
  }

  /* ---------------- perspective (homography) ---------------- */
  // Solve the 3x3 homography H with dst = H * src for four point pairs (direct linear transform, h33 = 1).
  function homography(src, dst) {
    var A = [], B = [], i;
    for (i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    var h = solve(A, B);
    if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  function solve(A, B) {
    var n = B.length, M = A.map(function (r, i) { return r.concat([B[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[piv][i])) piv = j;
      if (Math.abs(M[piv][i]) < 1e-12) return null;
      var t = M[i]; M[i] = M[piv]; M[piv] = t;
      for (j = 0; j < n; j++) if (j !== i) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    return M.map(function (r, idx) { return r[n] / r[idx]; });
  }
  function applyH(H, x, y) { var w = H[6] * x + H[7] * y + H[8]; return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w }; }
  function invert3(m) {
    var a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    var A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  // Flatten a quad of an RGBA (channels=4) or luma (channels=1) image into an outW x outH rectangle (bilinear).
  function warp(src, sw, sh, quad, outW, outH, channels) {
    channels = channels || 4;
    var H = homography([{ x: 0, y: 0 }, { x: outW - 1, y: 0 }, { x: outW - 1, y: outH - 1 }, { x: 0, y: outH - 1 }], quad);
    if (!H) return null;
    var out = new Uint8ClampedArray(outW * outH * channels);
    for (var y = 0; y < outH; y++) for (var x = 0; x < outW; x++) {
      var p = applyH(H, x, y), fx = p.x, fy = p.y;
      if (fx < 0 || fy < 0 || fx > sw - 1 || fy > sh - 1) continue;
      var x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      for (var c = 0; c < channels; c++) {
        var v00 = src[(y0 * sw + x0) * channels + c], v10 = src[(y0 * sw + x1) * channels + c], v01 = src[(y1 * sw + x0) * channels + c], v11 = src[(y1 * sw + x1) * channels + c];
        out[(y * outW + x) * channels + c] = (v00 * (1 - ax) + v10 * ax) * (1 - ay) + (v01 * (1 - ax) + v11 * ax) * ay;
      }
    }
    return out;
  }
  // Output size that keeps the screen's own shape (average of opposite edges).
  function quadSize(q, maxW) {
    function d(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
    var w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
    var k = maxW && w > maxW ? maxW / w : 1;
    return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
  }

  /* ---------------- flicker reduction ---------------- */
  // Average a short burst of already-aligned frames (same size). Moving content shows as a large difference and is
  // refused (the original frame is kept) so no detail is smeared. The result records what was done.
  function temporalAverage(frames, opts) {
    opts = opts || {};
    if (!frames || frames.length < 2) return { data: frames && frames[0] ? frames[0].data : null, used: frames ? frames.length : 0, applied: false, reason: "one frame" };
    var n = frames[0].data.length, maxDiff = opts.maxDiff == null ? 12 : opts.maxDiff, ok = [frames[0]];
    for (var i = 1; i < frames.length; i++) {
      var d = 0, cnt = 0;
      for (var j = 0; j < n; j += 16) { d += Math.abs(frames[i].data[j] - frames[0].data[j]); cnt++; }
      if (cnt && d / cnt <= maxDiff) ok.push(frames[i]);
    }
    if (ok.length < 2) return { data: frames[0].data, used: 1, applied: false, reason: "the view moved between frames" };
    var out = new Uint8ClampedArray(n);
    for (var k = 0; k < n; k++) { var s = 0; for (var m = 0; m < ok.length; m++) s += ok[m].data[k]; out[k] = s / ok.length; }
    return { data: out, used: ok.length, applied: true, reason: "" };
  }
  // Exposure advice for a phone camera filming a monitor: a shutter time that is a whole number of mains half-cycles
  // avoids rolling bands. Advice only; the camera code decides what the hardware accepts.
  function shutterFor(mainsHz) {
    var hz = mainsHz === 60 ? 60 : 50;
    return { mainsHz: hz, preferred: [1 / hz, 1 / (2 * hz)], note: "Lock focus, exposure and white balance after framing the monitor." };
  }

  var API = {
    Clock: Clock, linearMap: linearMap, Ring: Ring, scenes: scenes, hamming64: hamming64, qualityScore: qualityScore, choose: choose, MIN_QUALITY: MIN_QUALITY,
    lumaFromRGBA: lumaFromRGBA, stats: stats, laplacianVar: laplacianVar, glareFrac: glareFrac, darkFrac: darkFrac, dhash: dhash, meanAbsDiff: meanAbsDiff,
    bandingScore: bandingScore, fieldMask: fieldMask, assess: assess, otsu: otsu, largestRegion: largestRegion, quadFromMask: quadFromMask, quadArea: quadArea, findScreen: findScreen,
    findField: findField, homography: homography, applyH: applyH, invert3: invert3, warp: warp, quadSize: quadSize, temporalAverage: temporalAverage, shutterFor: shutterFor
  };
  G.ENDOREPORT_SYNC = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
