// A question about a patient is answered with our page's own sections (kb/ai/maik-page.js). Cases from the 100 ordinary questions of 2026-12-25.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const W = {}; new Function("window", "module", readFileSync(new URL("../kb/ai/maik-page.js", import.meta.url), "utf8"))(W, undefined);
const G = W.SMD_MAIK_PAGE, page = (id) => JSON.parse(readFileSync(new URL(`../kb/clinical-protocols/${id}.json`, import.meta.url)));
const lines = (d) => d.sections.flatMap((s) => s.items), ans = (id, q, kid = false, sims) => { const d = page(id); return G.answer(d, sims || lines(d).map((_, i) => -i / 1000), q, kid); };
const heads = (t) => [...t.matchAll(/^\*\*([^*]+)\*\*$/gm)].map((m) => m[1]).slice(1);

test("every line shown is the page's own", () => {
  for (const [id, q, kid] of [["acute-appendicitis", "21F RIF pain, first steps right now?"], ["epididymo-orchitis", "22M swollen testis, what antibiotic dose and course?"], ["shoulder-dystocia", "McRoberts failed, what next?"], ["scabies", "5yo, permethrin failed, ab next kya karein, what to avoid?", true]]) {
    const d = page(id), own = new Set([...lines(d), ...(d.drugs || []).map((x) => x.name + ": " + x.dose + (x.notes ? ". " + x.notes : ""))]);
    for (const l of ans(id, q, kid).split("\n").filter((x) => x.startsWith("- "))) assert.ok(own.has(l.slice(2)), id + " | " + l);
  }
});
test("the section that was asked for is shown", () => {
  assert.ok(heads(ans("salicylate-poisoning", "24F aspirin overdose, which tests to confirm?")).length); assert.match(ans("spontaneous-pneumothorax", "26M 1.5 cm pneumothorax, stable, admit, refer or discharge?"), /outpatient review every 2 to 4 days/);
  assert.match(ans("epididymo-orchitis", "22M swollen testis, what antibiotic dose and course?"), /\*\*Doses\*\*[\s\S]*Ceftriaxone 1 g IM/); assert.match(ans("acute-appendicitis", "21F RIF pain, first steps right now?"), /pregnancy test/);
  assert.match(ans("shoulder-dystocia", "McRoberts and suprapubic pressure failed: what manoeuvre next?"), /Deliver the posterior arm[\s\S]*Internal rotation/);
});
test("a child's dose is not shown for an adult, nor an adult's for a child", () => {
  const a = ans("tinea-corporis-cruris-india", "34M itchy plaques, which oral antifungal dose?"), c = ans("tinea-corporis-cruris-india", "6yo itchy plaques, which oral antifungal dose?", true); assert.doesNotMatch(a, /\(child, oral\)/); assert.match(c, /\(child, oral\)/); assert.doesNotMatch(c, /\(adult, oral\)/);
});
test("what a question asks for", () => {
  assert.deepEqual(G.asks("which tests confirm this?"), ["tests"]); assert.deepEqual(G.asks("kitne din du?"), ["drugs"]); assert.deepEqual(G.asks("should I admit or discharge?"), ["admit"]); assert.deepEqual(G.asks("ptosis after a bite. what to give and how many vials"), ["drugs"]); assert.deepEqual(G.asks("level pending, what now"), ["first"]); assert.deepEqual(G.asks("mechanism of action of digoxin"), []);
});
test("the search is sure only with a clear lead", () => {
  const L = (a, b, sure) => [{ score: a, sure }, { score: b }]; assert.ok(G.sure(L(1.5, 1.39))); assert.ok(G.sure(L(1.5, 1.45, true))); assert.ok(!G.sure(L(1.5, 1.45))); assert.ok(!G.sure(L(1.4, 1.5, true)));
});
test("the model's choice of page", () => { assert.equal(G.chosen("**Diagnosis:** Diphtheria.\n**Page:** 3 (Diphtheria)", 8), 2); assert.equal(G.chosen("Diagnosis: x\nPage: 12", 8), -1); assert.equal(G.chosen("", 8), -1); });
test("asking and planning are told apart", () => {
  const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" }; globalThis.window = globalThis; globalThis.fetch = async () => ({ ok: false });
  new Function("window", "document", readFileSync(new URL("../maik-local.js", import.meta.url), "utf8"))(window, doc); const f = window.SMD_MAIK_LOCAL.asksOpen;
  for (const q of ["26M pneumothorax, should I admit, refer or discharge?", "64F Ca 13.8, what are the first steps right now?", "ab next kya karein?", "kaunsa test bheju?", "38F TSH 42, starting dose?", "31M hives, BP 76 systolic after ceftriaxone. dose and route", "68M pink froth. first drugs?"]) assert.ok(f(q), q);
  for (const q of ["Ca 13.8, giving calcitonin alone, ok?", "AF, starting diltiazem, theek hai?", "chickenpox, aspirin for fever, can I give it?", "dengue, platelets 18000. Will give platelets?"]) assert.ok(!f(q), q);
});
test("the illness the model named beats a page about something else", () => {
  assert.equal(G.otherName("**Diagnosis:** Diphtheria (grey membrane).\n**Page:** 3", "Enteric fever"), "Diphtheria (grey membrane)."); assert.equal(G.otherName("Diagnosis: Status epilepticus (febrile)\nPage: 2", "Status epilepticus in children"), ""); assert.equal(G.otherName("Diagnosis: Acute ischemic stroke\nPage: 1", "Acute ischaemic stroke"), ""); assert.equal(G.otherName("", "x"), "");
});
test("a page is found by the illness named, also with a word in between", () => {
  const P = [{ id: "s", title: "Sudden hearing loss" }, { id: "v", title: "Sudden loss of vision" }, { id: "y", title: "Yellow oleander poisoning", aliases: ["peeli kaner"] }, { id: "d", title: "Diphtheria" }, { id: "h", title: "Hyperemesis gravidarum" }];
  assert.equal(G.byName("Sudden unilateral sensorineural hearing loss (SSNHL)", P).id, "s"); assert.equal(G.byName("Cardiac glycoside poisoning (yellow oleander)", P).id, "y"); assert.equal(G.byName("Diphtheria", P).id, "d"); assert.equal(G.byName("Acute poisoning", P), null);
});
test("when the model had to choose, the other likely illnesses stand under the title", () => {
  const d = page("tension-type-headache"), t = G.answer(d, lines(d).map(() => 0), "43F worst headache of life, CT normal, what next", false, ["Aneurysmal subarachnoid haemorrhage", "Acute migraine attack"]);
  assert.match(t.split("\n")[1], /^\*\*If it is not this illness, consider:\*\* Aneurysmal subarachnoid haemorrhage, Acute migraine attack$/); assert.doesNotMatch(ans("scabies", "5yo, what next?", true), /not this illness/);
});
test("thanks and goodbye are not clinical questions, unless something follows", async () => {
  globalThis.window = globalThis.window || globalThis; const { createRequire } = await import("node:module"); createRequire(import.meta.url)("../maik-local.js");
  const L = globalThis.window.SMD_MAIK_LOCAL;
  for (const q of ["thanks", "Ok, thank you so much!", "thx doc", "Shukriya", "thank you for the help", "bye", "good night"]) assert.ok(L.isThanks(q) && L.isGreeting(q), q);
  for (const q of ["thanks, what about the dose?", "bypass graft", "thank you, and for a child?", "ok", "hi"]) assert.ok(!L.isThanks(q), q);
});
test("when two illnesses may fit, they are named and no treatment is shown", () => {
  const t = G.unsure("Acute otitis media in adults", "Sudden hearing loss"); assert.match(t, /not sure[\s\S]*Acute otitis media in adults[\s\S]*Sudden hearing loss/); assert.doesNotMatch(t, /\d ?mg/);
});
test("a page's short name keeps the illness", () => {
  assert.equal(G.short("Acute (decompensated) heart failure and pulmonary oedema"), "Acute heart failure and pulmonary oedema"); assert.equal(G.short("Dengue: assessment (India)"), "Dengue"); assert.equal(G.short("Acute appendicitis (adult)"), "Acute appendicitis");
});
test("the example messages match their vectors, and every page has some", async () => {
  const at = (f) => new URL("../" + f, import.meta.url), { docs } = await import("../scripts/build-maik-page-vec.mjs"), { hash } = await import("../scripts/build-maik-step-vec.mjs");
  const j = JSON.parse(readFileSync(at("kb/ai/maik-page-vec.json"))), have = new Set(j.pages.map((p) => p[0]));
  assert.equal(j.hash, hash(docs()), "the messages changed: run scripts/build-maik-page-vec.mjs"); assert.equal(readFileSync(at("kb/ai/maik-page-vec.i8")).length, j.dims * j.pages.reduce((n, p) => n + p[1], 0));
  for (const p of JSON.parse(readFileSync(at("kb/clinical-protocols/index.json"))).protocols) assert.ok(have.has(p.id), p.id + " has no message in scripts/maik-page-cases.txt");
});
test("a line that says what to do is never listed under Avoid", () => {
  for (const l of ["No IV access: buccal midazolam (10 mg in adults)", "No visual or other cranial ischaemic symptoms: prednisolone 40 to 60 mg orally once daily", "No previous bacteriology: amoxicillin 500 mg three times daily"]) assert.ok(!G.forbids(l), l);
  for (const l of ["Do not give aspirin", "Avoid NSAIDs", "No aspirin, NSAIDs, steroids or intramuscular injections", "Never stop steroids suddenly"]) assert.ok(G.forbids(l), l);
  const gca = ans("giant-cell-arteritis", "71yo new headache, jaw claudication and blurred vision, what to avoid"), a = (gca.split("**Avoid**")[1] || "").split("\n\n**")[0]; assert.doesNotMatch(a, /prednisolone 40 to 60 mg orally once daily/);
});
test("the drugs a page shows are checked for this patient", async () => {
  const { createRequire } = await import("node:module"); globalThis.window = globalThis; createRequire(import.meta.url)("../maik-local.js"); const L = globalThis.SMD_MAIK_LOCAL, C = JSON.parse(readFileSync(new URL("../kb/ai/drug-cautions.json", import.meta.url)));
  const f0 = globalThis.fetch, l0 = globalThis.SMD_DRUGLINK; globalThis.fetch = async () => ({ ok: true, json: async () => C });
  const known = ["sumatriptan", "timolol", "methylergometrine", "metoclopramide"]; globalThis.SMD_DRUGLINK = { drugsIn: (t) => known.filter((g) => new RegExp(g, "i").test(t)).map((g) => ({ generic: g, name: g })) };
  const d = { title: "Postpartum haemorrhage (PPH)", population: "Pregnancy" }, bad = async (q, t, p) => ((await L.pageDrugs(q, "", t, p || d)) || { bad: [] }).bad.sort();
  try {
    assert.deepEqual(await bad("28F asthmatic with severe pre-eclampsia, bleeding after delivery", "carboprost 250 mcg IM, methylergometrine 0.2 mg IM"), ["carboprost", "methylergometrine"]);
    assert.deepEqual(await bad("28F bleeding after delivery", "carboprost 250 mcg IM"), []);
    assert.deepEqual(await bad("61F migraine, uncontrolled hypertension", "SC sumatriptan or metoclopramide", { title: "Acute migraine attack (adult)" }), ["sumatriptan"]);
    assert.ok((await bad("31yo pregnant, diabetic retinopathy", "ACEi/ARB preferred, statin therapy", { title: "Diabetic retinopathy" })).length >= 2);
    const names = async (q, t, p) => (await bad(q, t, p)).map((x) => x.toLowerCase()).sort();
    assert.match((await L.pageDrugs("80M on apixaban, stroke 2 hours", "", "IV tenecteplase 0.25 mg/kg", { title: "Acute ischaemic stroke" })).text, /Tenecteplase\*\*, this patient takes a direct blood thinner/); assert.deepEqual(await names("80M stroke 2 hours", "IV tenecteplase 0.25 mg/kg", { title: "Acute ischaemic stroke" }), []);
    assert.deepEqual(await bad("24F PCOS, planning pregnancy next year", "statin therapy", { title: "Polycystic ovary syndrome" }), []); assert.ok((await bad("24F PCOS, pregnant 8 weeks", "statin therapy", { title: "Polycystic ovary syndrome" })).length);
    assert.deepEqual(await bad("58F on warfarin, severe headache", "an NSAID, then metoclopramide", { title: "Acute migraine attack (adult)" }), ["ibuprofen"]);
    assert.deepEqual(await bad("58M gout flare, CKD stage 3", "an NSAID", { title: "Gout" }), ["ibuprofen"]); assert.deepEqual(await bad("58M gout flare", "an NSAID", { title: "Gout" }), []);
    globalThis.SMD_DRUGLINK = { drugsIn: () => [{ generic: "potassium chloride", name: "Potassium Chloride" }, { generic: "calcium chloride", name: "Calcium Chloride" }, { generic: "electrolytes", name: "Electrolytes" }] };
    assert.equal(await L.pageDrugs("66M dialysis, K 7.2, wide QRS", "", "Give IV calcium. Stop potassium. Check electrolytes.", { title: "Hyperkalaemia" }), null);
    globalThis.SMD_DRUGLINK = { drugsIn: (t) => known.filter((g) => new RegExp(g, "i").test(t)).map((g) => ({ generic: g, name: g })) };
    assert.deepEqual(await bad("73F asthma, eye pain", "topical timolol 0.5%", { title: "Acute angle-closure crisis" }), ["timolol"]);
  } finally { globalThis.fetch = f0; globalThis.SMD_DRUGLINK = l0; }
});
test("the page search also reads today's problem without the old illness", () => {
  assert.doesNotMatch(G.today("70M with COPD, ascending leg weakness since yesterday, absent knee jerks"), /COPD/); assert.match(G.today("70M with COPD, ascending leg weakness since yesterday, absent knee jerks"), /ascending leg weakness/);
  assert.doesNotMatch(G.today("76yo man on warfarin, 8h old open tibia fracture at night CHC"), /warfarin|CHC/);
  for (const q of ["62M known COPD, which inhaler?", "45F on warfarin, what next?"]) assert.equal(G.today(q), q);
});
test("the page's own lines about this patient's other illness are shown first, word for word", () => {
  const d = { title: "Rhabdomyolysis", summary: "", drugs: [{ name: "Furosemide", dose: "20 mg IV", notes: "Only for fluid overload" }], sections: [
    { kind: "immediate", title: "First steps", items: ["Give 1 litre saline an hour.", "In heart failure, give 250 mL boluses and reassess."] },
    { kind: "investigations", title: "Tests", items: ["Baseline ECG and potassium.", "Creatine kinase."] },
    { kind: "special", title: "Special groups", items: ["Pregnancy: discuss with obstetrics.", "HIV: check the ART for statin interactions."] }] };
  const chf = G.answer(d, [], "82F found on floor, CK 18000, heart failure, what to watch for?", false);
  assert.match(chf, /On this page for this patient\*\*\n- In heart failure, give 250 mL/); assert.equal(chf.split("In heart failure, give").length, 2); assert.doesNotMatch(chf, /HIV/);
  assert.doesNotMatch(G.answer(d, [], "82F CK 18000, no heart failure, first steps?", false), /for this patient/);
  const man = G.answer(d, [], "40M with HIV, CK 18000, first steps?", false); assert.match(man, /HIV: check the ART/); assert.doesNotMatch(man, /Pregnancy/); assert.match(man, /Check before treating\*\*\n- Baseline ECG/);
  assert.doesNotMatch(G.answer({ ...d, title: "Heart failure" }, [], "60F heart failure, first steps?", false), /for this patient/);
});
test("a medicine the doctor names always shows its own dose row; a symptom word does not", () => {
  const d = { title: "Benzodiazepine poisoning", summary: "", drugs: [{ name: "Flumazenil (child)", dose: "0.01 mg/kg IV" }, { name: "Activated charcoal", dose: "1 g/kg" }], sections: [{ kind: "immediate", title: "First steps", items: ["Support the airway.", "Drowsiness alone: observe."] }] };
  const t = G.answer(d, [], "4yo took lorazepam, drowsiness, what flumazenil dose?", true); assert.match(t, /The medicine you asked about\*\*\n- Flumazenil \(child\): 0\.01 mg\/kg IV/); assert.equal(t.split("Flumazenil (child)").length, 2);
  assert.doesNotMatch(G.answer(d, [], "4yo drowsiness after tablets, first steps?", true), /you asked about/);
});
test("a page is also chosen by its exact words, and the word list matches the pages", async () => {
  const { build } = await import("../scripts/build-maik-page-words.mjs"), W = JSON.parse(readFileSync(new URL("../kb/ai/maik-page-words.json", import.meta.url), "utf8"));
  assert.deepEqual(W, JSON.parse(JSON.stringify(build())), "a page or a message changed: run node scripts/build-maik-page-words.mjs");
  const best = (q) => Object.entries(G.words(q, W)).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(best("32F 37 weeks, cord felt in vagina with fetal HR 90"), "umbilical-cord-prolapse"); assert.equal(best("nocturnal wheeze on salbutamol").startsWith("asthma") || best("nocturnal wheeze on salbutamol").includes("asthma"), true);
  assert.deepEqual(G.words("constructor toString", W), {}); assert.deepEqual(G.words("", W), {});
});
test("treatment lines are added only when treatment was asked for", () => {
  const d = { title: "Obesity", summary: "", drugs: [], sections: [{ kind: "escalate", title: "Refer", items: ["Refer if BMI is 40 or more."] }, { kind: "treatment", title: "Drugs", items: ["Naltrexone-bupropion is an option.", "Orlistat with meals.", "Diet and activity.", "Semaglutide weekly.", "Tirzepatide weekly.", "Set a 5% target.", "Review at 3 months."] }] };
  assert.doesNotMatch(G.answer(d, [], "45F BMI 36, should I refer or manage at the PHC?", false), /Naltrexone/);
});
test("Hindi and \"is safe?\" questions are seen as asking", () => {
  for (const [q, w] of [["34M chest pain, EF 35%. Pehle kya karna hai?", "first"], ["55M on glargine, fasting. Kya dhyan rakhna hai?", "watch"], ["58F asthma, pulse 152, which rate-control drugs must be avoided?", "avoid"], ["19yo acne, benzoyl peroxide se kaam nahi kar raha, ab kya karein?", "next"], ["52F dry eyes, which lubricant drops, how often?", "drugs"], ["69M agitated, what are my first PADIS steps now?", "first"], ["42M fever and rash, ab kya karein?", "first"]]) assert.ok(G.asks(q).includes(w), q);
  assert.deepEqual(G.asks("starting amoxicillin 500 mg for 5 days"), []);
});
test("a child is not shown a line for adults, and plain doses are called adult doses", () => {
  const d = { title: "Orbital cellulitis", summary: "", population: "All ages", drugs: [], sections: [{ kind: "immediate", title: "First steps", items: ["Empiric IV (adults): ceftriaxone 2 g IV.", "Children: ceftriaxone 50 mg/kg IV.", "Co-trimoxazole 960 mg twice daily."] }] };
  const k = G.answer(d, [], "6-year-old eyelid swelling, first steps?", true); assert.doesNotMatch(k, /2 g IV/); assert.match(k, /50 mg\/kg/); assert.match(k, /\*\*This is a child:\*\*/);
  const a = G.answer(d, [], "40M eyelid swelling, first steps?", false); assert.match(a, /2 g IV/); assert.doesNotMatch(a, /This is a child/);
  assert.doesNotMatch(G.answer({ ...d, sections: [{ kind: "immediate", title: "First steps", items: ["Ceftriaxone 50 mg/kg IV.", "Keep SpO2 above 94%."] }] }, [], "6-year-old, first steps?", true), /This is a child/);
});
test("an adult page shown for a child says so first", () => {
  const d = { title: "Paracetamol overdose", summary: "", population: "Adults", drugs: [], sections: [{ kind: "immediate", title: "First steps", items: ["Take a level at 4 hours."] }] };
  assert.match(G.answer(d, [], "2-year-old, first steps?", true), /^[^\n]*\n\*\*This page is written for adults/); assert.doesNotMatch(G.answer(d, [], "40M, first steps?", false), /written for adults/);
  assert.doesNotMatch(G.answer({ ...d, population: "Adults and children" }, [], "2-year-old, first steps?", true), /written for adults/);
});
test("the page rules for children: no newborn page for a schoolchild, no febrile seizure page without a fever", () => {
  const src = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8"), re = (name) => new Function("return " + new RegExp("\\b" + name + " = (/.*?/i)\\.test\\(q\\)").exec(src)[1])();
  const years = re("years"), hot = re("hot"), tiny = re("tiny");
  for (const q of ["5-year-old with blood sugar 38", "6yo fits", "4 saal ka"]) assert.ok(years.test(q) && !tiny.test(q), q);
  for (const q of ["3-day-old baby", "preterm 1.2 kg", "2 weeks old"]) assert.ok(tiny.test(q), q);
  for (const q of ["2yo fever and fits", "fits, temp 102", "bukhar ke saath jhatke", "103F, seizing"]) assert.ok(hot.test(q), q);
  for (const q of ["6-year-old, fits for 10 minutes, what drug and dose?", "8yo epilepsy, seizing"]) assert.ok(!hot.test(q), q);
});

test("for a plan, the model's page is taken only when the search scored it close to the first", () => {
  const L = [{ score: 1.9 }, { score: 1.85 }, { score: 1.7 }], say = (n) => "Diagnosis: acute severe asthma\nPage: " + n;
  assert.equal(G.near(L, say(2)), 1); assert.equal(G.near(L, say(3)), 0); assert.equal(G.near(L, say(1)), 0); assert.equal(G.near(L, say(0)), 0); assert.equal(G.near(L, say(9)), 0); assert.equal(G.near(L, ""), 0); assert.equal(G.near(L, null), 0);
});
