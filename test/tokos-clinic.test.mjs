// Tokós Clinic home (tokos-clinic.js, tokos/clinic.json): dating arithmetic, search, and the bedside data itself.
// Every clinical line must name the guideline it was checked against; every calculator, drill and explorer it links to
// must exist in the app. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const C = req("../tokos-clinic.js");
const RAW = readFileSync("tokos/clinic.json", "utf8");
const data = JSON.parse(RAW);
const list = JSON.parse(readFileSync("tokos/models.json", "utf8")).models;

function known() {
  const k = { tools: [], drills: [], explorers: [] };
  for (const id of list) {
    if (id === "drill-core") continue;
    let m;
    try { m = req("../tokos-models/" + id + ".js"); } catch (e) { continue; }
    const kind = id.split("-")[0];
    if (kind === "tool") k.tools.push(m.id);
    else if (kind === "drill") k.drills.push(m.id || id.slice(6));
    else if (kind === "explorer") k.explorers.push(m.id);
  }
  return k;
}

test("dating: GA and EDD (LMP + 280 days), month and leap-year edges, and bad input", () => {
  assert.deepEqual(C.dating("2026-03-12", "2026-12-17"), { weeks: 40, days: 0, edd: "2026-12-17", toGo: 0 });
  assert.deepEqual(C.dating("2026-12-17", "2026-12-17"), { weeks: 0, days: 0, edd: "2027-09-23", toGo: 280 });
  const r = C.dating("2026-10-01", "2026-12-17");
  assert.equal(r.weeks, 11); assert.equal(r.days, 0); assert.equal(r.edd, "2027-07-08");
  assert.equal(C.dating("2027-05-25", "2027-06-01").edd, "2028-02-29", "EDD can fall on 29 February 2028");
  assert.equal(C.dating("2027-05-26", "2027-06-01").edd, "2028-03-01");
  assert.equal(C.dating("2026-12-18", "2026-12-17").err, "future");
  assert.equal(C.dating("2025-12-01", "2026-12-17").err, "far");
  assert.equal(C.dating("2026-02-30", "2026-12-17").err, "bad");
  assert.equal(C.dating("", "2026-12-17").err, "bad");
});

test("fmtDate: day, month in letters, year", () => {
  assert.equal(C.fmtDate("2027-07-05"), "5 Jul 2027");
  assert.equal(C.fmtDate("2028-02-29"), "29 Feb 2028");
  assert.equal(C.fmtDate("bad"), "");
});

test("matches: every word must appear, case-blind; an empty query matches all", () => {
  assert.equal(C.matches("pph oxy", "Postpartum haemorrhage PPH oxytocin"), true);
  assert.equal(C.matches("PPH  ", "pph"), true);
  assert.equal(C.matches("pph asthma", "pph oxytocin"), false);
  assert.equal(C.matches("", "anything"), true);
});

test("clinic data is valid: every value has a reference, and every link points at something the app has", () => {
  const k = known();
  assert.ok(k.tools.length >= 10 && k.drills.length >= 10 && k.explorers.length >= 4, "the model list loaded");
  assert.deepEqual(C.validate(data, k), []);
});

test("the validator catches a value with no reference, an unknown reference, a bad link and a missing calculator", () => {
  const bad = JSON.parse(RAW);
  bad.emergencies[0].drugs[0].refs = [];
  bad.quick[0].refs = ["nope"];
  bad.refs[Object.keys(bad.refs)[0]].url = "http://example.org/x";
  bad.calcGroups[0].tools.push("no-such-tool");
  const p = C.validate(bad, known()).join("\n");
  assert.match(p, /drug .*: no reference/);
  assert.match(p, /unknown ref nope/);
  assert.match(p, /url must be https/);
  assert.match(p, /unknown tool no-such-tool/);
});

test("only plain steps that need no citation go without a reference", () => {
  const bare = [];
  for (const e of data.emergencies) {
    if (!e.recogniseRefs.length) bare.push(e.id + " recognise: " + e.recognise);
    for (const s of e.steps) if (!s.refs.length) bare.push(e.id + ": " + s.t);
  }
  // Each of these is a definition or a first action that carries no number to check. Add one here only on purpose.
  assert.deepEqual(bare, [
    "eclampsia: Call for help. Left lateral, protect the airway, oxygen.",
    "shoulder recognise: The head is born but the shoulders do not follow with gentle traction.",
    "cord recognise: Cord seen or felt at or below the presenting part after the membranes have ruptured."
  ]);
  for (const e of data.emergencies) for (const d of e.drugs) assert.ok(d.refs.length, e.id + " " + d.name + " has a reference");
});

test("house style: no em dash, no 'source' wording, https references with a checked date", () => {
  assert.ok(!/\u2014/.test(RAW), "no em dash");
  assert.ok(!/\bsources?\b/i.test(RAW), "the word source does not appear");
  assert.match(data.checked, /^\d{4}-\d{2}-\d{2}$/);
  for (const [key, r] of Object.entries(data.refs)) assert.match(r.url, /^https:\/\//, key);
  const js = readFileSync("tokos-clinic.js", "utf8");
  assert.ok(!/\u2014/.test(js), "no em dash in the screen text");
  assert.ok(!/["']Sources?\b/.test(js), "the screen says Reference, not Source");
});

test("the values a ward depends on read as the guidelines give them", () => {
  const text = JSON.stringify(data);
  const pph = data.emergencies.find((e) => e.id === "pph");
  const drug = (e, n) => e.drugs.find((d) => d.name === n).dose;
  assert.match(drug(pph, "Tranexamic acid"), /^1 g IV .*within 3 hours/);
  assert.match(drug(pph, "Oxytocin"), /No more than 100 IU in 24 hours/);
  assert.match(drug(pph, "Carboprost"), /250 micrograms IM.*up to 8 doses \(2 mg\)/);
  assert.match(pph.drugs.find((d) => d.name === "Carboprost").caution, /asthma/);
  assert.match(pph.drugs.find((d) => d.name === "Methylergometrine").caution, /hypertension/);
  const ecl = data.emergencies.find((e) => e.id === "eclampsia");
  assert.ok(ecl.steps.some((s) => /respiratory rate above 16.*urine above 100 mL in the last 4 hours/.test(s.t)));
  assert.ok(ecl.steps.some((s) => /10 mL of 10% calcium gluconate/.test(s.t)));
  assert.match(drug(ecl, "Nifedipine"), /never sublingual.*Maximum 120 mg/);
  assert.match(text, /At least 8/);
  assert.match(text, /2-hour value 140 mg\/dL or more/);
});
