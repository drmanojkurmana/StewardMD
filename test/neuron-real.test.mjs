// Real pictures: which one may show before and after the answer, what is refused, and that the shared file stays free of any module.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("../specialty-real.js"), read = (f) => readFileSync(f, "utf8");
const P = (id, o) => ({ id, lab: "lesion", tab: "face", spots: ["facial"], side: "L", kind: "photo", src: "pics/" + id + ".webp", w: 4, h: 3, credit: "C", licence: "CC BY 4.0", url: "https://example.org/x", reveals: false, ...o });
const ids = (items, o) => R.pick(items, { lab: "lesion", tab: "face", id: "l-10", spot: "facial", side: "L", done: false, ...o }).map((x) => x.id);

test("before the answer: only a picture that reveals nothing, on the same side or with no side", () => {
  const all = [P("other", { side: "R" }), P("same"), P("none", { side: null }), P("tells", { reveals: true }), P("unsaid", { reveals: undefined })];
  assert.deepEqual(ids(all), ["same", "none"]);
  assert.deepEqual(ids(all, { side: null }), ["none"], "a figure with signs on both sides claims no side");
  assert.deepEqual(ids(all, { done: true }), ["same", "none", "tells", "unsaid", "other"], "after it every one, the other side last");
});
test("matching is by lab, by case or place, and by tab", () => {
  assert.deepEqual(ids([P("a", { lab: "stroke" }), P("b", { tab: "eyes" }), P("c", { spots: ["radial"] }), P("d", { spots: null, cases: ["l-10"] }), P("e", { spots: [], cases: ["l-11"] })]), ["d"]);
  assert.deepEqual(ids([P("f", { spots: undefined })], { spot: undefined }), [], "no place never matches no place"); assert.deepEqual(ids(null), []);
});
test("no credit, no licence, no https link or a path outside the module: not used", () => {
  for (const o of [{ credit: "" }, { licence: null }, { url: "http://x.org" }, { url: "javascript:alert(1)" }, { url: "" }, { own: true, url: "javascript:alert(1)" }, { own: true, url: "", credit: "" }, { src: "http://x.org/a.jpg" }, { src: "javascript:1" }, { src: "data:image/png;base64,AA" }, { src: "/a.jpg" }, { src: "//x.org/a.jpg" }, { src: "../a.jpg" }, { src: "" }]) assert.equal(R.usable(P("x", o)), false, JSON.stringify(o));
  assert.equal(R.usable(P("x", { own: true, url: "" })), true, "an own picture needs no link, only its credit and licence");
  assert.equal(R.usable(P("x")), true); assert.equal(R.usable(P("x", { src: "https://media.example.org/a.webp" })), true);
});
test("the shipped list is well formed", () => {
  const d = JSON.parse(read("neuron/real.json")); assert.equal(d.v, 1); assert.ok(Array.isArray(d.items));
  for (const x of d.items) { assert.ok(R.usable(x), x.id); assert.equal(typeof x.reveals, "boolean", x.id); assert.ok([null, "L", "R"].includes(x.side), x.id); assert.ok(x.w > 0 && x.h > 0, x.id); for (const k of ["alt", "caption"]) assert.ok(x[k].en && x[k].hi, x.id + " " + k); }
});
test("the shared file names no module, is ES5, has no dash and says everything in both languages", () => {
  const js = read("specialty-real.js"), css = read("specialty-real.css"), code = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
  assert.ok(!/neuron|neûron|otos|otós|nrn|\bnl-/i.test(js + css)); assert.ok(!/=>|`|\b(let|const) /.test(code)); assert.ok(!/[\u2013\u2014]/.test(js + css)); assert.ok(!/gradient|box-shadow|#[0-9a-f]{3,6}\b/i.test(css), "tokens only");
  for (const [k, v] of Object.entries(R.STR)) { assert.ok(v.en && /[\u0900-\u097F]/.test(v.hi), k); assert.deepEqual((v.en.match(/\{\w\}/g) || []).sort(), (v.hi.match(/\{\w\}/g) || []).sort(), k); }
  const L = read("neuron-loader.js"); assert.ok(L.indexOf('"specialty-real.js"') > L.indexOf('"specialty-stage.js"') && L.indexOf('"specialty-real.js"') < L.indexOf('"neuron-lesion.js"')); assert.ok(L.includes('"specialty-real.css"'));
});
