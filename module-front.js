/* The module just opened is the one in front. ES5. window.SMD_FRONT.
 * Every module overlay has its own fixed z-index (PrepNucleus 885, Tokos 880, Antibiogram 950, Drugs 1000), so one opened
 * from MaiK while another was open landed behind it (owner 2026-12-25). When a module opens under another, the covering one
 * is hidden, not closed: its state (a running question set) stays, and it returns when the new one closes.
 * A live Code Blue is never hidden. Off switch: localStorage smd_front = "0". */
(function (G) {
  "use strict";
  var D = G.document;
  var IDS = ["smdPrep", "smdOphthalmos", "smdTokos", "smdNarke", "smdNeuron", "smdOtos", "smdEndolab", "smdAtlas", "clinixRoot", "kardioxRoot", "surgxRoot",
    "abgOverlay", "mcOverlay", "dbOverlay", "sbrefOverlay", "researchMD", "smdQueue", "icuRoot", "cblRoot", "ghisPanel",
    // Owner 2027-01-02 ("boxes that open behind another page"): every other full screen tool, so none can open behind one.
    "abxWizard", "dxOverlay", "miOverlay", "doseCalc", "adultRef", "neoHub", "insulinRoot", "eceOverlay", "icdOverlay", "gsOverlay", "smdKit", "smdDocs", "smdReview", "smdShare",
    "amRoot", "smdPsyche", "smdOsteon", "smdOncoHome", "smdOncoTree", "smdOncoStaging", "thorexRoot", "sknxRoot", "fundxRoot", "cmeRoot", "pglogRoot", "smdAcc", "smdRecentOv",
    "usPanel", "maikSheet", "myCasesPanel", "smdFollowCare"];
  var KEEP = { cblRoot: 1 };
  var ROUTE = { prep: "smdPrep", ophthalmos: "smdOphthalmos", tokos: "smdTokos", narke: "smdNarke", neuron: "smdNeuron", otos: "smdOtos", endolab: "smdEndolab", atlas: "smdAtlas", clinix: "clinixRoot",
    kxlearn: "kardioxRoot", surgx: "surgxRoot", antibiogram: "abgOverlay", calculators: "mcOverlay", drugs: "dbOverlay", drugmenu: "dbOverlay", guidelines: "sbrefOverlay", research: "researchMD", queue: "smdQueue", icu: "icuRoot", codeblue: "cblRoot", ward: "ghisPanel",
    syndromes: "sbrefOverlay", interactions: "miOverlay", dosecalc: "doseCalc", adultref: "adultRef", neo: "neoHub", insulin: "insulinRoot", electrolytes: "eceOverlay", icdsearch: "icdOverlay", govschemes: "gsOverlay",
    speckit: "smdKit", docs: "smdDocs", review: "smdReview", kxinbox: "smdShare", anatomotion: "amRoot", psyche: "smdPsyche", osteon: "smdOsteon", oncohome: "smdOncoHome", oncotree: "smdOncoTree", cme: "cmeRoot", pglog: "pglogRoot",
    search: "usPanel", askai: "maikSheet", dictate: "maikSheet", cases: "myCasesPanel", followcare: "smdFollowCare", maitri: "smdFollowCare", acctools: "smdAcc", staging: "smdOncoStaging" };
  // An attribute, not a class: the Drugs screen rewrites its own className while it loads.
  var MARK = "data-smd-behind", owner = {}, seen = [], was = {}, t1 = 0, t2 = 0, asked = "", till = 0, tapped = "", sheetTill = 0;
  /* cover(y, open, z) -> the ids that sit above y. open: ids in document order; z: id -> z-index. Pure. */
  function cover(y, open, z) {
    var at = open.indexOf(y);
    return open.filter(function (x, i) { return x !== y && !KEEP[x] && (z[x] > z[y] || (z[x] === z[y] && i > at)); });
  }
  var API = { cover: cover, IDS: IDS, ROUTE: ROUTE };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (!D || !G.MutationObserver) return;
  try { if (G.localStorage.getItem("smd_front") === "0") return; } catch (e) {}

  function get(id) { return D.getElementById(id); }
  function shown(id) {
    var el = get(id); if (!el) return false;
    var c = G.getComputedStyle(el); if (c.display === "none" || parseFloat(c.opacity) < 0.05 || (c.visibility === "hidden" && !el.hasAttribute(MARK))) return false;
    var r = el.getBoundingClientRect(), w = G.innerWidth, h = G.innerHeight;
    return r.width > w * 0.5 && r.height > h * 0.5 && r.left < w * 0.5 && r.right > w * 0.5 && r.top < h * 0.5 && r.bottom > h * 0.5;
  }
  function open() {
    // Settings raises what it opens by itself; only something asked for from outside it (a notification, MaiK) needs it out of the way.
    return (owner.sbrSettings || asked && Date.now() < till && !(get(asked) && get(asked).closest("#sbrSettings")) ? IDS.concat("sbrSettings") : IDS).filter(shown).sort(function (a, b) { return get(a).compareDocumentPosition(get(b)) & 4 ? -1 : 1; });
  }
  function show(id) { delete owner[id]; var el = get(id); if (el) el.removeAttribute(MARK); }
  function bring(y, now) {
    show(y);
    var z = {}; now.forEach(function (x) { z[x] = parseInt(G.getComputedStyle(get(x)).zIndex, 10) || 0; });
    cover(y, now, z).forEach(function (x) { if (!owner[x]) { owner[x] = y; get(x).setAttribute(MARK, ""); } });
  }
  // The small menu sheet (Start case, Dosing, Drugs) is drawn under every module: while one that was asked for is up, they step aside.
  function sheetOn() { var s = get("hvSheet"); return !!(s && s.classList.contains("on")); }
  function scan() {
    var sh = get("hvSheet"); if (sh && was.hvSheet !== sh) { was.hvSheet = sh; ob.observe(sh, { attributes: true, attributeFilter: ["class"] }); }
    IDS.forEach(function (id) { var el = get(id); if (el && was[id] !== el) { was[id] = el; ob.observe(el, { attributes: true, attributeFilter: ["class", "style", "hidden"] }); } });
    var now = open(), fresh = now.filter(function (x) { return seen.indexOf(x) < 0 && x !== tapped; });
    seen = now; if (now.indexOf(tapped) >= 0) tapped = "";
    var up = sheetOn();
    if (up && Date.now() < sheetTill) now.forEach(function (x) { if (!KEEP[x] && !owner[x]) { owner[x] = "hvSheet"; get(x).setAttribute(MARK, ""); } });
    Object.keys(owner).forEach(function (x) { if (owner[x] === "hvSheet" ? up : false) return; if (now.indexOf(owner[x]) < 0 || now.indexOf(x) < 0) show(x); });
    // The chat closing can uncover the old module in the same moment the new one appears: the one asked for goes in front.
    if (asked && Date.now() < till) { if (now.indexOf(asked) >= 0) { bring(asked, now); till = Math.min(till, Date.now() + 1500); } }
    else if (fresh.length === 1) bring(fresh[0], now);
  }
  // Now, and again once an opening animation has settled.
  function later() {
    if (!t1) t1 = G.setTimeout(function () { t1 = 0; scan(); }, 60);
    G.clearTimeout(t2); t2 = G.setTimeout(scan, 450);
  }
  var ob = new G.MutationObserver(later);
  // The module just asked for. It may still be loading, or already open underneath, where nothing about it changes.
  function want(id) { asked = id; tapped = ""; till = Date.now() + 15000; later(); }
  API.want = want;
  G.SMD_FRONT = API;
  function start() {
    var s = D.createElement("style"); s.textContent = "[" + MARK + "],[" + MARK + "] *,body:has(>#maikSheet[" + MARK + "])>#maikScrim{visibility:hidden!important}"; D.head.appendChild(s);
    ob.observe(D.body, { childList: true });
    // A tap inside the module asked for: it is in front already, even if still sliding in, so what the tap opens goes above it
    // (the CliniX OSCE opened from Tokós stayed hidden behind it).
    D.addEventListener("click", function (e) { var el = asked && get(asked); if (el && el.contains(e.target)) { tapped = seen.indexOf(asked) < 0 ? asked : ""; asked = ""; } }, true);
    var route = G.SMD_openRoute;
    if (typeof route === "function") G.SMD_openRoute = function (act) { var r = route.apply(this, arguments); if (ROUTE[act]) want(ROUTE[act]); if (sheetOn() || !ROUTE[act]) { sheetTill = Date.now() + 1200; later(); } return r; };
    scan();
  }
  if (D.readyState === "complete") start(); else G.addEventListener("load", start);
})(typeof window !== "undefined" ? window : this);
