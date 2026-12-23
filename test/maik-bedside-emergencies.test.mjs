// Emergencies typed as findings, the way a doctor types them. 20 of 45 reached no page (shorthand set, 2026-12-24); the look-alikes must not match.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
const CARDS = window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
// The app's own drug list: both guards below ask it, so a test without it proves nothing about the phone.
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
const src = readFileSync(at("/maik-local.js"), "utf8");
new Function("window", "document", src)(window, doc);
const L = window.SMD_MAIK_LOCAL, P = await L.loadProtocols(); await CARDS.answer("dengue", [], () => false);
const page = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id || "";
const ask = async (q) => ((await L.answer({ question: q, asked: q, history: [] }, { pack: "maik-lite" }).catch(() => null)) || {}).text || "";

test("an emergency typed as findings finds its page", () => {
  for (const [id, q] of [["acute-aortic-syndrome","45m sudden tearing chest pain to back, bp diff in arms"],
    ["acute-ischaemic-stroke","65m slurred speech right weakness 1 hour"],
    ["postpartum-haemorrhage","35f heavy bleeding after delivery, uterus soft"],
    ["opioid-overdose","ate unknown tablets, drowsy, pinpoint pupils"],
    ["kerosene-and-hydrocarbon-ingestion","drank kerosene 3 yr old"],
    ["septic-arthritis","swollen painful knee fever cant move"],
    ["testicular-torsion","testis pain sudden 14 yr boy"],
    ["acute-appendicitis","right iliac fossa pain vomiting 20m"],
    ["acute-angle-closure-glaucoma","painful red eye halos vomiting"],
    ["malaria","fever chills every 48 hrs"],
    ["pulmonary-tuberculosis","cough 3 weeks night sweat weight loss"],
    ["anaemia-in-pregnancy","hb 5.2 pregnant 30 wks"],
    ["hanging-and-strangulation","hanging brought gasping"],
    ["acute-heart-failure","SpO2 82 pink frothy sputum bp 210/120"],
    ["acute-urinary-retention","unable to pass urine 70m distended bladder"],
    ["trauma-primary-survey","stab chest tracheal shift absent breath sounds"],
    ["sjs-ten","rash mucosa blister after carbamazepine"],
    ["self-harm-and-suicide-risk","suicidal patient wants to leave"],
    ["abdominal-trauma","25m rta, bp 80/50, distended abdomen"]]) assert.equal(page(q), id, q);
});
test("a look-alike does not", () => {
  for (const [q, id] of [["farmer drowsy, pinpoint pupils, salivation, sweating", "opioid-overdose"],
    ["pontine bleed, pinpoint pupils, unconscious", "opioid-overdose"],
    ["22f right iliac fossa pain vomiting", "acute-appendicitis"],
    ["fever chills, on dialysis catheter", "malaria"],
    ["slurred speech right weakness 1 hour, fully recovered", "acute-ischaemic-stroke"],
    ["slurred speech and left weakness, sugar 40", "acute-ischaemic-stroke"],
    ["6 yr boy slurred speech right weakness 2 hours", "acute-ischaemic-stroke"],
    ["swollen painful knee, known gout, fever, cant walk", "septic-arthritis"],
    ["testicular pain 3 weeks", "testicular-torsion"],
    ["pink frothy sputum after drowning", "acute-heart-failure"],
    ["IV bag hanging, found empty", "hanging-and-strangulation"],
    ["suicidal, consumed 20 tablets of paracetamol", "self-harm-and-suicide-risk"],
    ["chest pain, no tearing, bp same in both arms", "acute-aortic-syndrome"],
    ["hba1c 5.2 pregnant", "anaemia-in-pregnancy"],
    ["pregnant 30 wks hb 6 bleeding heavily", "anaemia-in-pregnancy"],
    ["cataract surgery halos in both eyes painless", "acute-angle-closure-glaucoma"],
    ["period heavy bleeding, uterus bulky", "postpartum-haemorrhage"]]) assert.notEqual(page(q), id, q);
});
test("two emergencies in one line: the words do not decide", () => {
  assert.equal(page("slurred speech right weakness 1 hour, tearing chest pain to back"), "");
});
test("these open on the page's own first steps, without the model", async () => {
  assert.match(await ask("ate unknown tablets, drowsy, pinpoint pupils"), /naloxone[\s\S]*\n- Stimulate, open the airway/);
  assert.match(await ask("stab chest tracheal shift absent breath sounds"), /Tension pneumothorax[^\n]*decompress before imaging/);
  assert.match(await ask("68M tearing chest pain, ECG looks ischaemic. Thrombolyse now?"), /^\*\*No\. Do not give it until aortic dissection is excluded/);
});
