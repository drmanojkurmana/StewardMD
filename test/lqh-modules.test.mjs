// The melting content on other modules' home screens (lqh-modules.js on the engine's SMD_LIQUID.content).
// Owner 2026-12-16: "Ship it and add this to all supported modules", each screen exactly as it is at rest.
// node --test --experimental-test-module-mocks --experimental-sqlite test/lqh-modules.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const L = require("../liquid-header.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

/* ── a small fake page: boxes in page terms, the panel scrolls ─────────────────────────────────────────────────── */
function makePage() {
  const ALL = [];
  class El {
    constructor(tag, o = {}) {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.style = { setProperty(k, v) { this[k] = v; } };
      this.box = o.box || { x: 0, y: 0, w: 0, h: 0 }; this.css = Object.assign({ position: "static", top: "auto", backgroundColor: "rgba(0, 0, 0, 0)",
        backgroundImage: "none", display: "block", zIndex: "auto", borderTopLeftRadius: "0px" }, o.css || {});
      this.cls = new Set((o.cls || "").split(" ").filter(Boolean)); this.id = o.id || ""; this.scrollTop = 0; this.attrs = {};
      this.clientLeft = 0; this.clientTop = 0; this.scrollable = !!o.scrollable;
      const self = this;
      this.classList = { add: (c) => self.cls.add(c), remove: (c) => self.cls.delete(c), contains: (c) => self.cls.has(c), toggle: (c, on) => { if (on === undefined) on = !self.cls.has(c); on ? self.cls.add(c) : self.cls.delete(c); return on; } };
      ALL.push(this);
    }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === page.body; }
    get offsetHeight() { return this.css.display === "none" ? 0 : this.box.h; }
    get clientHeight() { return this.box.h; }
    get clientWidth() { return this.box.w; }
    get previousSibling() { const p = this.parentNode; if (!p) return null; const i = p.children.indexOf(this); return i > 0 ? p.children[i - 1] : null; }
    get nextSibling() { const p = this.parentNode; if (!p) return null; return p.children[p.children.indexOf(this) + 1] || null; }
    get className() { return [...this.cls].join(" "); }
    set className(v) { this.cls = new Set(String(v).split(" ").filter(Boolean)); }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...ks) { ks.forEach((k) => { k.parentNode = this; this.children.push(k); }); return this; }
    appendChild(k) { return this.append(k), k; }
    insertBefore(k, ref) { if (k.parentNode) k.parentNode.children.splice(k.parentNode.children.indexOf(k), 1); k.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; i < 0 ? this.children.push(k) : this.children.splice(i, 0, k); return k; }
    removeChild(k) { this.children.splice(this.children.indexOf(k), 1); k.parentNode = null; return k; }
    addEventListener() {} removeEventListener() {}
    matches(sel) { return sel.split(",").some((s) => { s = s.trim(); return s[0] === "#" ? this.id === s.slice(1) : s[0] === "." ? this.cls.has(s.slice(1)) : false; }); }
    querySelector(sel) { for (const k of this.children) { if (k.matches(sel)) return k; const f = k.querySelector(sel); if (f) return f; } return null; }
    // The scroll offset of every panel above this node moves it; a sticky node at top 0 holds its place.
    getBoundingClientRect() {
      let dy = 0, n = this.parentNode;
      const sticky = this.css.position === "sticky";
      while (n) { if (n.scrollable && !sticky) dy += n.scrollTop; n = n.parentNode; }
      const y = this.box.y - dy;
      // page.zoom: an engine that reports rects in zoomed px (the Display setting) while layout px stay as they are.
      const z = page.zoom || 1;
      return { left: this.box.x * z, top: y * z, width: this.box.w * z, height: this.box.h * z, right: (this.box.x + this.box.w) * z, bottom: (y + this.box.h) * z };
    }
  }
  const page = { body: new El("body", { box: { x: 0, y: 0, w: 390, h: 844 } }), El };
  page.body.css.position = "relative";
  page.document = { body: page.body, readyState: "complete", createElement: (t) => new El(t), querySelector: (s) => page.body.querySelector(s),
    addEventListener() {} };
  return page;
}

function loadEngine(page, { reduced = true } = {}) {
  const win = { document: page.document, localStorage: { getItem: () => null }, getComputedStyle: (el) => el.css,
    matchMedia: () => ({ matches: reduced, addEventListener() {} }), requestAnimationFrame: (f) => (f(0), 1), cancelAnimationFrame() {},
    setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, removeEventListener() {},
    MutationObserver: class { observe() {} disconnect() {} }, performance: { now: () => 0 } };
  win.window = win;
  vm.runInNewContext(read("liquid-header.js"), win);
  vm.runInNewContext(read("lqh-modules.js"), win);
  return win;
}

