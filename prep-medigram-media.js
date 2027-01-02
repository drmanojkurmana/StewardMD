/* PrepReels media: the cleared CliniX teaching videos, played inline by YouTube's own player. window.PREP_MG_MEDIA. ES5.
   The app runs on capacitor://localhost, an origin YouTube's player rejects ("Error 153: Video player configuration
   error"). So, exactly like CliniX (clinix-screens.js YT_SHIM), the card iframes our https shim _site/yt.html, which
   embeds the official player and only plays its allow-list; autoplay=1 makes the shim start it at once. The video
   list is clinix/media/manifest.json (embeddable, cleared, oEmbed-verified). No scraping, no download, no rehost. One live player; released on scroll-away/background. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);
  var SHIM = "https://stewardmd.in/_site/yt";

  function validVideoId(id) { return typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id); }
  function shimUrl(videoId) { return validVideoId(videoId) ? SHIM + "?v=" + videoId + "&autoplay=1" : null; }
  // Cards from the CliniX media manifest: only cleared, embeddable videos with a valid id, one per id.
  function videosFrom(manifest) {
    var m = (manifest && manifest.media) || {}, seen = {}, out = [];
    Object.keys(m).forEach(function (k) {
      var x = m[k];
      if (!x || x.kind !== "embed" || x.embeddable !== true || x.cleared !== true || !validVideoId(x.videoId) || seen[x.videoId]) return;
      seen[x.videoId] = 1;
      out.push({ kind: "video", videoId: x.videoId, title: String(x.title || x.caption || "Teaching video"), caption: String(x.caption || ""), by: String(x.attribution || "") });
    });
    return out;
  }

  var PURE = { validVideoId: validVideoId, shimUrl: shimUrl, videosFrom: videosFrom, SHIM: SHIM };
  if (NODE) { module.exports = PURE; return; }

  /* ================= browser ================= */
  /* One live player, inside the app (never a hand-off to the YouTube app or site). It autoplays when its card arrives
     and is removed when the card leaves, so nothing plays off screen. */
  var live = null, onState = null;   // live = { holder, iframe, videoId, state, muted }
  // The shim reports { smdYt, v, state, muted } (YouTube states: 1 playing, 2 paused, 3 buffering, 0 ended).
  try { G.addEventListener("message", function (e) {
    var d = e && e.data;
    // First word from the shim ({ clinixYt, v, shim: "loaded" }): the page is there, so the frame may be shown.
    if (live && d && d.clinixYt === true && d.v === live.videoId && e.source === live.iframe.contentWindow) arrived();
    if (!live || !d || d.smdYt !== true || d.v !== live.videoId || e.source !== live.iframe.contentWindow) return;
    live.state = d.state; live.muted = !!d.muted;
    if (onState) try { onState(live); } catch (x) {}
  }); } catch (e) {}
  function command(cmd, by) {
    if (!live || !live.iframe.contentWindow) return false;
    try { live.iframe.contentWindow.postMessage({ smdCmd: cmd, by: by || 0 }, "https://stewardmd.in"); return true; } catch (e) { return false; }
  }
  /* Until the shim reports in, the frame stays invisible over its poster: an empty frame paints solid white on a dark
     screen (owner screenshot, iPad 2027-01-01). No report in 12 s: say so, and a tap tries again. */
  function arrived() { G.clearTimeout(live.wait); live.holder.classList.remove("wait"); }
  function failed() {
    if (!live) return;
    var h = live.holder, n = G.document.createElement("span");
    release();
    n.className = "pn-mg-fail"; n.setAttribute("role", "status");
    n.textContent = "The video did not load. Check your connection, then tap to try again.";
    h.appendChild(n);
  }
  function release() {
    if (!live) return;
    G.clearTimeout(live.wait);
    try { live.holder.classList.remove("wait"); } catch (e) {}
    try { if (live.iframe.parentNode) live.iframe.parentNode.removeChild(live.iframe); } catch (e) {}
    try { live.holder.classList.remove("on"); } catch (e) {}
    live = null;
  }
  /* The iPad layout zooms the page (html zoom 1.15, smd-refined). WebKit then lays the player's page out wider than the
     box it is drawn in, so the right of every video was cut off (owner screenshots 2026-11-17). The frame undoes the
     zoom (zoom 1/z) and is sized in px, so inside and outside agree on every device. fit() re-runs on resize. */
  function effZoom(el) {
    try { if (el.currentCSSZoom) return el.currentCSSZoom; } catch (e) {}
    var z = 1;
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) { var v = parseFloat(G.getComputedStyle(n).zoom); if (v > 0) z *= v; }
    return z;
  }
  function fit() {
    if (!live) return;
    var h = live.holder, f = live.iframe, z = effZoom(h);
    if (Math.abs(z - 1) < 0.01) { f.style.zoom = ""; f.style.width = ""; f.style.height = ""; return; }
    f.style.zoom = String(1 / z);
    f.style.width = h.clientWidth * z + "px";
    f.style.height = h.clientHeight * z + "px";
  }
  try { G.addEventListener("resize", function () { fit(); }); G.addEventListener("orientationchange", function () { G.setTimeout(fit, 300); }); } catch (e) {}
  function mount(holder, videoId, title) {
    if (live && live.holder === holder) return;
    release();
    var url = shimUrl(videoId);
    if (!holder || !url) return;
    var f = G.document.createElement("iframe");
    f.src = url;
    f.title = title || "Teaching video";
    f.setAttribute("allow", "autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen");
    f.setAttribute("allowfullscreen", "");
    var old = holder.querySelector && holder.querySelector(".pn-mg-fail");
    if (old) holder.removeChild(old);
    holder.classList.add("on"); holder.classList.add("wait");
    live = { holder: holder, iframe: f, videoId: videoId, state: -1, muted: false, wait: G.setTimeout(failed, 12000) };
    holder.appendChild(f);
    fit();
  }
  try {
    G.document.addEventListener("visibilitychange", function () { if (G.document.visibilityState === "hidden") release(); });
    G.addEventListener("pagehide", release);
  } catch (e) {}
  G.PREP_MG_MEDIA = { validVideoId: validVideoId, shimUrl: shimUrl, videosFrom: videosFrom, mount: mount, release: release, command: command, fit: fit, current: function () { return live; }, onState: function (fn) { onState = fn; }, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
