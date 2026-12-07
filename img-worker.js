/* FASTUP 3.6: camera photo downscale + re-encode off the main thread (flag smd_fastup_imgworker, default ON).
 * A 12 MP photo decoded and drawn on the main thread blocked it ~300 ms at 4x CPU; here it blocks nothing.
 * Same steps as the callers' canvas code: decode (EXIF orientation applied, as an <img> does), draw scaled onto a
 * canvas (white ground for JPEG when asked), encode. The re-encode drops EXIF/GPS, as before.
 * Message in:  { id, src: Blob | data-URL string, maxEdge, quality, type: "jpeg"|"png", white, smooth, maxBytes, fit: "legacy"|"none" }
 * Message out: { id, ok: true, dataUrl, w, h, srcW, srcH, quality } or { id, ok: false, err }
 * fit "legacy" is icu.js/medlist.js's byte loop: up to 6 rounds of quality -0.12; under 0.4, shrink by 0.85 and
 * restart at 0.6; never below quality 0.35. Called through SMD_IMG.fast() (img-compress.js); any failure there
 * falls back to the caller's own main-thread code. */
(function () {
  "use strict";
  function bytes(u) { return Math.ceil((u.length - (u.indexOf(",") + 1)) * 3 / 4); }
  function toDataUrl(blob) {
    if (typeof FileReaderSync !== "undefined") return Promise.resolve(new FileReaderSync().readAsDataURL(blob));
    return blob.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf), s = "", CH = 0x8000;
      for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
      return "data:" + blob.type + ";base64," + btoa(s);
    });
  }
  function run(m) {
    var srcP = typeof m.src === "string" ? fetch(m.src).then(function (r) { return r.blob(); }) : Promise.resolve(m.src);
    return srcP.then(function (blob) { return createImageBitmap(blob, { imageOrientation: "from-image" }); }).then(function (bmp) {
      var srcW = bmp.width, srcH = bmp.height;
      if (!srcW || !srcH) throw new Error("bad_image");
      var scale = Math.min(1, m.maxEdge / Math.max(srcW, srcH));
      var cw = Math.max(1, Math.round(srcW * scale)), ch = Math.max(1, Math.round(srcH * scale));
      var cv = new OffscreenCanvas(cw, ch), ctx = cv.getContext("2d");
      var png = m.type === "png", mime = png ? "image/png" : "image/jpeg";
      function paint() {
        cv.width = cw; cv.height = ch; ctx = cv.getContext("2d");
        if (m.white && !png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch); }
        // an <img> drawn on the main thread is resampled like "medium" smoothing; an ImageBitmap like the default
        if (m.smooth) ctx.imageSmoothingQuality = m.smooth;
        ctx.drawImage(bmp, 0, 0, cw, ch);
      }
      function enc(q) { return cv.convertToBlob(png ? { type: mime } : { type: mime, quality: q }).then(toDataUrl); }
      paint();
      var q = m.quality;
      return enc(q).then(function (out) {
        if (m.fit !== "legacy" || png) return { out: out, q: q };
        var guard = 0;
        function loop(out) {
          if (!(bytes(out) > m.maxBytes && guard++ < 6)) return { out: out, q: Math.max(0.35, q) };
          q -= 0.12;
          if (q < 0.4) { cw = Math.round(cw * 0.85); ch = Math.round(ch * 0.85); paint(); q = 0.6; }
          return enc(Math.max(0.35, q)).then(loop);
        }
        return loop(out);
      }).then(function (r) {
        try { bmp.close(); } catch (e) {}
        return { ok: true, dataUrl: r.out, w: cw, h: ch, srcW: srcW, srcH: srcH, quality: r.q };
      });
    });
  }
  self.onmessage = function (ev) {
    var m = ev.data || {};
    run(m).then(function (r) { r.id = m.id; self.postMessage(r); },
      function (e) { self.postMessage({ id: m.id, ok: false, err: String((e && e.message) || e) }); });
  };
})();