// A KardiQ X-like screen: an overlay, a panel under the status bar, a sticky header, then a wrapper of cards.
function kardiqScreen(page) {
  const { El } = page;
  const root = new El("div", { id: "kardioxRoot", box: { x: 0, y: 0, w: 390, h: 844 }, css: { position: "fixed" } });
  const sc = new El("div", { id: "kxScroll", box: { x: 0, y: 0, w: 390, h: 844 }, scrollable: true });
  const head = new El("header", { cls: "kx-land-head", box: { x: 0, y: 0, w: 390, h: 100 }, css: { position: "sticky", top: "0px", backgroundColor: "rgb(255, 255, 255)" } });
  const land = new El("div", { cls: "kx-landing", box: { x: 0, y: 100, w: 390, h: 900 } });
  const cta = new El("div", { cls: "kx-cta", box: { x: 16, y: 116, w: 358, h: 180 }, css: { backgroundColor: "rgb(19, 30, 40)", borderTopLeftRadius: "18px" } });
  const tiles = new El("div", { cls: "kx-grid", box: { x: 16, y: 312, w: 358, h: 300 } });
  const t1 = new El("div", { box: { x: 16, y: 312, w: 171, h: 140 }, css: { backgroundColor: "rgb(250, 250, 250)" } });
  const t2 = new El("div", { box: { x: 203, y: 312, w: 171, h: 140 }, css: { backgroundColor: "rgb(250, 250, 250)" } });
  const words = new El("p", { box: { x: 16, y: 628, w: 358, h: 40 } });
  tiles.append(t1, t2);
  land.append(cta, tiles, words);
  sc.append(head, land);
  root.append(sc);
  page.body.append(root);
  return { root, sc, head, cta, t1, t2, words };
}

test("meltCards with no lift: the pool forms at the band's top edge, never above it", () => {
  const items = [{ t: 20, b: 220, x: 16, w: 358, r: 18, liquid: true }];
  const m = L.meltCards(items, 390, 96, 0);
  const pool = m.rects[0];
  assert.equal(pool[1], -30, "the pool rect starts just above the band (no bar to hide under)");
  assert.ok(pool[1] + pool[3] <= 7 + 1e-9 && pool[1] + pool[3] >= -6, "its lip is between -6 and 7");
  // The default (PrepNucleus under its bar) still reaches up under the bar.
  assert.equal(L.meltCards(items, 390, 96).rects[0][1], -L.TUNE.cards.lift - 30);
  // A block wholly above the band (scrolled past) has no mask and gives no liquid.
  const gone = L.meltCards([{ t: -300, b: -10, x: 0, w: 390, r: 0, liquid: true }], 390, 96, 0);
  assert.deepEqual(gone.masks, [null]);
  assert.equal(gone.rects.length, 0);
});

test("every module in the list is a real overlay, panel and home marker in that module's own code", () => {
  const page = makePage();
  const win = loadEngine(page);
  const MODS = win.SMD_LQH_MODULES.MODULES;
  const src = {
    clinix: read("clinix.js") + read("clinix-screens.js"), kardiox: read("kardiox.js") + read("kardiox-screens.js"),
    thorex: read("thorex.js") + read("thorex-screens.js"), pglog: read("pglog.js") + read("pglog-screens.js"),
    surgx: read("surgx.js") + read("surgx-screens.js"), sknx: read("sknx.js") + read("sknx-screens.js"),
    oncqis: read("onco-home.js"), clinic: read("personal-clinic.js"),
    home: read("home.js") + read("ui-v3.css"), maik: read("home.js"), opd: read("queue.js") + read("queue.css"),
    ward: read("ghis-ward.js"), research: read("research.js")
  };
  assert.deepEqual(Array.from(MODS, (m) => m.key).sort(), Object.keys(src).sort());
  for (const m of MODS) {
    const s = src[m.key];
    assert.ok(new RegExp("[\"'\\\\]" + m.root.slice(1) + "[\"'\\\\]").test(s), m.key + " overlay id " + m.root);
    const first = m.scroller.split(",")[0].trim();
    assert.ok(s.includes(first.slice(1)), m.key + " panel " + first);
    if (m.home) for (const c of m.home.match(/\.[a-z][\w-]*/g)) assert.ok(s.includes(c.slice(1)), m.key + " home marker " + c);
    if (m.open) assert.ok(s.includes('classList.add("' + m.open + '")') || s.includes("classList.add('" + m.open + "')"), m.key + " opens with ." + m.open);
    if (m.busy) assert.ok(s.includes(m.busy.slice(1)), m.key + " busy marker " + m.busy);
  }
  // PrepNucleus has its own (prep-lqh.js).
  assert.ok(!MODS.some((m) => /smdPrep/.test(m.root)));
});

