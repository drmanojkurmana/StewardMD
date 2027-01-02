/* The 2027-01-02 interaction data update changed two ward checks as a side effect: same-class duplicates
 * stopped firing, and anticoagulant + antiplatelet + NSAID stopped being a hard stop. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SafetyEngine } from "../wardsynq/wardsynq-safety.js";
import { MedicationOrder } from "../wardsynq/wardsynq-model.js";
import { loadStewardMDRulePack, buildRulePack } from "../wardsynq/adapters/wardsynq-rules-stewardmd.js";

const pack = await loadStewardMDRulePack();
const engine = new SafetyEngine({ rulePack: pack });
const ev = (drug, active) => engine.evaluate({ order: MedicationOrder({ patientId: "p1", drug, prescriberId: "dr-1" }), activeMeds: active.map((d) => ({ drug: d })) });
const dup = (v) => v.findings.filter((f) => /therapeutic duplication/i.test(f.message));

test("two medicines of one class are flagged, and only as information", () => {
  for (const [a, b] of [["Amoxicillin", "Ampicillin"], ["Azithromycin", "Clarithromycin"], ["Ciprofloxacin", "Levofloxacin"]]) {
    const v = ev(a, [b]);
    assert.ok(dup(v).length > 0, `${a} with ${b}`);
    assert.ok(dup(v).every((f) => f.disposition === "warn"), `${a} with ${b} must not stop the order`);
  }
});

test("a penicillin with a macrolide is combination therapy, not a duplicate", () => {
  assert.deepEqual(dup(ev("Amoxicillin", ["Clarithromycin", "Warfarin"])), []);
});

test("blood thinner + aspirin + a painkiller of the NSAID group stops the order; heart attack treatment does not", () => {
  const stop = ev("Enoxaparin 40mg", ["Aspirin 75mg", "Ibuprofen 400mg"]);
  assert.equal(stop.allowed, false);
  assert.ok(stop.blocks.some((f) => f.ruleId === "combo-bleeding-triad"));
  assert.equal(ev("Enoxaparin 40mg", ["Aspirin 75mg", "Clopidogrel 75mg"]).blocks.length, 0);
});

test("the rules are built for the wards only: the shared data keeps none, and data that has one is not doubled", () => {
  const raw = JSON.parse(readFileSync(new URL("../data/interaction-rules.json", import.meta.url), "utf8"));
  assert.equal(raw.rules.filter((r) => (r.subjects || []).some((s) => String(s.value).startsWith("epc:"))).length, 0);
  const one = { id: "dup-penicillin_class_antibacterial", type: "duplicate_class", severity: "monitor", subjects: [{ kind: "class", value: "epc:penicillin_class_antibacterial" }], effect: "x" };
  const p = buildRulePack({ ...raw, rules: raw.rules.concat([one]) }, null, { includeUnapprovedSeeds: false });
  assert.equal(p.interactions.filter((r) => r.id === one.id).length, 1);
});
