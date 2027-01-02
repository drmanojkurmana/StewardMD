// "He also has CKD" inside a protocol chat: that protocol's own kidney lines, never the model (it invented unsafe advice, 2026-12-18).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
globalThis.window = globalThis;
let off = null;
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => (k === "smd_maik_kidney" ? off : null), setItem() {}, removeItem() {} } });
const require = createRequire(import.meta.url), C = require("../maik-cards.js"), L = require("../maik-local.js");
const file = (p) => new URL(".." + p, import.meta.url);
globalThis.fetch = async (p) => ({ ok: fs.existsSync(file(p)), json: async () => JSON.parse(fs.readFileSync(file(p), "utf8")) });
const CKD = "he also has chronic kidney disease stage 4", ask = (q, t) => C.answer(q, t ? [{ q: t }] : [], L.continues);

test("kidney lines and whole drug rows come from the protocol, word for word", async () => {
  const p = JSON.parse(fs.readFileSync(file("/kb/clinical-protocols/atrial-fibrillation.json"), "utf8")), r = await ask(CKD, "atrial fibrillation");
  assert.equal(r.id, "atrial-fibrillation");
  for (const n of ["Digoxin", "Apixaban", "Rivaroxaban", "Dabigatran", "Edoxaban"]) { const d = p.drugs.find((x) => x.name === n); assert.ok(r.text.includes(d.dose) && r.text.includes(d.notes), n); }
  assert.match(r.text, /dabigatran is contraindicated if CrCl is below 30/); assert.match(r.text, /not listed here has not been checked/);
  assert.ok(r.refs.length);
});
test("a protocol with no kidney advice says so and names no drug", async () => {
  for (const t of ["acute severe asthma", "leptospirosis"]) { const r = await ask(CKD, t); assert.match(r.text, /no advice specific to kidney disease/, t); assert.doesNotMatch(r.text, /\||renal replacement/, t); }
});
test("the same question in other words", async () => {
  for (const q of ["she has CKD", "patient also has renal failure", "he is on dialysis"]) assert.ok(await ask(q, "community acquired pneumonia"), q);
});
test("everything else keeps its old path", async () => {
  assert.equal(await ask("he also has diabetes", "atrial fibrillation"), null);
  assert.equal(await ask(CKD, "acute kidney injury"), null);
  const r = await ask(CKD); assert.ok(!r || !/in this protocol/.test(r.text), "no history, as in the 539 exam");
  off = "0"; assert.equal(await ask(CKD, "atrial fibrillation"), null); off = null;
});
test("mistakes and referral come from the protocol, word for word", async () => {
  const p = (id) => JSON.parse(fs.readFileSync(file("/kb/clinical-protocols/" + id + ".json"), "utf8")), plain = (s) => s.replace(/\*\*/g, "");
  const cap = p("community-acquired-pneumonia"), pit = cap.sections.filter((s) => s.kind === "pitfalls").flatMap((s) => s.items);
  for (const q of ["what mistakes should I avoid", "common mistakes", "pitfalls?"]) { const r = await ask(q, "community acquired pneumonia"); for (const x of pit) assert.ok(plain(r.text).includes(x), q); assert.doesNotMatch(r.text, /## Drugs and doses/); }
  for (const q of ["when do I refer", "when should I refer him", "referral criteria"]) { const r = await ask(q, "epilepsy"); assert.match(plain(r.text), /Refer to a tertiary epilepsy service/, q); }
  assert.equal(await ask("when do I refer", "dengue fever"), null, "a pregnancy line alone is not the referral advice");
  assert.equal(await ask("drugs to avoid", "community acquired pneumonia"), null, "a drug question is not a pitfalls question");
});
test("pregnancy and liver disease come from the protocol; a silent protocol leaves it to the model", async () => {
  const r = await ask("she is pregnant", "status epilepticus"); assert.match(r.text, /Avoid in liver or mitochondrial disease, under 2 years, pregnancy/); assert.match(r.text, /has not been checked for pregnancy or breastfeeding/);
  assert.match((await ask("he also has cirrhosis", "osteoarthritis")).text, /hepatic impairment or alcohol excess/);
  assert.equal(await ask("she is pregnant", "postpartum hemorrhage"), null);
  assert.equal(await ask("he also has chronic liver disease", "dengue fever"), null);
  assert.equal(await ask("he also has CKD and cirrhosis", "atrial fibrillation"), null);
});
