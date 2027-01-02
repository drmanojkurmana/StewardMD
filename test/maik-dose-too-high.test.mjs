import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../home.js", import.meta.url), "utf8");
const body = src.slice(src.indexOf("function maikTopSingleMg"), src.indexOf("var dose = String(drug.dose"));
const { tooHigh } = new Function(body + "; return { tooHigh: maikDoseTooHigh };")();
const pcm = { dose: "650 mg–1 g PO/IV every 6 h. Max 4 g/day (3 g if hepatic risk, low weight or frail). IV, 50 kg or more: 1 g every 6 h or 650 mg every 4 h. IV, under 50 kg: 15 mg/kg every 6 h or 12.5 mg/kg every 4 h, max 75 mg/kg/day." };

test("a dose far above the Drug Index's largest single dose is flagged on the card (iPhone 2026-12-23)", () => {
  assert.ok(tooHigh(pcm, "Dose of paracetamol 5 grams once in adult?"));
  assert.ok(tooHigh({ dose: "Anaphylaxis: 0.5 mg IM, repeat every 5 min" }, "Give 1 gram adrenaline IV in anaphylaxis?"));
});
test("usual doses, weights and daily maximums are not flagged", () => {
  for (const q of ["paracetamol 1 g iv", "paracetamol dose 60 kg", "paracetamol 650 mg", "paracetamol dose"]) assert.equal(tooHigh(pcm, q), "", q);
});
