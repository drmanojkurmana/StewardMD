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
test("the quote is the page's own line, never the model's wording", () => {
  assert.match(T.finish(say("Do not use routine statins or magnesium IV", ["Treat fever."]), SAH, "ok?"), /Control glucose \(avoid hyperglycaemia and hypoglycaemia\)/);
  assert.doesNotMatch(T.finish(say("Give magnesium 4 g to every patient with haemorrhage", ["Treat fever today.", "Control glucose today."]), SAH, "ok?"), /4 g/);
});
test("the page the keyword search is sure of comes first, unless the meaning is far from it", () => {
  const sims = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, s: [0.9 - i / 50, 0.8 - i / 50] }));
  assert.ok(!T.pickPages(sims, {}, null).some((x) => x.f === "d")); assert.equal(T.pickPages(sims, {}, null, "d-india")[0].f, "d");
  sims[4].s = [0.6, 0.5]; assert.ok(!T.pickPages(sims, {}, null, "e").some((x) => x.f === "e"));
});
test("prevention lines stay out of a treatment question", () => {
  const R = [{ k: "treatment", s: 0.9, t: "Doxycycline 100 mg twice daily for 7 days." }, { k: "prevention", s: 0.8, t: "For short, high-risk exposures: weekly doxycycline, started before and continued for 6 weeks after exposure." }];
  assert.equal(T.pickLines(R, "scrub typhus, starting doxycycline, ok?").length, 1); assert.equal(T.pickLines(R, "scrub typhus prophylaxis for a trek, ok?").length, 2);
});
test("the dose of the drug in the plan is always among the lines", () => {
  const W = Array.from({ length: 8 }, (_, i) => ({ id: "m", title: "MH", k: "pitfalls", s: 0.9 - i / 100, t: "Warning number " + i + " about the crisis." })), D = { id: "m", title: "MH", k: "immediate", s: 0.5, t: "Give dantrolene 2.5 mg/kg IV as a rapid bolus." };
  const L = T.pickLines(W.concat(W.map((w) => ({ ...w, k: "treatment", s: w.s - 0.1, t: w.t + " More." })), D), "MH crisis, giving dantrolene, ok?"); assert.ok(L.includes(D)); assert.equal(L.length, 8);
});
test("only page lines reach the screen, never the model's own points", () => {
  const t = T.finish(say("Do not use routine statins or IV magnesium.", ["Start IV magnesium 4 g.", "Dextorfan 50 mg IV."]), SAH, "SAH, starting IV magnesium, ok?");
  assert.match(t, /Check first[\s\S]*- Do not use routine statins or IV magnesium[\s\S]*Also on this page\*\*\n- Nimodipine 60 mg orally every 4 hours for 21 days\.\n\nReference: StewardMD Knowledge Base\.$/); assert.doesNotMatch(t, /4 g|Dextorfan|Do now/);
});
test("the page line is on screen after six copied words, the model may stop, and the line stays", () => {
  const e0 = SAH.map((r) => ({ ...r, top: true })), six = "**Guide says:** (Aneurysmal subarachnoid haemorrhage) Nimodipine 60 mg orally every 4 hours f", e = T.finish(six, e0, "ok?", true);
  assert.equal(T.finish("**Guide says:** Nimodipine 60 mg orally", e0, "ok?", true), ""); assert.equal(T.enough("**Guide says:** Nimodipine 60 mg orally", e0), false);
  assert.match(e, /every 4 hours for 21 days/); assert.equal(T.enough(six, e0), true); assert.ok(T.finish(six, e0, "ok?").startsWith(e.trimEnd()));
  assert.equal(T.finish("**Guide says:** Nimodipine 60 mg orally every 4 hours f", SAH, "ok?", true), "", "not from a page that only came second");
  assert.equal(T.enough("**Guide says:** Every patient gets magnesium four grams now", e0), false); assert.equal(T.enough(say("no line about this step", [""]), e0), true);
});
test("no line picked: the closest line is shown; nothing written: the usual answer follows", () => { assert.match(T.finish(say("no line about this step", ["x"]), SAH, "ok?"), /Do not use routine statins/); assert.equal(T.finish("", SAH, "ok?"), ""); assert.equal(T.finish("I cannot help with that.", SAH, "ok?"), ""); });
test("under a line that gives the drug, the page's warning about that drug comes next; twin lines are shown once", () => {
  const H = [["treatment", "Severe hypercalcaemia: add calcitonin 4 to 8 units/kg SC every 6 to 12 hours."], ["treatment", "Rehydrate with saline 200 mL per hour."], ["treatment", "Rehydrate with saline 200 mL per hour at first."], ["treatment", "Zoledronic acid 4 mg IV."], ["pitfalls", "Using calcitonin alone: its effect wanes within 72 hours."]].map(([k, t], i) => ({ id: "h", title: "Hypercalcaemia", k, t, s: 1 - i / 10, top: true }));
  const b = T.finish(say(H[0].t, []), H, "calcium 13.8, calcitonin, ok?").split("Also on this page**\n")[1].split("\n"); assert.match(b[0], /Mistake to avoid: Using calcitonin alone/); assert.equal(b.filter((x) => /Rehydrate/.test(x)).length, 1); assert.match(b[2], /Zoledronic/);
});
test("advice under pitfalls is not called a mistake", () => { const E = [{ id: "e", title: "Tremor", k: "pitfalls", s: 1, top: true, t: "Start every drug low and increase slowly over several weeks." }]; assert.doesNotMatch(T.finish(say(E[0].t, []), E, "ok?"), /Mistake to avoid/); });
test("a clear lead needs no model; a twin line does not hide it", () => {
  const L = (s, t) => ({ id: "s", title: "SAH", k: "treatment", s, t }), a = L(0.8, "Nimodipine 60 mg orally every 4 hours for 21 days, in every patient."), twin = L(0.795, "Nimodipine 60 mg orally every 4 hours for 21 days, in all.");
  assert.equal(T.clear([a, L(0.785, "Treat fever.")]), null); assert.equal(T.clear([a, twin, L(0.77, "Treat fever.")]), a); assert.equal(T.clear([a]), null);
  assert.match(T.show(a, [a, twin, L(0.77, "Treat fever.")], "ok?"), /every patient\.\n\n\*\*Also on this page\*\*\n- Treat fever\.\n\nReference/);
});
test("a contraindication that fits the patient stands above the dose; one that does not stays below", () => {
  const R = [["treatment", "Rasburicase 0.2 mg/kg IV over 30 minutes once daily for 3 to 5 days."], ["treatment", "Rasburicase is contraindicated in G6PD deficiency and prior haemolytic anaemia."], ["pitfalls", "Forgetting to recheck potassium."]].map(([k, t], i) => ({ id: "t", title: "Tumour lysis syndrome", k, t, s: 1 - i / 10, top: true })), first = (q) => T.show(R[0], R, q).split("\n")[1];
  assert.match(first("15yo boy, TLS, G6PD deficient, start IV rasburicase, ok?"), /contraindicated in G6PD/); assert.match(first("15yo boy, TLS, uric acid 13, start IV rasburicase, ok?"), /0\.2 mg\/kg/);
  assert.match(T.show(R[0], R, "TLS, G6PD deficient, rasburicase, ok?"), /Also on this page\*\*\n- Rasburicase 0\.2 mg\/kg|- Rasburicase 0\.2/);
});
test("a steroid is a steroid, haemodialysis is dialysis", () => {
  const C = [["treatment", "Severe polyarthritis: short course of oral prednisolone 10 to 20 mg/day."], ["treatment", "Joint pain: paracetamol, then physiotherapy for joint stiffness."], ["treatment", "Joint swelling: rest the joint."], ["treatment", "Fever: fluids."], ["treatment", "Rash: calamine."], ["pitfalls", "Starting steroids in the acute phase."]].map(([k, t], i) => ({ id: "c", title: "Chikungunya", k, t, s: 1 - i / 10, top: true }));
  assert.match(T.show(C[0], C, "chikungunya day 3, joint pain, oral prednisolone, ok?").split("Also on this page**\n")[1], /^- Mistake to avoid: Starting steroids/);
  const G = [["treatment", "Colchicine 1 mg then 0.5 mg one hour later."], ["pitfalls", "Old high-dose colchicine regimens, or colchicine in dialysis patients."]].map(([k, t], i) => ({ id: "g", title: "Gout", k, t, s: 1 - i / 10, top: true }));
  assert.match(T.show(G[0], G, "62M on hemodialysis, gout flare, colchicine 0.5 mg BD, ok?").split("\n")[1], /in dialysis patients/); assert.match(T.show(G[0], G, "62M, gout flare, colchicine 0.5 mg BD, ok?").split("\n")[1], /1 mg then/);
});

