/* test/wardsynq-assessment-record.test.mjs - what the WardSynQ record SHOWS of an OPD assessment.
 *
 * The record displays the four SOAP sections. 118 of the 130 fields the scribe can fill used to sit only in
 * `raw`, which no screen reads. node --test test/wardsynq-assessment-record.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { sectionsFromAssessment, diagnosesFrom } from "../functions/_wardsynq/migrate-assessment.js";
import { attachGrounding, sanitizeScribeOutput } from "../functions/api/ai/_opd-scribe.js";

globalThis.window = globalThis.window || { addEventListener() {} };
const EMR = createRequire(import.meta.url)("../opd-emr.js");
const text = (s) => [s.subjective, s.objective, s.assessment, s.plan].join("\n");
const FIELDS = Object.keys(EMR._assessPayload({}));

test("every field on the assessment form reaches a section the record shows", () => {
  assert.ok(FIELDS.length > 140);
  const defaults = EMR._assessPayload({});
  const missing = FIELDS.filter((n) => {
    const v = defaults[n] === "N" ? "Y" : defaults[n] === "false" ? "true" : "77";
    return text(sectionsFromAssessment({ ...defaults, [n]: v })) === text(sectionsFromAssessment(defaults));
  });
  assert.deepEqual(missing, [], "a new form field needs a line in migrate-assessment.js FIELDS");
});

test("an untouched form says nothing: the form's own 'No' defaults are not findings", () => {
  assert.equal(text(sectionsFromAssessment(EMR._assessPayload({}))).trim(), "");
});

test("fields land where a clinician looks for them", () => {
  const s = sectionsFromAssessment({ spo2: "96", Weight: "62", home_medications: "Metformin", Diabetes_yesNo: "Y", Diabetes_details: "5 years",
    cvs_exam: "S1 S2 normal", differential_diagnosis: "Dengue", follow_up_advice: "3 days", Known_allergies_details: "Penicillin", pallor: "true", Hypertension_yesNo: "N" });
  assert.match(s.objective, /SpO2 \(%\): 96/); assert.match(s.objective, /Weight \(kg\): 62/); assert.match(s.objective, /S1 S2 normal/); assert.match(s.objective, /Pallor: Yes/);
  assert.match(s.subjective, /Home medications: Metformin/); assert.match(s.subjective, /Diabetes: Yes/); assert.match(s.subjective, /5 years/); assert.match(s.subjective, /Known allergies: Penicillin/);
  assert.match(s.assessment, /Dengue/); assert.match(s.plan, /3 days/);
  assert.ok(!/Hypertension/.test(s.subjective));
});

test("a field the server does not know yet is still shown", () => {
  assert.match(text(sectionsFromAssessment({ brand_new_field: "something said" })), /something said/);
});

test("diagnosesFrom: one per line, blanks and repeats dropped", () => {
  assert.deepEqual(diagnosesFrom("K21.9 - GERD\n\n Hypertension \nhypertension"), ["K21.9 - GERD", "Hypertension"]);
  assert.deepEqual(diagnosesFrom(null), []);
});

test("evidence check works in the language the patient spoke", () => {
  const te = "నాకు మూడు రోజులుగా జ్వరం ఉంది. దగ్గు లేదు";
  const run = (src) => attachGrounding(te, sanitizeScribeOutput({ emrFields: { cc: "Fever x 3 days" }, sources: { cc: src } }), {});
  const ok = run("నాకు మూడు రోజులుగా జ్వరం ఉంది");
  assert.equal(ok.sources.cc, "నాకు మూడు రోజులుగా జ్వరం ఉంది"); assert.deepEqual(ok.ungroundedFields, []);
  assert.deepEqual(run("గుండె నొప్పి చాలా ఎక్కువగా ఉంది").ungroundedFields, ["cc"], "a quote nobody said is caught");
  const hi = attachGrounding("मुझे तीन दिन से बुखार है", sanitizeScribeOutput({ emrFields: { cc: "Fever x 3 days" }, sources: { cc: "मुझे तीन दिन से बुखार है" } }), {});
  assert.deepEqual(hi.ungroundedFields, []);
});

test("the chart itself still never carries native script", () => {
  assert.equal(sanitizeScribeOutput({ emrFields: { cc: "Fever జ్వరం" } }).emrFields.cc, "Fever");
});

test("a vital spoken late in a long consult survives: the translation is not cut at 6000 characters", () => {
  const en = "The patient describes the history in detail. ".repeat(200) + "BP 150/95";
  assert.match(sanitizeScribeOutput({ en }).en, /BP 150\/95$/);
});
