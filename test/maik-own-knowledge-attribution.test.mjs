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
