// Neûron Bedside: every score is a real calculator, every protocol a real protocol page, every check has its steps, and
// going back closes the page on top before Neûron moves.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const read = (f) => readFileSync(f, "utf8"), J = (f) => JSON.parse(read(f)), B = J("neuron/bedside.json"), items = B.groups.flatMap((g) => g.items), src = read("neuron-bedside.js");
const of = (k) => items.filter((x) => x.kind === k);

test("three groups, unique ids, known kinds, marked as a draft", () => {
  assert.equal(B.review, "ai_drafted"); assert.deepEqual(B.groups.map((g) => g.id), ["scores", "protocols", "checks"]);
  assert.equal(new Set(items.map((x) => x.id)).size, items.length); assert.equal(of("calc").length + of("protocol").length + of("check").length, items.length);
});
test("every score opens a calculator that exists", () => {
  const calcs = read("calculators.js") + "\n" + read("calculators-ext.js"); // a calculator entry carries a category; an input of the same name does not
  assert.ok(of("calc").length); for (const x of of("calc")) assert.match(calcs, new RegExp(`\\{\\s*id:\\s*"${x.ref}",\\s*cat:`), x.ref);
});
test("every protocol opens a page the app lists and ships", () => {
  const ids = J("kb/clinical-protocols/index.json").protocols.map((p) => p.id);
  assert.ok(of("protocol").length); for (const x of of("protocol")) { assert.ok(ids.includes(x.ref), x.ref); assert.ok(existsSync(`kb/clinical-protocols/${x.ref}.json`), x.ref); }
});
test("every check has steps; all words in both languages, no dash", () => {
  for (const x of of("check")) assert.ok(x.steps.length >= 3, x.id);
  for (const w of B.groups.map((g) => g.title).concat(items.flatMap((x) => [x.title, x.line, ...x.steps]))) assert.ok(w.en && w.hi, JSON.stringify(w));
  for (const x of of("check")) for (const w of [x.title, x.line, ...x.steps]) assert.match(w.hi, /[\u0900-\u097F]/);
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(B) + src + read("neuron-bedside.css"))); assert.ok(!/(^|[^.\w"'])(let|const) [a-zA-Z{[]|=>|`/.test(src), "ES5");
});

function boot() {
  const log = [], on = {}, cls = new Set(), A = {}, scroll = { scrollTop: 0 };
  const G = { setInterval: () => 1, clearInterval() {}, document: { querySelector: () => (on.calc ? {} : null), getElementById: () => ({ classList: { contains: () => !!on.proto } }), documentElement: { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) } } },
    MEDCALC: { open: (r) => { on.calc = 1; log.push("calc " + r); }, close: () => { on.calc = 0; log.push("calc closed"); } }, SMD_KBPROTO: { open: (o) => { on.proto = 1; log.push("proto " + o.id); } }, SB: { closeRef: () => { on.proto = 0; log.push("proto closed"); } } };
  const I = { ACTIONS: A, esc: String, t: (v) => v.en, tile: () => "", row: (a, b, c, d) => "[" + d + "]", paint: (h) => log.push(h), markTop: () => "", getJSON: () => Promise.resolve(B), leave() {}, toast: (m) => log.push("toast " + m), root: () => ({ querySelector: () => scroll }), renderHub: (f) => { scroll.scrollTop = 0; log.push("hub " + f); } };
  let home, screen; const st = { view: "hub", prefs: { tab: "bedside" } };
  G.NEURON = { _internal: I, _st: st, isOpen: () => true, back: () => { log.push("neuron back"); return true; }, registerHome: (h) => { home = h; }, _learn: { tabs: () => "" }, _labs: { T: (en, hi) => ({ en, hi }), h: (k) => k, screen: (o) => { screen = o; } } };
  new Function("window", src)(G);
  return { G, log, on, cls, scroll, home, screen: () => screen, tap: (id) => A.nbopen({ getAttribute: () => id }) };
}
test("a score and a protocol open above Neûron, and back closes them before Neûron moves", async () => {
  const b = boot(); b.home.render(); await new Promise((r) => setTimeout(r)); assert.match(b.log.at(-1), /\[NIHSS\]/); b.log.length = 0;
  b.tap("calc-nihss"); assert.ok(b.cls.has("nrn-lift")); b.G.NEURON.back(); b.tap("proto-stroke"); b.on.calc = 1; b.G.NEURON.back(); b.G.NEURON.back(); b.G.NEURON.back();
  assert.deepEqual(b.log, ["calc nihss", "calc closed", "proto acute-ischaemic-stroke", "calc closed", "proto closed", "neuron back"]);
});
test("a check shows its steps and back returns to the same row and scroll place", async () => {
  const b = boot(); b.home.render(); await new Promise((r) => setTimeout(r)); b.scroll.scrollTop = 640; b.tap("check-coma");
  assert.equal(b.screen().html.match(/<li>/g).length, 6); b.screen().back(); assert.equal(b.scroll.scrollTop, 640); assert.match(b.log.at(-1), /check-coma/);
});
test("the pages are lifted over Neûron by the loaded stylesheet", () => { const c = read("neuron-bedside.css"); assert.match(c, /html\.nrn-lift \.mc-overlay \{ z-index: 1300; \}/); assert.match(c, /html\.nrn-lift body\.ui-v2 \.sbref-overlay \{ z-index: 1300 !important; \}/); });
