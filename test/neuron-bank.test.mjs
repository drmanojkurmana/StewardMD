// Neûron question bank: a topic list over the PrepNucleus neurology questions. No question text is copied, what PrepNucleus
// holds back stays back, and its free daily limit applies here too.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { build, source, bankVer } from "../tools/neuron-build-mcq.mjs";
const read = (f) => readFileSync(f, "utf8"), req = createRequire(import.meta.url);
const ix = JSON.parse(read("neuron/decks/mcq/index.json")), B = req("../specialty-bank.js"), N = req("../neuron-bank.js"), P = req("../prep.js"), PRO = req("../prep-pro.js"), D = req("../specialty-data.js");
const item = (id, x) => ({ id, q: "Q " + id, o: ["a", "b", "c", "d"], a: 1, exp: "why", d: 2, _s: "ss-neurology", _m: "sne-eeg", ...x });

test("the topic list is the PrepNucleus index of the bank version in use: 85 topics, 2,719 questions", () => {
  assert.deepEqual(ix, build(source(), bankVer()), "run node tools/neuron-build-mcq.mjs");
  assert.deepEqual(B.validateIndex(ix), []); assert.equal(ix.topics.length, 85); assert.equal(ix.counts.total, 2719);
  assert.equal(ix.topics.reduce((n, t) => n + t.count, 0), ix.counts.total); assert.equal(ix.counts.d1 + ix.counts.d2 + ix.counts.d3, ix.counts.total);
  assert.equal(ix.review, "ai_drafted");
});
test("no question text is shipped with Neûron, and no search file", () => {
  assert.deepEqual(readdirSync("neuron/decks/mcq"), ["index.json"]); assert.ok(!("items" in ix));
});
test("every topic and heading is named in both languages, with no dash", () => {
  const src = read("neuron-bank.js");
  for (const t of ix.topics) { assert.ok(t.title.en && t.title.hi, t.id); assert.ok(!/[\u2013\u2014]/.test(t.title.en + t.title.hi), t.id); assert.ok(N.TOPIC.test("decks/" + t.file), t.file); assert.ok(src.includes(`"${t.group}": T(`), t.group); }
});
test("hidden, held, flagged, picture, extra and odd questions stay out; the rest keep their words", () => {
  const good = item("ok"), all = [good, item("hid"), item("held", { hold: "quality" }), item("flag", { flags: ["disputed"] }), item("pic", { img: ["x.webp"] }), item("extra", { _ov: "maikfill6" }), item("pub", { _pub: 1 }), item("five", { o: ["a", "b", "c", "d", "e"] })];
  const before = JSON.stringify(all), out = N.pick(all, "sne-eeg", P.usable, { hid: 1 });
  assert.deepEqual(out, [{ id: "ok", q: "Q ok", o: ["a", "b", "c", "d"], a: 1, exp: "why", t: "sne-eeg", d: 2 }]);
  assert.notEqual(out[0].o, good.o); assert.equal(JSON.stringify(all), before, "PrepNucleus's own items are untouched"); assert.deepEqual(B.validateItems(out, ["sne-eeg"]), []);
});
test("MBBS draws easy and medium, Resident draws all", () => {
  const out = N.pick([1, 2, 3, 4].map((d) => item("d" + d, { d })), "sne-eeg", P.usable, {});
  assert.deepEqual(D.mcqPool(out, "mbbs").map((x) => x.id), ["d1", "d2"]); assert.equal(D.mcqPool(out, "resident").length, 4); assert.ok(out.every((x) => x.d <= 3));
});

// The browser half, with the engine, PrepNucleus and the network replaced by small stand-ins.
function boot({ flag, saved, enabled = true, items = [item("ok"), item("hid")], can = () => true } = {}) {
  let opts; const used = [], asked = [];
  const PREP = { _st: { tax: null }, _pure: P, _host: { staticBase: "/prep/", store: () => ({ hid: saved }), getJSON: (u) => { asked.push(u); return Promise.resolve({ branches: [] }); } }, loadItems: (s, m) => { asked.push(s + "/" + m); return Promise.resolve(items); } };
  const G = { SPECIALTY: { features: { bank: (h, o) => { opts = o; } } }, NEURON: { cfg: { strings: {} }, _internal: { getJSON: (p) => Promise.resolve("static " + p) } }, PREP_LOADER: { enabled: () => enabled, load: () => Promise.resolve(PREP) },
    fetch: (u) => { asked.push(u); return flag ? Promise.resolve({ ok: true, json: () => Promise.resolve(flag) }) : Promise.reject(new Error("offline")); }, PrepPro: { can, use: (f, c) => used.push([f, c.items[0].id]) } };
  new Function("window", read("neuron-bank.js"))(G);
  return { opts, used, asked, PREP, G };
}
test("a topic is read through PrepNucleus, with its taxonomy and the withdrawn list", async () => {
  const b = boot({ flag: { ids: ["hid"] } });
  assert.equal(await b.opts.getJSON("decks/mcq/index.json"), "static decks/mcq/index.json"); assert.deepEqual(b.asked, [], "the topic list needs neither PrepNucleus nor the network API");
  assert.deepEqual((await b.opts.getJSON("decks/mcq/sne-eeg.json")).items.map((x) => x.id), ["ok"]);
  assert.deepEqual(b.asked, ["/prep/taxonomy.json", "ss-neurology/sne-eeg", "/api/prep/flag?hidden=1"]); assert.ok(b.PREP._st.tax);
});
test("no withdrawn list: the saved one is used, and with none at all no question is shown", async () => {
  assert.deepEqual((await boot({ saved: { ids: { hid: 1 } } }).opts.getJSON("decks/mcq/sne-eeg.json")).items.map((x) => x.id), ["ok"]);
  await assert.rejects(boot().opts.getJSON("decks/mcq/sne-eeg.json")); await assert.rejects(boot({ enabled: false, flag: { ids: [] } }).opts.getJSON("decks/mcq/sne-eeg.json"));
});
test("the free daily limit holds here and every answer counts towards it", () => {
  const state = { enforce: true, pro: false, open: { "sne-localisation-principles": 1 }, day: "d", counts: { d: "d", questions: 50, cards: 0, lessons: {} } }, b = boot({ can: (f, c) => PRO.gate(f, c, state) });
  const msg = b.opts.gate([{ id: "x", t: "sne-eeg" }]); assert.ok(msg.en && msg.hi);
  assert.equal(b.opts.gate([{ id: "x", t: "sne-localisation-principles" }]), null, "an open topic stays open"); state.pro = true; assert.equal(b.opts.gate([{ id: "x", t: "sne-eeg" }]), null);
  b.opts.used({ id: "x", t: "sne-eeg" }); assert.deepEqual(b.used, [["questions", "x"]]); assert.equal(b.opts.searchable, false); assert.equal(b.opts.examByLevel, true);
  const e = read("specialty-bank.js"); assert.match(e, /Q\.stop = opts\.gate \? opts\.gate\(items\) : null;/); assert.match(e, /if \(opts\.used\) opts\.used\(it\);/);
});
test("ES5 and dash-free", () => {
  const s = read("neuron-bank.js"); assert.ok(!/(^|[^.\w"'])(let|const) [a-zA-Z{[]|=>|`/.test(s)); assert.ok(!/[\u2013\u2014]/.test(s));
});
