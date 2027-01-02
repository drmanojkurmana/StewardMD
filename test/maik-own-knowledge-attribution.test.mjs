// Own-knowledge text the book did not confirm must not open with an invented "Per <guideline>,"
// (iPhone 2026-12-02: eclampsia answer under "not in your offline book" began "Per MoHFW Standard
// Treatment Guideline,").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LOCAL = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
function loadLocal() {
  const win = {
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout,
    Capacitor: { isNativePlatform: () => true, Plugins: {} }
  };
  win.window = win;
  new Function("window", "document", "setTimeout", "clearTimeout", LOCAL)(win, { addEventListener() {} }, win.setTimeout, win.clearTimeout);
  return win.SMD_MAIK_LOCAL;
}

test("a leading 'Per <guideline>,' is dropped and the sentence is capitalised", () => {
  const L = loadLocal();
  assert.equal(L.dropAttribution("Per MoHFW Standard Treatment Guideline, eclampsia loading dose is 4 g."), "Eclampsia loading dose is 4 g.");
  assert.equal(L.dropAttribution("- Per standard international guidelines, atropine first."), "- Atropine first.");
});

test("text that only starts with the letters 'Per' is untouched", () => {
  const L = loadLocal();
  assert.equal(L.dropAttribution("Persistent fever needs a workup."), "Persistent fever needs a workup.");
});

// Lab shorthand must reach the book search as the condition it implies (iPhone 2026-12-02:
// "k 7.2 with ecg changes emergency mx" found no hyperkalaemia passage).
test("searchQuestion spells out potassium/sodium values and mx/abx, but not vitamin K", () => {
  const L = loadLocal();
  assert.match(L.searchQuestion("k 7.2 with ecg changes emergency mx"), /hyperkalaemia.*potassium.*management/);
  assert.match(L.searchQuestion("K+ 2.8 replacement"), /hypokalaemia/);
  assert.match(L.searchQuestion("na 118 confused"), /hyponatraemia/);
  assert.equal(L.searchQuestion("vitamin k 10 mg for INR 9"), "vitamin k 10 mg for INR 9");
  assert.match(L.searchQuestion("first line abx"), /antibiotics/);
});

// Unchecked text never carries a dose (iPhone 2026-12-02: rasburicase 10-20 mg q12h under the own-knowledge heading).
test("stripDoseLines marks unchecked dose sentences, keeps unit-less targets and the rest", () => {
  const L = loadLocal();
  const r = L.stripDoseLines("- For high-risk TLS, rasburicase (10-20 mg IV every 12 hours) is used. Monitor potassium closely.\nTarget INR is 2.5-3.5.");
  assert.match(r.text, /rasburicase \(10-20 mg IV every 12 hours\) is used \(dose not checked: confirm it in the Drug Database\)\./);
  assert.match(r.text, /Monitor potassium closely\.$/m);
  assert.match(r.text, /Target INR is 2\.5-3\.5\.$/m);
  assert.doesNotMatch(r.text, /INR is 2\.5-3\.5 \(dose not checked/);
});

// Heat memory (iPhone 2026-12-04: serious then critical within two answers).
test("heatLevel: serious -> lighter answers; critical -> pause; cool after it clears", () => {
  const L = loadLocal();
  assert.equal(L.heatLevel(), 0);
  L.noteHeat({ thermalEnd: "serious" });
  assert.equal(L.heatLevel(), 1);
  L.noteHeat({ thermalEnd: "critical" });
  assert.equal(L.heatLevel(), 2);
  L.noteHeat({ thermalEnd: "nominal" });
  assert.equal(L.heatLevel(), 0);
  L.noteHeat(null);   // no perf: state unchanged
  assert.equal(L.heatLevel(), 0);
});

// MaiK Clinical 2 (Gemma 4): b11696 does not know the template, so JS writes the turns (measured 2026-12-04).
test("gemma4Turns wraps system and user in Gemma 4 turns only for a chatFormat gemma4 pack", () => {
  const L = loadLocal();
  const a = { prompt: "dose of pcm", system: "You are MaiK.", nPredict: 10 };
  assert.equal(L.gemma4Turns(a), a, "no pack loaded: untouched");
  assert.equal(L.gemma4Turns(a, { chatFormat: "gemma3" }), a, "other packs untouched");
  const g = L.gemma4Turns(a, { chatFormat: "gemma4" });
  assert.equal(g.prompt, "<|turn>system\nYou are MaiK.<turn|>\n<|turn>user\ndose of pcm<turn|>\n<|turn>model\n");
  assert.equal(g.system, "");
  assert.equal(g.nPredict, 10);
  assert.equal(a.system, "You are MaiK.", "the caller's object is not mutated");
});

test("NeoPulse on a critical phone shows the sources without running the model", async () => {
  const L = loadLocal();
  L.noteHeat({ thermalEnd: "critical" });
  const r = await L.webPolish("CAP?", [{ url: "https://www.cdc.gov/cap", title: "CDC", site: "CDC", text: "Amoxicillin 500 mg three times daily for 5 days." }], { pack: "maik-lite", neopulse: true });
  assert.equal(r.polished, false);
  assert.match(r.text, /too hot/);
  L.noteHeat({ thermalEnd: "nominal" });
});
