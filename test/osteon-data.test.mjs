// Ostéon content: every reference, calculator, protocol, page, operation, film and card a line names must exist; key guideline
// values are pinned; no dashes; the module stays small.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { SUBJECT, bankVer, build, source } from "../tools/osteon-build-mcq.mjs";
const read = (f) => readFileSync(f, "utf8"), J = (f) => JSON.parse(read(f)), req = createRequire(import.meta.url), HI = /[\u0900-\u097F]/;
const duty = J("osteon/duty.json"), fx = J("osteon/fractures.json"), clinic = J("osteon/clinic.json"), tools = J("osteon/tools.json"), films = J("osteon/films/cases.json"), ALL = { duty, fx, clinic, tools };
const walk = (v, f, k = "") => { f(v, k); if (v && typeof v === "object") Object.keys(v).forEach((x) => walk(v[x], f, x)); }, js = readdirSync(".").filter((f) => /^osteon.*\.js$/.test(f));
const card = (id) => fx.cards.find((c) => c.id === id), lineOf = (l, re) => (l.find((x) => re.test(x.t)) || assert.fail(String(re))).t;

test("every reference a line names exists, is https, has a short name, and is used", () => {
  for (const [n, d] of Object.entries(ALL)) {
    const used = new Set(); walk({ ...d, refs: null }, (v, k) => { if ((k === "refs" || k === "ref") && Array.isArray(v)) v.forEach((r) => { used.add(r); assert.ok(d.refs[r], n + " has no reference " + r); }); }); assert.ok(used.size > 5, n);
    for (const [k, r] of Object.entries(d.refs)) { assert.match(r.url, /^https:\/\//, k); assert.ok(r.label && r.short, k); }
  }
  for (const c of Object.values(duty.clocks)) for (const m of c.marks || []) if (m[3]) assert.ok(duty.refs[m[3]], m[3]);
});
test("every link opens something that exists", () => {
  const src = readdirSync(".").filter((f) => /calc|^kb-scores/.test(f) && f.endsWith(".js")).map(read).join("\n"), protos = J("kb/clinical-protocols/index.json").protocols.map((p) => p.id), ops = J("surgx/manifest.json"), opIds = new Set(); walk(ops, (v, k) => { if (k === "id") opIds.add(v); });
  const ui = js.map(read).join("\n"), toolIds = [...read("osteon-tools.js").matchAll(/\n {2}F\.(\w+) = /g), ...read("osteon-measure.js").matchAll(/(?:F\.|gauge\(")(\w+)(?: = f|")/g)].map((m) => m[1]), clinicIds = [...read("osteon-clinic.js").matchAll(/\n {2}F\.(\w+) = /g)].map((m) => m[1]); let n = 0;
  const ok = (k, id) => { n++; if (k === "calc") return new RegExp(`["']?id["']?\\s*:\\s*["']${id}["']`).test(src); if (k === "proto") return protos.includes(id); if (k === "kb") return existsSync(`kb/reference/${id}.json`); if (k === "op") return opIds.has(id); if (k === "fx") return !!card(id); if (k === "duty") return duty.calls.some((c) => c.id === id); if (k === "tool") return toolIds.includes(id); if (k === "clinic") return clinicIds.includes(id); return false; };
  walk(ALL, (v, k) => { if (k === "links") v.forEach((l) => assert.ok(ok(l[0], l[1]) && l[2], l.join(" "))); });
  for (const g of tools.ops) for (const x of g[1]) assert.ok(ok("op", x[0]), x[0]); for (const g of tools.calcs) for (const x of g[1]) assert.ok(ok("calc", x[0]), x[0]); for (const x of clinic.scores) assert.ok(ok("calc", x[0]), x[0]); for (const x of clinic.protos) assert.ok(ok("proto", x[0]), x[0]);
  for (const m of ui.matchAll(/\["(calc|proto|kb|op|fx|duty|tool|clinic)", "([\w-]+)"/g)) assert.ok(ok(m[1], m[2]), m[1] + " " + m[2]); assert.ok(n > 180, n + " links");
});
test("49 fracture cards: each region, checks, a plan, and a film that exists", () => {
  assert.equal(fx.cards.length, 49); for (const r of fx.regions) assert.ok(fx.cards.some((c) => c.region === r.id), r.id); assert.equal(new Set(fx.cards.map((c) => c.id)).size, 49);
  for (const c of fx.cards) { assert.ok(c.t && c.look && c.checks.length && (c.hold || c.op) && ["a", "c"].includes(c.age), c.id); if (c.film) for (const s of ["", "-s"]) assert.ok(existsSync(`osteon/films/${c.film}${s}.webp`), c.film); if (c.lim) for (const f of c.lim.f) assert.ok(f.label && f.unit && ["le", "lt"].includes(f.cmp) && (f.bands || f.max != null), c.id); if (c.lim) assert.ok(c.lim.ref.length, c.id); }
  for (const k of Object.keys(clinic.plans)) { assert.ok(card(k), k); for (const s of clinic.plans[k]) assert.ok(clinic.kinds[s[0]] && s[1] > 0, k); }
});
test("limb emergencies come first and in this order", () => { assert.deepEqual(duty.danger.flags.map((f) => f[0]), ["bleed", "pulse", "tight", "open", "out", "nerve", "cord"]); for (const f of duty.danger.flags) { const p = duty.danger.plans[f[0]]; assert.ok(p.do.length >= 4); if (p.clock) assert.ok(duty.clocks[p.clock]); } assert.equal(duty.calls.length, 18); for (const c of duty.calls) { assert.ok(c.ask.length && c.do.length > 4 && c.avoid.length && c.links.length, c.id); if (c.clock) assert.ok(duty.clocks[c.clock]); } });
test("guideline values stay as their references give them", () => {
  const open = duty.calls.find((c) => c.id === "open").do, ces = duty.calls.find((c) => c.id === "ces").do;
  assert.match(lineOf(open, /cefuroxime/), /1\.5 g IV, three doses 8 hours apart/); assert.match(lineOf(open, /gentamicin/), /5 mg\/kg once a day/); assert.match(lineOf(open, /metronidazole/), /500 mg IV every 8 hours/); assert.match(lineOf(open, /Theatre/), /within 12 hours if high energy, within 24/); lineOf(open, /cover within 72 hours/);
  lineOf(ces, /MRI within 4 hours/); lineOf(ces, /Over 200 ml/); assert.deepEqual(duty.clocks.open.marks.map((m) => m[2]), [1, 24, 72]); assert.deepEqual([duty.clocks.comp.first, duty.clocks.comp.every], [30, 60]); assert.equal(duty.clocks.hip.marks[0][2], 6);
  assert.deepEqual([tools.tq.alarm, tools.tq.then, tools.tq.max], [120, 10, 150]); assert.deepEqual(clinic.inject.rows.map((r) => r[2]), ["20 to 80 mg", "10 to 40 mg", "4 to 10 mg", "4 to 30 mg"]); assert.match(clinic.vte[0][2][0].t, /10 days, then aspirin 75 or 150 mg for 28 days/);
  lineOf(card("neck-femur").op, /day of admission or the day after/); lineOf(card("femur").op, /lactate under 4\.0/); lineOf(card("femur").hold, /4\.5 kg/); assert.deepEqual(tools.screws.std.map((r) => r[1]), ["1.1", "1.5", "1.8", "2.0", "2.5", "2.5", "3.2", "3.2"]);
});
test("every dose line has a reference", () => { walk(ALL, (v) => { if (v && typeof v.t === "string" && /\d\s?(mg|g)\b/.test(v.t)) assert.ok(v.refs && v.refs.length, v.t); }); });
test("27 films to name: four choices, the answer among them, both languages, credit given", () => {
  assert.equal(films.items.length, 27); for (const c of films.items) { assert.equal(new Set(c.o).size, 4, c.id); assert.ok(c.o.includes(c.a) && existsSync(`osteon/films/${c.film}.webp`), c.id); assert.ok(HI.test(c.say.hi) && HI.test(c.why.hi), c.id); c.o.forEach((o) => assert.ok(films.names[o], o)); }
  assert.match(films.about, /BodyParts3D.*Database Center for Life Science.*CC BY 4\.0/); assert.match(JSON.stringify(J("osteon/tracks.json").sources), /BodyParts3D/);
});
test("eleven lessons, valid, each with a film and Hindi", () => {
  const ix = J("osteon/learn/index.json"), D = req("../specialty-data.js"), topics = new Set(J("osteon/decks/mcq/index.json").topics.map((t) => t.id)); let n = 0;
  for (const u of ix.units) for (const id of u.lessons) { const l = J(`osteon/learn/lessons/${id}.json`); n++; assert.deepEqual(D.validateLesson(l, {}), [], id); assert.ok(existsSync("osteon/" + l.see.img)); assert.match(l.see.credit, /BodyParts3D/); assert.ok(HI.test(l.idea.hi)); assert.ok(topics.has(l.test.mcqTopic), id); }
  assert.equal(n, 11);
});
test("the question list matches the PrepNucleus bank and holds no question text", () => { const B = req("../osteon-bank.js"); assert.equal(B.SUBJECT, SUBJECT); assert.ok(existsSync(`prep/bank/${bankVer()}/${B.SUBJECT}/index.json`)); const ix = J("osteon/decks/mcq/index.json"); assert.deepEqual(ix, build(source(), bankVer())); for (const t of ix.topics) assert.ok(B.TOPIC.test("decks/" + t.file), t.file); for (const t of ix.topics) assert.ok(read("osteon-bank.js").includes(`"${t.group}"`) || t.group === "mixed", t.group); });
test("no dashes, pages say Reference, files are ES5 and the module stays small", () => {
  assert.equal(js.length, 11);
  for (const f of js) { const s = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1"); assert.ok(!/(^|[^.\w"'])(let|const) ([\w$]+ ?[=;,]|[\w$]+ (of|in) |[{[])|=>|`/.test(s), f + " is ES5"); assert.ok(!/[\u2013\u2014]/.test(read(f)), f + " dash"); assert.ok(!/"Source"/.test(s), f); }
  let b = 0, n = 0; (function go(d) { for (const x of readdirSync(d)) { const p = d + "/" + x; if (statSync(p).isDirectory()) go(p); else { n++; b += statSync(p).size; if (!/webp$/.test(p)) assert.ok(!/[\u2013\u2014]/.test(read(p)) || p.includes("decks/mcq"), p + " dash"); } } })("osteon"); assert.ok(b < 1e6, b + " bytes"); assert.ok(n < 90, n + " files");
});
