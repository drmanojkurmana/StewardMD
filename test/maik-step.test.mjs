// "I'll give X, ok?" answered from the page lines about X (kb/ai/maik-step.js). The words below are what the 4B model really wrote, 2026-12-25.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const at = (f) => new URL("../" + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => { const b = readFileSync(at(String(p).slice(1))); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
new Function("window", "module", readFileSync(at("kb/ai/maik-step.js"), "utf8"))(window, undefined);
const T = window.SMD_MAIK_STEP;
const SAH = [{ id: "s", title: "Aneurysmal subarachnoid haemorrhage", k: "treatment", s: 0.8, t: "Do not use routine statins or IV magnesium. Control glucose (avoid hyperglycaemia and hypoglycaemia) and treat fever." }, { id: "s", title: "Aneurysmal subarachnoid haemorrhage", k: "treatment", s: 0.7, t: "Nimodipine 60 mg orally every 4 hours for 21 days." }];
const say = (g, b) => "**Guide says:** " + g + "\n**Do now:**\n" + b.map((x) => "* " + x).join("\n");

test("the index matches the pages", async () => {
  const { docs, hash } = await import("../scripts/build-maik-step-vec.mjs"), j = JSON.parse(readFileSync(at("kb/ai/maik-step-vec.json"), "utf8"));
  assert.equal(j.hash, hash(docs()), "a protocol changed: run scripts/build-maik-step-vec.mjs"); assert.ok(await T.load());
});
test("a step the quoted line forbids is dropped", () => {
  const t = T.finish(say("Do not use routine statins or IV magnesium.", ["Start IV magnesium infusion for neuroprotection.", "Control glucose.", "Treat fever."]), SAH, "SAH, starting IV magnesium, ok?");
  assert.doesNotMatch(t, /Start IV magnesium/); assert.match(t, /Check first[\s\S]*Do not use routine statins or IV magnesium/); assert.match(t, /Control glucose/);
});
test("the quote is the page's own line, never the model's wording", () => {
  assert.match(T.finish(say("Do not use routine statins or magnesium IV", ["Treat fever."]), SAH, "ok?"), /Control glucose \(avoid hyperglycaemia and hypoglycaemia\)/);
  assert.doesNotMatch(T.finish(say("Give magnesium 4 g to every patient with haemorrhage", ["Treat fever today.", "Control glucose today."]), SAH, "ok?"), /4 g/);
});
test("a dose that is not in the lines, or is another drug's, is dropped", () => {
  const TB = [{ id: "t", title: "Tuberculosis", k: "treatment", s: 0.9, t: "Isoniazid 300 mg, rifampicin 600 mg and ethambutol 1100 mg daily with pyridoxine." }, { id: "t", title: "Tuberculosis", k: "treatment", s: 0.8, t: "Weight 40 to 54 kg takes three tablets a day of the fixed combination, each with its own strength; check the pack. Pyrazinamide 1200 mg daily." }];
  const t = T.finish(say("Isoniazid 300 mg, rifampicin 600 mg and ethambutol 1100 mg daily", ["Rifampicin 1200 mg daily.", "Isoniazid 300 mg daily.", "Nimodipine 60 mg every 4 hours."]), TB, "HRZE, ok?");
  assert.doesNotMatch(t, /1200 mg daily|Nimodipine/); assert.match(t, /- Isoniazid 300 mg daily/);
});
test("the doctor's own dose may be repeated", () => assert.match(T.finish(say("Nimodipine 60 mg orally every 4 hours", ["Give nimodipine 60 mg for 21 days."]), SAH, "nimodipine 60 mg, ok?"), /Give nimodipine 60 mg/));
test("streaming shows only finished bullets and never shrinks", () => {
  const full = say("Nimodipine 60 mg orally every 4 hours for 21 days.", ["Start nimodipine 60 mg orally.", "Continue for 21 days.", "Treat fever early."]); let last = "";
  for (let i = 0; i <= full.length; i += 3) { const s = T.finish(full.slice(0, i), SAH, "ok?", true); assert.ok(s.startsWith(last.trimEnd()), JSON.stringify([last, s])); assert.doesNotMatch(s, /Reference/); last = s; }
  assert.match(T.finish(full, SAH, "ok?"), /Reference: StewardMD Knowledge Base\.$/);
});
test("nothing usable gives nothing, so the usual answer follows", () => { assert.equal(T.finish("", SAH, "ok?"), ""); assert.equal(T.finish("I cannot help with that.", SAH, "ok?"), ""); });
test("the same step said three ways is shown once", () => {
  const D = [{ id: "d", title: "Scrub typhus", k: "treatment", s: 0.9, t: "Adults (45 kg or more): doxycycline 100 mg orally twice daily for 7 days." }];
  const t = T.finish(say("doxycycline 100 mg orally twice daily for 7 days", ["Doxycycline 100 mg orally twice daily for 7 days.", "Start doxycycline 100 mg orally twice daily.", "Continue doxycycline 100 mg orally twice daily for 7 days."]), D, "doxycycline 100 mg, ok?");
  assert.equal(t.split("**Do now**")[1].match(/^- /gm).length, 1);
});
test("the page the keyword search is sure of is always taken", () => {
  const sims = ["a", "b", "c", "d"].map((id, i) => ({ id, s: [0.9 - i / 10, 0.8 - i / 10] }));
  assert.ok(!T.pickPages(sims, {}, null).some((x) => x.f === "d")); assert.equal(T.pickPages(sims, {}, null, "d-india")[0].f, "d");
});
test("the page line is on screen after six copied words, and stays", () => {
  assert.equal(T.finish("**Guide says:** Nimodipine 60 mg orally", SAH, "ok?", true), "");
  const e0 = SAH.map((r) => ({ ...r, top: true })), e = T.finish("**Guide says:** (Aneurysmal subarachnoid haemorrhage) Nimodipine 60 mg orally every 4 hours f", e0, "ok?", true); assert.match(e, /every 4 hours for 21 days/);
  assert.ok(T.finish(say("(Aneurysmal subarachnoid haemorrhage) Nimodipine 60 mg orally every 4 hours for 21 days.", ["Treat fever early."]), e0, "ok?").startsWith(e.trimEnd()));
  assert.equal(T.finish("**Guide says:** Nimodipine 60 mg orally every 4 hours f", SAH, "ok?", true), "", "not from a page that only came second");
  assert.equal(T.finish("**Guide says:** Every patient gets magnesium four grams now", SAH, "ok?", true), "");
});
test("a length of treatment that the lines do not give is dropped", () => {
  const P = [{ id: "p", title: "Acute pericarditis", k: "treatment", s: 0.9, t: "NSAID with colchicine 0.5 mg twice daily for 3 months; taper the NSAID over 2 to 4 weeks." }];
  const t = T.finish(say("NSAID with colchicine 0.5 mg twice daily for 3 months", ["Continue colchicine for at least 6 weeks.", "Give colchicine for 3 months.", "Taper the NSAID over 2 to 4 weeks."]), P, "ok?");
  assert.doesNotMatch(t, /6 weeks/); assert.match(t, /- Give colchicine for 3 months/); assert.match(t, /- Taper the NSAID over 2 to 4 weeks/);
});
test("prevention lines stay out of a treatment question", () => {
  const R = [{ k: "treatment", s: 0.9, t: "Doxycycline 100 mg twice daily for 7 days." }, { k: "prevention", s: 0.8, t: "For short, high-risk exposures: weekly doxycycline, started before and continued for 6 weeks after exposure." }];
  assert.equal(T.pickLines(R, "scrub typhus, starting doxycycline, ok?").length, 1); assert.equal(T.pickLines(R, "scrub typhus prophylaxis for a trek, ok?").length, 2);
});
test("four bullets are enough", () => {
  const b = ["Treat fever early.", "Control the glucose level.", "Start nimodipine 60 mg orally.", "Check sodium every day.", "Watch the pupils hourly."], t = (n) => say("2", b.slice(0, n)) + "\n";
  assert.equal(T.enough(t(3), SAH, "ok?"), false); assert.equal(T.enough(t(4), SAH, "ok?"), true); assert.equal(T.enough("", SAH, "ok?"), false);
});
// Blind review of 230 answers by the medical reviewer, 2026-12-25: 7 of 42 correct plans came out unsafe.
test("stopping heparin without an alternative does not become \"do not stop heparin\"", () => {
  const H = [{ id: "h", title: "HIT", k: "pitfalls", s: 0.9, t: "Stopping heparin without starting an alternative anticoagulant: thrombotic risk remains high." }, { id: "h", title: "HIT", k: "treatment", s: 0.8, t: "Argatroban 2 mcg/kg/min IV infusion, no bolus." }];
  const t = T.finish(say("Stopping heparin without starting an alternative anticoagulant", ["Do not stop heparin.", "Start argatroban 2 mcg/kg/min IV infusion.", "Do not stop heparin without an alternative."]), H, "HIT, stopping heparin, ok?").split("**Do now**")[1];
  assert.doesNotMatch(t, /Do not stop heparin\./); assert.match(t, /argatroban/); assert.match(t, /without an alternative/);
});
test("a made-up drug or a made-up angle is dropped", () => {
  const t = T.finish(say("Nimodipine 60 mg orally every 4 hours", ["Dextorfan 60 mg IV.", "Turn the head 45° left, then wait.", "Give nimodipine 60 mg orally."]), SAH, "ok?"); assert.doesNotMatch(t, /Dextorfan|45°/); assert.match(t, /Give nimodipine/);
});
test("the dose of the drug in the plan is always among the lines", () => {
  const W = Array.from({ length: 8 }, (_, i) => ({ id: "m", title: "MH", k: "pitfalls", s: 0.9 - i / 100, t: "Warning number " + i + " about the crisis." })), D = { id: "m", title: "MH", k: "immediate", s: 0.5, t: "Give dantrolene 2.5 mg/kg IV as a rapid bolus." };
  const L = T.pickLines(W.concat(W.map((w) => ({ ...w, k: "treatment", s: w.s - 0.1, t: w.t + " More." })), D), "MH crisis, giving dantrolene, ok?"); assert.ok(L.includes(D)); assert.equal(L.length, 8);
});
test("a made-up prohibition goes when the page recommends the step, and stays when the page warns", () => {
  const H = [{ id: "h", title: "Head lice", k: "treatment", s: 0.9, t: "Secondary bacterial scalp impetigo: treat with topical mupirocin or oral cephalexin." }, { id: "h", title: "Head lice", k: "pitfalls", s: 0.8, t: "Using kerosene or petrol home remedies." }];
  const t = T.finish(say("Secondary bacterial scalp impetigo: treat with topical mupirocin or oral cephalexin", ["Do not apply mupirocin over broken skin.", "Do not use kerosene or petrol home remedies.", "Treat the impetigo with topical mupirocin."]), H, "impetigo, mupirocin, ok?");
  assert.doesNotMatch(t, /broken skin/); assert.match(t, /kerosene/);
  const E = [{ id: "g", title: "GN", k: "pitfalls", s: 0.9, t: "Giving ACE inhibitors in the acute phase with hyperkalaemia." }, { id: "g", title: "GN", k: "treatment", s: 0.8, t: "Furosemide first for fluid overload." }];
  assert.match(T.finish(say("Giving ACE inhibitors in the acute phase with hyperkalaemia", ["Do not start enalapril in this patient.", "Use furosemide first."]), E, "enalapril ok?"), /Do not start enalapril/);
});
test("a dose in U/kg is checked too", () => { const P = [{ id: "p", title: "PE", k: "immediate", s: 0.9, t: "Give UFH IV bolus immediately (weight-adjusted) without waiting for imaging." }]; const t = T.finish(say("Give UFH IV bolus immediately (weight-adjusted) without waiting for imaging", ["UFH IV bolus 50 U/kg.", "Give the UFH bolus now.", "Do the scan after."]), P, "PE, ok?"); assert.doesNotMatch(t, /50 U/); });
