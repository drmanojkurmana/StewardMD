// screen-fit.js browser half, run against a small fake DOM (no headless browser in CI's unit step):
// the repair clears only what a stopped animation left on a full-screen layer, and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../screen-fit.js", import.meta.url), "utf8");
const W = 390, H = 844;

function scaleOf(t) { const m = /scale\(([\d.]+)\)/.exec(t || ""); return m ? +m[1] : 1; }
function shiftOf(t) { const m = /translate[XY]?\((-?[\d.]+)px\)/.exec(t || ""); return m ? +m[1] : 0; }

function makeEnv({ native = false, stored = null } = {}) {
  const listeners = {}, docListeners = {};
  let now = 1_000_000;
  class El {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.style = {}; this.attrs = {}; this.anims = []; this.css = { position: "static", display: "block", visibility: "visible", opacity: "1", top: "auto", right: "auto", bottom: "auto", left: "auto" }; this.parentNode = null; this.id = ""; this.className = ""; this.children = []; }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === "id") this.id = v; }
    hasAttribute(k) { return k in this.attrs; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === doc.documentElement; }
    get offsetWidth() { return W; }
    getAnimations() { return this.anims; }
    getBoundingClientRect() {
      if (this.id === "smdFitProbe") return { top: 0, left: 0, right: W, bottom: H, width: W, height: H };
      const t = this.style.transform || "", s = scaleOf(t) * (this.style.scale ? +this.style.scale : 1), dx = /translateX/.test(t) ? shiftOf(t) : 0, dy = /translateY/.test(t) ? shiftOf(t) : 0;
      const w = W * s, h = H * s, left = (W - w) / 2 + dx, top = (H - h) / 2 + dy;
      return { top, left, right: left + w, bottom: top + h, width: w, height: h };
    }
    matches() { return false; }
  }
  const doc = { documentElement: new El("html"), activeElement: null, visibilityState: "visible", scrollingElement: null,
    createElement: (t) => new El(t),
    addEventListener: (n, f) => { (docListeners[n] = docListeners[n] || []).push(f); },
    dispatchEvent: (e) => { (docListeners[e.type] || []).forEach((f) => f(e)); return true; },
    querySelectorAll: (sel) => sel === "body > [data-pm-ghost]" ? doc.body.children.filter((c) => c.hasAttribute("data-pm-ghost")) : [] };
  doc.head = doc.documentElement.appendChild(new El("head"));
  doc.body = doc.documentElement.appendChild(new El("body"));
  let resizes = 0;
  const win = { document: doc, innerWidth: W, innerHeight: H,
    localStorage: { getItem: (k) => (k === "smd_fit_screen" ? stored : null) },
    location: { search: "" },
    Capacitor: native ? { isNativePlatform: () => true } : undefined,
    Element: El,
    addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); },
    dispatchEvent: (e) => { if (e.type === "resize") resizes++; (listeners[e.type] || []).forEach((f) => f(e)); return true; },
    getComputedStyle: (el) => el.css };
  class Ev { constructor(t) { this.type = t; } }
  const FakeDate = { now: () => now };
  const ctx = vm.createContext({ window: win, document: doc, Event: Ev, Date: FakeDate, Promise, Object, setTimeout: () => 0, clearTimeout: () => {}, WeakMap, String, Math, parseFloat, Array });
  vm.runInContext(SRC, ctx);
  const layer = (id, extra = {}) => { const e = new El("div"); e.id = id; Object.assign(e.css, { position: "fixed", top: "0px", right: "0px", bottom: "0px", left: "0px" }, extra); doc.body.appendChild(e); return e; };
  return { win, doc, El, layer, tick: (ms) => { now += ms; }, resizes: () => resizes };
}

test("a full-screen layer left at scale(.94) by a stopped animation is put back to full size", () => {
  const env = makeEnv();
  const atlas = env.layer("smdAtlas");
  atlas.style.transform = "scale(0.94)";
  assert.equal(env.win.SMD_FIT.check(), true);
  assert.equal(atlas.style.transform, "", "leftover cleared");
  const last = env.win.SMD_FIT.log[env.win.SMD_FIT.log.length - 1];
  assert.equal(last.layer, "smdAtlas");
  assert.ok(last.gapsBefore.top > 20 && last.gapsAfter.top === 0);
});