test("the sticky header is found and left alone; plain wrappers open up so each card melts by itself", () => {
  const page = makePage();
  const win = loadEngine(page);
  const s = kardiqScreen(page);
  const hdr = win.SMD_LQH_MODULES.stickyHeader(s.sc);
  assert.equal(hdr.h, 100);
  assert.deepEqual(Array.from(hdr.els), [s.head]);
  const got = win.SMD_LQH_MODULES.blocks(s.sc, hdr.els);
  assert.deepEqual(Array.from(got), [s.cta, s.t1, s.t2, s.words], "the header is skipped, .kx-landing and the grid are opened up");
});

test("at rest the screen is untouched; as a card reaches the band under the header its words fade; scrolling back undoes it", () => {
  const page = makePage();
  const win = loadEngine(page);
  const s = kardiqScreen(page);
  const LQ = win.SMD_LIQUID, MM = win.SMD_LQH_MODULES;
  let hdr = { els: [] };
  const ctl = LQ.content({ scroller: s.sc, top: () => (hdr = MM.stickyHeader(s.sc)).h, items: () => MM.blocks(s.sc, hdr.els), active: () => true });
  assert.ok(ctl, "attached");
  // The liquid layer sits right after the panel, over the band under the sticky header.
  assert.equal(ctl.host.previousSibling, s.sc);
  assert.equal(ctl.host.style.top, "100px");
  assert.equal(ctl.host.style.height, L.TUNE.cards.band + "px");
  const masks = () => [s.head, s.cta, s.t1, s.t2, s.words].map((e) => e.style.maskImage || "");
  // At rest nothing is touched, though the first card sits inside the band, 16 px under the header.
  ctl.scrollTo(0);
  const rest = masks();
  assert.deepEqual(rest, ["", "", "", "", ""], "at rest the screen is exactly as it was");
  // A little scroll: the first card starts to fade at its top, continuously (no jump at the first pixel).
  ctl.scrollTo(1);
  const one = masks()[1];
  if (one) { const [, a1] = one.match(/transparent (-?[\d.]+)px/); assert.ok(Number(a1) <= 1, "one pixel of scroll clears at most a pixel"); }
  ctl.scrollTo(60);
  const cta = masks()[1];
  assert.match(cta, /linear-gradient\(to bottom, transparent (-?[\d.]+)px, black ([\d.]+)px\)/);
  assert.equal(masks()[0], "", "the sticky header is never masked");
  // Scroll so the tiles reach the band: they fade from their top.
  ctl.scrollTo(230);
  const mid = masks();
  assert.notEqual(mid[2], "");
  assert.equal(mid[2], mid[3], "the two tiles side by side fade the same");
  const [, a2] = mid[2].match(/transparent (-?[\d.]+)px/);
  assert.ok(Number(a2) > 0, "the tiles' tops are now clear");
  // Scrolled well past: the first card is wholly above the band, so it is clear (nothing shows behind the header or the
  // status bar), and it comes back as you return.
  ctl.scrollTo(700);
  assert.equal(masks()[1], "linear-gradient(transparent, transparent)");
  // Back to rest: exactly as before.
  ctl.scrollTo(0);
  assert.deepEqual(masks(), rest);
  // Off: no masks left, the layer is gone.
  ctl.destroy();
  assert.deepEqual(masks(), ["", "", "", "", ""]);
  assert.equal(ctl.host.parentNode, null);
});

test("away from the home screen the engine stays off and leaves no masks", () => {
  const page = makePage();
  const win = loadEngine(page);
  const s = kardiqScreen(page);
  const LQ = win.SMD_LIQUID, MM = win.SMD_LQH_MODULES;
  let home = false;
  const ctl = LQ.content({ scroller: s.sc, top: () => 0, items: () => MM.blocks(s.sc, [s.head]), active: () => home });
  ctl.scrollTo(230);
  assert.equal(s.t1.style.maskImage || "", "");
  home = true; ctl.measure(); ctl.scrollTo(230);
  assert.notEqual(s.t1.style.maskImage || "", "");
  home = false; ctl.measure();
  assert.equal(s.t1.style.maskImage, "");
  ctl.destroy();
});

