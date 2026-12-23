// An unchecked dose is shown with a warning AND the drug database's own dose (owner 2026-12-18). iPhone: status epilepticus, then "she is
// pregnant", and the model wrote lorazepam 2 mg/kg, maximum 40 mg.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const RULES = JSON.parse(gunzipSync(readFileSync(new URL("../data/dose-rules.json.gz", import.meta.url)))).drugs;
const FORMULARY = Function("return [" + read("drugs.js").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")();
function local(change) {
  const win = {
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, setTimeout, clearTimeout,
    Capacitor: { isNativePlatform: () => true, Plugins: {} },
    MEDDRUGS: { _list: FORMULARY },
    SMD_DOSECALC: { load: () => Promise.resolve(), find: (n) => RULES.find((d) => d.n.toLowerCase() === String(n).toLowerCase()) || null }
  };
  win.window = win;
  if (change) change(win);
  const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
  new Function("window", "document", read("drug-lexicon.js"))(win, doc);
  new Function("window", "module", read("drug-link.js"))(win, undefined);
  new Function("window", "document", "setTimeout", "clearTimeout", read("maik-local.js"))(win, doc, setTimeout, clearTimeout);
  return win.SMD_MAIK_LOCAL;
}
const L = local(), WRONG = "Give intravenous **lorazepam 2 mg/kg** over 1-2 minutes (maximum **40 mg**).";

test("the database's status epilepticus dose, not the anxiety dose, sits beside an invented one", async () => {
  const s = await L.dbDoses(WRONG, { question: "status epilepticus in pregnancy", history: [] });
  assert.match(s, /^## Doses from the StewardMD Drug Database\n- \*\*Lorazepam\*\*: Status epilepticus: 4 mg slow IV/);
  assert.doesNotMatch(s, /2 mg\/kg|40 mg/);
  assert.match(s, /MaiK wrote below are not checked/);
});

test("an illness the database has no row for leaves that drug out, never another illness's dose (iPhone 2026-12-23)", async () => {
  const s = await L.dbDoses("Furosemide 900 mg IV stat.", { question: "treatment of gout", history: [] });
  assert.doesNotMatch(s, /Furosemide|no dose listed/);
});

test("an adult dose is never given as a child's", async () => {
  const s = await L.dbDoses(WRONG, { question: "status epilepticus in a 4 year old", history: [] });
  assert.match(s, /Lorazepam/);
  assert.doesNotMatch(s, /4 mg IV/);
});

test("a drug without a figure, and text without a drug, add nothing", async () => {
  assert.equal(await L.dbDoses("Consider lorazepam early.", { question: "seizure" }), "");
  assert.equal(await L.dbDoses("Give 500 ml of fluid.", { question: "shock" }), "");
});

test("the dose calculator is fetched when it has not been opened yet", async () => {
  const find = (n) => RULES.find((d) => d.n.toLowerCase() === n) || null;
  let asked = "";
  const M = local((win) => { win.SMD_DOSECALC = { open() {} }; win.SMD_LAZY_BOOT = { load: (g) => { asked = g; win.SMD_DOSECALC = { load: () => Promise.resolve(), find }; return Promise.resolve(); } }; });
  assert.match(await M.dbDoses("Rasburicase 10 mg IV every 12 hours.", { question: "tumour lysis syndrome", history: [] }), /Rasburicase\*\*: .*tumour lysis.*0\.2 mg\/kg/);
  assert.equal(asked, "dose_calc");
});

test("a dose whose drug is named in the sentence before is looked up too", async () => {
  const s = await L.dbDoses("Allopurinol is the first-line agent. Start before chemotherapy. The usual adult dose is 300 mg four times daily.", { question: "allopurinol dose", history: [] });
  assert.match(s, /\*\*Allopurinol\*\*: /);
});

test("a dose question that names no illness shows the database rows, not 'no dose listed for this illness'", async () => {
  const s = await L.dbDoses("Furosemide 900 mg IV stat.", { question: "furosemide loading dose for 80 kg", history: [] });
  assert.doesNotMatch(s, /no dose listed for this illness/);
  assert.match(s, /\*\*Furosemide\*\*: /);
});

test("app section names are taken out of the question before the model sees it (iPhone 2026-12-23)", () => {
  assert.equal(L.appClean("PrepNucleus quiz on pharmacology"), "quiz on pharmacology");
  assert.equal(L.appClean("PrepNucleus: microbiology high yield on dengue"), "microbiology high yield on dengue");
  assert.equal(L.appClean("ask MaiK about dengue"), "ask about dengue");
  assert.equal(L.appClean("dengue fever management"), "dengue fever management");
  assert.equal(L.appClean("PrepNucleus"), "PrepNucleus");
});