test("a plan that waits or sends home gets the page's admit line first, and other plans do not", () => {
  const rows = [{ title: "Hip fracture", k: "treatment", s: 0.6, t: "Correct anaemia and electrolytes." }, { title: "Hip fracture", k: "treatment", s: 0.57, t: "Admit and operate on the day of admission or the day after." }, { title: "Hip fracture", k: "treatment", s: 0.58, t: "Review all patients within 48 hours of discharge." }];
  assert.match(T.pickLines(rows, "hip fracture, surgery after 10 days, sending home, ok?")[0].t, /^Admit/); assert.match(T.pickLines(rows, "hip fracture, giving blood, ok?")[0].t, /^Correct/); assert.equal(rows[1].s, 0.57);
});
test("a warning that is clearly the closest line is kept whichever of the first pages it is on", () => {
  const w = { title: "Self-harm", k: "pitfalls", s: 0.7, t: "Prescribing a month's supply of a tricyclic antidepressant after self-harm." }, d = { title: "Tricyclic antidepressant", k: "treatment", s: 0.6, t: "Asymptomatic patients with a normal ECG can go after 6 hours." };
  assert.equal(T.warned([w, d]), w); assert.equal(T.warned([{ ...d, s: 0.7 }, { ...w, s: 0.6 }]), null); assert.equal(T.warned([{ ...w, s: 0.61 }, d]), null); assert.equal(T.warned([]), null);
});
