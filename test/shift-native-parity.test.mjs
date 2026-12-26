/* The Watch and Wear OS copies of the pulse patterns match the app's ECG strips. */
import { test } from "node:test"; import assert from "node:assert/strict"; import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const req = createRequire(import.meta.url), S = req("../shift-core.js"), E = req("../codeblue-ecg.js");
test("Swift pulse patterns", () => {
  const sw = readFileSync(new URL("../Packages/StewardMDWatchCore/Sources/StewardMDWatchCore/Models/ShiftModels.swift", import.meta.url), "utf8");
  for (const p of S.PULSES) { const m = sw.match(new RegExp(`id: "${p.id}"[\\s\\S]*?beats: \\[([^\\]]+)\\]`)); assert.deepEqual(m[1].split(",").map(Number), S.beats(E, p.id), p.id); }
});
