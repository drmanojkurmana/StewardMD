/* screen-scale.js: real size on this screen (window.SMD_SCALE). A bank or ID card (ISO/IEC 7810 ID-1: 85.60 by 53.98 mm) is held on the
 * glass and a box is matched to it. Kept for this device only. The app shrinks some phones to 95%, so every number here is a DRAWN size:
 * drawn px = style px x the zoom of every parent. Without a match there is no real size, and callers must show none. */
(function (G) {
  "use strict";
  var KEY = "smd_screen_scale", W = 85.60, H = 53.98;
  function screenId() { var s = G.screen || {}, a = [s.width || 0, s.height || 0].sort(function (x, y) { return x - y; }); return a.join("x") + "@" + (G.devicePixelRatio || 1); }
  /* zoom of an element and its parents, times pinch zoom */
  function drawn(el) {
    var z = 1, e = el, v; for (; e && e.nodeType === 1; e = e.parentElement) { v = parseFloat(G.getComputedStyle(e).zoom); if (v > 0) z *= v; }
    return z * (G.visualViewport && G.visualViewport.scale || 1);
  }
  function read() { try { var r = JSON.parse(G.localStorage.getItem(KEY) || "null"); return r && r.ppm > 2 && r.ppm < 20 && r.screen === screenId() ? r : null; } catch (e) { return null; } }
  function save(ppm) { try { G.localStorage.setItem(KEY, JSON.stringify({ ppm: ppm, screen: screenId(), at: new Date().toISOString().slice(0, 10) })); } catch (e) {} }
  function ppm() { var r = read(); return r ? r.ppm : null; }
  /* style px that draw as mm millimetres inside el; null before the match */
  function px(mm, el) { var p = ppm(); return p == null ? null : mm * p / drawn(el); }
  /* millimetres of a style length inside el */
  function mm(stylePx, el) { var p = ppm(); return p == null ? null : stylePx * drawn(el) / p; }
  function clear() { try { G.localStorage.removeItem(KEY); } catch (e) {} }
  var TX = { en: ["Match this box to a bank card", "Hold any bank or ID card flat on the screen. Move the slider until the box is exactly as wide as the {side} side of the card.", "short", "long", "Smaller", "Bigger", "It matches", "Box width"], hi: ["इस डिब्बे को बैंक कार्ड से मिलाएं", "कोई भी बैंक या ID कार्ड स्क्रीन पर सीधा रखें। स्लाइडर तब तक खिसकाएं जब डिब्बा कार्ड की {side} तरफ़ जितना चौड़ा हो जाए।", "छोटी", "लंबी", "छोटा", "बड़ा", "मिल गया", "डिब्बे की चौड़ाई"] };
  /* draws the match step inside box; done() after "It matches" */
  function calibrate(box, done, lang) {
    var t = TX[lang === "hi" ? "hi" : "en"], z = drawn(box), room = box.clientWidth, long_ = room * z > W * 6.6, side = long_ ? W : H, was = ppm(), w = Math.min(room - 4, side * (was || 6.2) / z);
    box.innerHTML = '<div class="smd-scale"><h2 style="font-size:20px;margin:0 0 6px">' + t[0] + '</h2><p style="font-size:16px;line-height:1.45;margin:0 0 14px">' + t[1].replace("{side}", long_ ? t[3] : t[2]) + '</p><div data-sc="box" style="height:150px;border:0;background:#0a7a6c;border-radius:0;box-sizing:border-box;margin:0 auto 14px"></div><div style="display:flex;gap:10px;align-items:center"><button type="button" data-sc="-" aria-label="' + t[4] + '" style="min-width:52px;min-height:52px;font-size:24px">-</button><input data-sc="r" type="range" step="0.25" aria-label="' + t[7] + '" style="flex:1;min-height:48px"><button type="button" data-sc="+" aria-label="' + t[5] + '" style="min-width:52px;min-height:52px;font-size:24px">+</button></div><button type="button" class="sp-btn pri sp-wide b wide" data-sc="ok" style="min-height:52px;width:100%;margin-top:14px;font-size:17px">' + t[6] + "</button></div>";
    var q = function (k) { return box.querySelector('[data-sc="' + k + '"]'); }, b = q("box"), r = q("r");
    r.min = Math.round(side * 3.5 / z); r.max = Math.floor(Math.min(room, side * 9 / z)); 
    function show() { w = Math.max(+r.min, Math.min(+r.max, w)); b.style.width = w + "px"; r.value = w; }
    r.oninput = function () { w = +r.value; b.style.width = w + "px"; }; q("-").onclick = function () { w -= 0.5; show(); }; q("+").onclick = function () { w += 0.5; show(); };
    q("ok").onclick = function () { save(w * z / side); if (done) done(ppm()); }; show();
  }
  G.SMD_SCALE = { ppm: ppm, px: px, mm: mm, drawn: drawn, calibrate: calibrate, save: save, clear: clear, CARD: [W, H], _screen: screenId };
})(window);