test("a finished fill-forwards animation holding a page small is cancelled; a running one is left to finish", () => {
  const env = makeEnv();
  const page = env.layer("homeV2");
  page.style.transform = "translateY(0px) scale(0.97)";
  let cancelled = 0;
  page.anims = [{ playState: "running", effect: { getTiming: () => ({ fill: "forwards" }) }, cancel: () => cancelled++ }];
  assert.equal(env.win.SMD_FIT.check(), false, "never touches a layer mid-animation");
  assert.equal(page.style.transform, "translateY(0px) scale(0.97)");
  page.anims = [{ playState: "finished", effect: { getTiming: () => ({ fill: "forwards" }) }, cancel: () => cancelled++ },
    { playState: "finished", effect: { getTiming: () => ({ fill: "backwards" }) }, cancel: () => cancelled++ }];
  assert.equal(env.win.SMD_FIT.check(), true);
  assert.equal(cancelled, 1, "only the forwards fill");
  assert.equal(page.style.transform, "");
});

test("a drawer parked off screen, a hidden layer and a full layer are never touched", () => {
  const env = makeEnv();
  const drawer = env.layer("sbDrawer"); drawer.style.transform = "translateX(-300px)";
  const hidden = env.layer("dxOverlay", { display: "none" }); hidden.style.transform = "scale(0.9)";
  const ok = env.layer("ok");
  assert.equal(env.win.SMD_FIT.check(), false);
  assert.equal(drawer.style.transform, "translateX(-300px)");
  assert.equal(hidden.style.transform, "scale(0.9)");
  assert.equal(Object.keys(ok.style).length, 0);
});

test("a bottom sheet (not inset 0) is not a screen layer", () => {
  const env = makeEnv();
  const sheet = env.layer("sheet", { top: "auto" }); sheet.style.transform = "scale(0.9)";
  assert.equal(env.win.SMD_FIT.check(), false);
  assert.equal(sheet.style.transform, "scale(0.9)");
});

test("nothing is repaired while the user is typing or has a finger down", () => {
  const env = makeEnv();
  const page = env.layer("p"); page.style.transform = "scale(0.9)";
  env.doc.activeElement = { matches: () => true };
  assert.equal(env.win.SMD_FIT.check(), false);
  env.doc.activeElement = null;
  env.doc.dispatchEvent({ type: "pointerdown" });
  assert.equal(env.win.SMD_FIT.check(), false);
  env.doc.dispatchEvent({ type: "pointerup" });
  assert.equal(env.win.SMD_FIT.check(), true);
});

test("an orphaned motion copy is removed only after it outlived its design life", () => {
  const env = makeEnv();
  const g = env.doc.createElement("div"); g.setAttribute("data-pm-ghost", ""); env.doc.body.appendChild(g);
  env.win.SMD_FIT.check();
  assert.ok(g.parentNode, "first seen: kept");
  env.tick(1000); env.win.SMD_FIT.check();
  assert.ok(g.parentNode, "still inside its life");
  env.tick(2000); env.win.SMD_FIT.check();
  assert.equal(g.parentNode, null, "removed");
});

test("in the app, requestFullscreen only reports full screen; the WebView never resizes for it", async () => {
  const env = makeEnv({ native: true });
  let changes = 0;
  env.doc.addEventListener("fullscreenchange", () => changes++);
  const el = env.layer("pres");
  await env.win.Element.prototype.requestFullscreen.call(el);
  assert.equal(env.doc.fullscreenElement, el);
  assert.equal(changes, 1);
  await env.doc.exitFullscreen();
  assert.equal(env.doc.fullscreenElement, null);
  assert.equal(changes, 2);
  assert.equal(env.doc.fullscreenEnabled, true);
});

test("outside the app the browser's own full screen is left alone; off switch turns everything off", () => {
  const env = makeEnv();
  assert.equal(env.win.Element.prototype.requestFullscreen, undefined);
  const off = makeEnv({ stored: "0" });
  assert.equal(off.win.SMD_FIT, undefined);
});

test("the probe is invisible and never animated", () => {
  const env = makeEnv();
  env.win.SMD_FIT.check();
  const p = env.doc.body.children.find((c) => c.id === "smdFitProbe");
  assert.ok(p);
  assert.ok(p.hasAttribute("data-no-motion") && p.hasAttribute("aria-hidden") && p.hasAttribute("data-fit-ignore"));
  const css = env.doc.head.children.find((c) => c.id === "smdFitCss");
  assert.match(css.textContent, /#smdFitProbe\{position:fixed;inset:0;visibility:hidden;pointer-events:none/);
});