test("wiring: loaded after the engine, its own off switch, no module file is changed, mask-only per frame", () => {
  const html = read("index.html");
  const e = html.indexOf("/liquid-header.js?v="), a = html.indexOf("/lqh-modules.js?v=");
  assert.ok(e > 0 && a > e, "lqh-modules.js loads after liquid-header.js");
  const src = read("lqh-modules.js");
  assert.match(src, /"smd_liquid_" \+ m\.key/);
  assert.match(src, /l\.on\(\)/, "the global kill switch smd_liquid_header still turns everything off");
  // The engine's content(): per frame it writes only the mask and the goo (no layout properties).
  const eng = read("liquid-header.js");
  const apply = eng.slice(eng.indexOf("function content("), eng.indexOf("function frame()", eng.indexOf("function content(")));
  const body = apply.slice(apply.indexOf("function apply()"));
  assert.ok(!/style\.(top|left|width|height|margin|padding)/.test(body), "apply() writes no layout");
  assert.match(body, /maskImage/);
  // The liquid layer's look.
  assert.match(read("liquid-header.css"), /\.lqh-content-goo circle, \.lqh-content-goo rect \{ fill: var\(--lqh-fill, Canvas\); \}/);
});

test("MaiK: the newest question and everything after it (the answer being read) never melt; older messages do", () => {
  const page = makePage();
  const win = loadEngine(page);
  const { El } = page;
  const m = win.SMD_LQH_MODULES.MODULES.find((x) => x.key === "maik");
  const sc = new El("div", { id: "maikBody", box: { x: 0, y: 80, w: 390, h: 700 }, scrollable: true });
  const wm = new El("img", { cls: "maik-wm", css: { position: "absolute" } });
  const q1 = new El("div", { cls: "maik-b you" }), a1 = new El("div", { cls: "maik-b ai" });
  const q2 = new El("div", { cls: "maik-b you" }), acts = new El("div", { cls: "maik-you-acts" }), a2 = new El("div", { cls: "maik-b ai" });
  sc.append(wm, q1, a1, q2, acts, a2);
  assert.deepEqual(Array.from(m.keep(sc)), [q2, acts, a2]);
  // Only answers so far (a restored thread that starts with MaiK): the last one is kept.
  const sc2 = new El("div", {}); const b1 = new El("div", { cls: "maik-b ai" }), b2 = new El("div", { cls: "maik-b ai" });
  sc2.append(b1, b2);
  assert.deepEqual(Array.from(m.keep(sc2)), [b2]);
  assert.deepEqual(Array.from(m.keep(new El("div", {}))), []);
});

test("overlays that stay on the page when closed (Ward Sync, MaiK, OPD, Home) only melt while open", () => {
  const page = makePage();
  const win = loadEngine(page);
  const { El } = page;
  const MODS = win.SMD_LQH_MODULES.MODULES;
  assert.equal(MODS.find((x) => x.key === "ward").open, "open");
  for (const k of ["home", "maik", "opd"]) assert.equal(MODS.find((x) => x.key === k).open, "on", k);
  assert.equal(MODS.find((x) => x.key === "home").busy, ".reordering", "Home stands still while its tiles are rearranged");
  assert.equal(MODS.find((x) => x.key === "research").home, ".rmd-shell-brand", "ResearchMD: the projects list only");
});

test("a block that already has its own mask is left alone", () => {
  const page = makePage();
  const win = loadEngine(page);
  const { El } = page;
  const sc = new El("div", { box: { x: 0, y: 0, w: 390, h: 800 }, scrollable: true });
  const a = new El("div", { box: { x: 0, y: 0, w: 390, h: 100 } });
  const b = new El("div", { box: { x: 0, y: 100, w: 390, h: 100 }, css: { maskImage: "linear-gradient(black, transparent)" } });
  const c = new El("div", { box: { x: 0, y: 200, w: 390, h: 100 }, css: { maskImage: "none", webkitMaskImage: "none" } });
  sc.append(a, b, c);
  assert.deepEqual(Array.from(win.SMD_LQH_MODULES.blocks(sc, [])), [a, c]);
});

test("with the Display zoom on (rects in zoomed px) the melt lands exactly where it does without it", () => {
  const run = (zoom) => {
    const page = makePage();
    page.zoom = zoom;
    const win = loadEngine(page);
    const s = kardiqScreen(page);
    const LQ = win.SMD_LIQUID, MM = win.SMD_LQH_MODULES;
    let hdr = { els: [] };
    const ctl = LQ.content({ scroller: s.sc, top: () => (hdr = MM.stickyHeader(s.sc)).h, items: () => MM.blocks(s.sc, hdr.els), active: () => true });
    const out = [ctl.host.style.top];
    for (const y of [0, 60, 230, 700]) { ctl.scrollTo(y); out.push([s.cta, s.t1, s.t2, s.words].map((e) => e.style.maskImage || "").join("|")); }
    ctl.destroy();
    return out;
  };
  const plain = run(1);
  assert.deepEqual(run(0.95), plain);
  assert.deepEqual(run(1.1), plain);
});
