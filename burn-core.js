/* burn-core.js: the painted burn chart (window.BURN_CORE). Pure; test/burn-paint.test.mjs. A front and a back body are drawn as simple shapes on a
 * grid; every cell belongs to one Lund and Browder region. Painting gives the percent of each REGION that is burned; the percent of the body and
 * the fluid sum stay in the app's lund_browder calculator (calculators.js), so there is one place for both. */
(function (G) {
  "use strict";
  var W = 200, H = 440, IDS = ["", "head", "neck", "atrunk", "ptrunk", "rbut", "lbut", "gen", "rua", "lua", "rfa", "lfa", "rhand", "lhand", "rthigh", "lthigh", "rleg", "lleg", "rfoot", "lfoot"];
  /* half a body: [region, points] for the side x > 100; the other half is its mirror. Front view: the patient's LEFT is on the right of the picture. */
  function ell(cx, cy, rx, ry) { return function (x, y) { var a = (x - cx) / rx, b = (y - cy) / ry; return a * a + b * b <= 1; }; }
  function poly(p) { return function (x, y) { var c = false, i, j; for (i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }; }
  var TRUNK = [[100, 78], [112, 78], [138, 88], [142, 110], [134, 150], [136, 196], [140, 214], [100, 214]], ARM = [[139, 90], [152, 98], [160, 130], [166, 158], [150, 164], [143, 130]], FORE = [[150, 165], [166, 159], [176, 196], [180, 216], [167, 220], [158, 196]], HAND = [[167, 221], [180, 217], [188, 236], [184, 252], [172, 250], [167, 236]];
  var THIGH = [[102, 215], [140, 215], [140, 260], [132, 306], [110, 306], [103, 250]], LEG = [[110, 307], [132, 307], [133, 340], [125, 396], [111, 396], [108, 340]], FOOT = [[111, 397], [125, 397], [136, 414], [132, 422], [110, 420]];
  var GEN = poly([[100, 206], [109, 206], [106, 226], [100, 228]]), BUT = poly([[100, 186], [136, 186], [140, 222], [101, 222]]);
  function shapes(back) {
    var mid = [["head", ell(100, 38, 22, 28)], ["neck", poly([[88, 60], [112, 60], [113, 79], [87, 79]])]], l = [];
    if (!back) l.push(["gen", GEN]); else l.push(["but", BUT]); l.push([back ? "ptrunk" : "atrunk", poly(TRUNK)], ["ua", poly(ARM)], ["fa", poly(FORE)], ["hand", poly(HAND)], ["thigh", poly(THIGH)], ["leg", poly(LEG)], ["foot", poly(FOOT)]); return { mid: mid, side: l };
  }
  function map(back) {
    var m = new Uint8Array(W * H), S = shapes(back), x, y, i; for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var id = 0; for (i = 0; i < S.mid.length && !id; i++) if (S.mid[i][1](x + 0.5, y + 0.5)) id = IDS.indexOf(S.mid[i][0]);
      var right = x + 0.5 >= 100, mx = right ? x + 0.5 : 200 - x - 0.5, left = back ? !right : right; for (i = 0; i < S.side.length && !id; i++) if (S.side[i][1](mx, y + 0.5)) { var n = S.side[i][0], k = IDS.indexOf(n); id = k > 0 ? k : IDS.indexOf((left ? "l" : "r") + n); } m[y * W + x] = id; } return m;
  }
  var DEPTHS = [
    { id: 1, key: "superficial", en: "Superficial (redness only)", hi: "ऊपरी (केवल लाली)", how: { en: "Dry, red, blanches easily, no blister. Painted but not counted.", hi: "सूखा, लाल, दबाने पर सफ़ेद, फफोला नहीं। रंगा जाता है पर गिना नहीं जाता।" }, color: "#e8a0a0", count: false },
    { id: 2, key: "sup-partial", en: "Superficial partial", hi: "ऊपरी आंशिक", how: { en: "Moist, red, blanches, blisters, very painful.", hi: "गीला, लाल, दबाने पर सफ़ेद, फफोले, बहुत दर्द।" }, color: "#e2574c", count: true },
    { id: 3, key: "deep-partial", en: "Deep partial", hi: "गहरा आंशिक", how: { en: "Drier and paler, blanches less, less pain.", hi: "कम गीला, फीका, दबाने पर कम सफ़ेद, कम दर्द।" }, color: "#a8661f", count: true },
    { id: 4, key: "full", en: "Full thickness", hi: "पूरी मोटाई", how: { en: "Dry, leathery, any colour, no pinprick feeling.", hi: "सूखा, चमड़े जैसा, कोई भी रंग, चुभन महसूस नहीं।" }, color: "#4a4a58", count: true }
  ];
  var REF = { label: "American Burn Association, Guidelines for Burn Patient Referral: superficial burns are not counted in the burned area", url: "https://ameriburn.org/resources/burnreferral/" };
  /* paint: arrays of depth per cell for front and back. Gives percent of each region at the wanted depths. */
  function percents(maps, paint, depths) {
    var all = {}, hit = {}, s, i; for (s = 0; s < 2; s++) for (i = 0; i < W * H; i++) { var id = maps[s][i]; if (!id) continue; id = IDS[id]; all[id] = (all[id] || 0) + 1; if (depths.indexOf(paint[s][i]) >= 0) hit[id] = (hit[id] || 0) + 1; }
    var o = {}; Object.keys(all).forEach(function (k) { o[k] = Math.round((hit[k] || 0) / all[k] * 100); if (hit[k] && !o[k]) o[k] = 1; }); return o;
  }
  function brush(map_, paint, x, y, r, depth) { var n = 0, i, j; for (j = Math.max(0, Math.floor(y - r)); j <= Math.min(H - 1, y + r); j++) for (i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) if ((i - x) * (i - x) + (j - y) * (j - y) <= r * r && map_[j * W + i]) { if (paint[j * W + i] !== depth) n++; paint[j * W + i] = depth; } return n; }
  function region(maps, side, x, y) { return IDS[maps[side][Math.floor(y) * W + Math.floor(x)] || 0]; }
  function fill(maps, paint, id, depth, side) { var k = IDS.indexOf(id), s, i; for (s = 0; s < 2; s++) if (side == null || side === s) for (i = 0; i < W * H; i++) if (maps[s][i] === k) paint[s][i] = depth; }
  var API = { W: W, H: H, IDS: IDS.slice(1), map: map, percents: percents, brush: brush, region: region, fill: fill, DEPTHS: DEPTHS, REF: REF };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.BURN_CORE = API;
})(typeof window !== "undefined" ? window : this);
