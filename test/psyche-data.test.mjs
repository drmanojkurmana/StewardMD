// Psychē content: every reference, calculator, protocol and card a line names must exist; no dashes; nothing licensed.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { bankVer, build, source } from "../tools/psyche-build-mcq.mjs";
const read = (f) => readFileSync(f, "utf8"), J = (f) => JSON.parse(read(f)), req = createRequire(import.meta.url);
const duty = J("psyche/duty.json"), clinic = J("psyche/clinic.json"), tests = J("psyche/tests.json"), mse = J("psyche/mse/cases.json");
const walk = (v, f, k = "") => { f(v, k); if (v && typeof v === "object") Object.keys(v).forEach((x) => walk(v[x], f, x)); };
const HI = /[\u0900-\u097F]/;

test("every reference a line names exists and every reference is an https page with a short name", () => {
  for (const [n, d] of Object.entries({ duty, clinic, tests })) {
    walk(d, (v, k) => { if (k === "refs" && Array.isArray(v)) v.forEach((r) => assert.ok(d.refs[r], n + " has no reference " + r)); });
    for (const [k, r] of Object.entries(d.refs)) { assert.match(r.url, /^https:\/\//, k); assert.ok(r.label && r.short, k); }
  }
});
test("every calculator, protocol and card that is linked exists", () => {
  const src = readdirSync(".").filter((f) => /calc|^psych|^kb-scores/.test(f) && f.endsWith(".js")).map(read).join("\n"), ids = J("kb/clinical-protocols/index.json").protocols.map((p) => p.id), calls = duty.calls.map((c) => c.id);
  const calc = new Set(tests.scales.flatMap((g) => g[1].map((x) => x[0])));
  const ui = ["psyche-duty.js", "psyche-clinic.js", "psyche-tests.js"].map(read).join("\n");
  walk([duty, clinic], (v) => { if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "string")) { if (v[0] === "calc") calc.add(v[1]); if (v[0] === "proto") assert.ok(ids.includes(v[1]), v[1]); if (v[0] === "call") assert.ok(calls.includes(v[1]), v[1]); } });
  for (const m of ui.matchAll(/\["calc", "([\w-]+)"/g)) calc.add(m[1]); for (const m of ui.matchAll(/\["proto", "([\w-]+)"/g)) assert.ok(ids.includes(m[1]), m[1]);
  for (const c of calc) assert.ok(new RegExp(`(id: ?"${c}"|["']?${c}["']?: ?\\{|"${c}")`).test(src), "calculator " + c);
});
test("ward calls: twelve cards, each with first steps, and a rule for when to get help", () => { assert.equal(duty.calls.length, 12); for (const c of duty.calls) { assert.ok(c.t && c.line && c.ask.length && c.links.length, c.id); } });
test("the licence guide names licensed tests but holds none of their items, and says who gives each", () => {
  assert.equal(tests.catalogue.length, 6); for (const g of tests.catalogue) for (const x of g.i) { assert.ok(x.n && x.w && x.who, x.n); assert.ok(["no", "ask", "kit"].includes(x.lic), x.n); }
  const all = tests.catalogue.flatMap((g) => g.i.map((x) => x.n)).join("|"); for (const n of ["MMPI", "Rorschach", "WAIS"]) assert.ok(all.includes(n), n);
  assert.ok(!/i cry easily|proverb/i.test(JSON.stringify(tests.catalogue)));
});
test("clinical lines never invent a clozapine rule for India: the schedule is the Indian product label's, with the 2025 guideline named beside it", () => { const s = JSON.stringify(clinic.clz); assert.match(s, /India/); assert.match(s, /ips25/); assert.match(s, /inclz/); });
test("mental state cases: 22, the answer is among four options, both languages, all signs explained", () => {
  assert.equal(mse.items.length, 22); for (const c of mse.items) { assert.equal(new Set(c.o).size, 4, c.id); assert.ok(c.o.includes(c.a), c.id); assert.ok(HI.test(c.say.hi) && HI.test(c.why.hi), c.id); c.o.forEach((o) => assert.ok(mse.signs[o], o)); }
  assert.ok(mse.items.filter((c) => c.level === "mbbs").length >= 12);
});
test("ten lessons, valid, each with its own picture and Hindi, and no doses", () => {
  const ix = J("psyche/learn/index.json"), D = req("../specialty-data.js"), topics = new Set(J("psyche/decks/mcq/index.json").topics.map((t) => t.id)); let n = 0;
  for (const u of ix.units) for (const id of u.lessons) { const l = J(`psyche/learn/lessons/${id}.json`); n++; assert.deepEqual(D.validateLesson(l, {}), [], id); assert.ok(existsSync("psyche/learn/" + l.see.diagram)); assert.ok(HI.test(l.idea.hi)); assert.ok(topics.has(l.test.mcqTopic), id); assert.ok(!/\d\s?(mg|mcg)\b/i.test(JSON.stringify(l)), id + " has a dose"); }
  assert.equal(n, 10);
});
test("the question list matches the PrepNucleus bank and holds no question text", () => { assert.deepEqual(J("psyche/decks/mcq/index.json"), build(source(), bankVer())); assert.ok(J("psyche/decks/mcq/index.json").topics.every((t) => HI.test(t.title.hi) || /^[A-Z]/.test(t.title.hi))); });
test("no dashes, pages say Reference, files are ES5 and the module stays small", () => {
  const js = readdirSync(".").filter((f) => /^psyche.*\.js$/.test(f)); assert.ok(js.length === 12);
  for (const f of js) { const s = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1"); assert.ok(!/(^|[^.\w"'])(let|const) ([\w$]+ ?[=;,]|[\w$]+ (of|in) |[{[])|=>|`/.test(s), f + " is ES5"); assert.ok(!/[\u2013\u2014]/.test(read(f)), f + " dash"); assert.ok(!/"Source"/.test(s), f); }
  let b = 0, n = 0; (function go(d) { for (const x of readdirSync(d)) { const p = d + "/" + x; if (statSync(p).isDirectory()) go(p); else { n++; b += statSync(p).size; assert.ok(!/[\u2013\u2014]/.test(read(p)) || p.includes("decks/mcq"), p + " dash"); } } })("psyche"); assert.ok(b < 1e6, b + " bytes"); assert.ok(n < 60);
});
