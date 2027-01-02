/* Numbered lists keep their starting number when bullets or blank lines sit between items,
 * and restart at 1 when a new list begins at 1. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const win = {
  location: { href: "https://stewardmd.in/", search: "" },
  navigator: { onLine: true },
  document: {
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }),
    addEventListener() {},
    querySelector: () => null,
    head: { appendChild() {} }
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  addEventListener() {},
  setTimeout,
  clearTimeout,
  fetch: async () => ({ ok: false })
};
win.window = win;
try {
  new Function("window", "document", "localStorage", "navigator", "location", SRC)(win, win.document, win.localStorage, win.navigator, win.location);
} catch (e) {}
const md = win.SMD_MaiK && win.SMD_MaiK.renderMarkdown;

test("ordered list continues numbering after bullets", () => {
  const input = [
    "1. Energy Management: educate the patient.",
    "2. Symptom-Directed Therapy:",
    "- Orthostatic intolerance: hydration and salt.",
    "- Sleep: optimize sleep hygiene.",
    "3. Monitoring: monitor for relapses.",
    "4. Follow-up: review at 3 months."
  ].join("\n");
  const out = md(input);
  assert.match(out, /<ol><li>Energy Management:.*<\/li><li>Symptom-Directed Therapy:<\/li><\/ol><ul><li>Orthostatic/);
  assert.match(out, /<\/ul><ol start="3"><li>Monitoring:.*<\/li><li>Follow-up:.*<\/li><\/ol>/);
});

test("ordered list that really restarts at 1 emits a fresh list without start", () => {
  const input = [
    "1. First step",
    "2. Second step",
    "",
    "### Next section",
    "1. New list first",
    "2. New list second"
  ].join("\n");
  const out = md(input);
  assert.doesNotMatch(out, /start=/);
  assert.equal((out.match(/<ol>/g) || []).length, 2);
});
