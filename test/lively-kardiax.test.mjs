import assert from "node:assert";
import fs from "node:fs";
const js = fs.readFileSync(new URL("../kardiox-screens.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../kardiox-screens.css", import.meta.url), "utf8");
const idx = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

// All 11 tools on home: Analyze + 4 ECG + 6 echo/labs/cases, existing routing only
for (const t of ["Analyze an ECG","Learn ECG atlas","Daily challenge","Quiz mode","History",
  "Echo and POCUS lessons","Patient cases","ProbeLab","AngioLAB","MCQs and drills","Echo calculators"])
  assert(js.includes(t), "missing tool " + t);
for (const tab of ["learn","cases","echo","angio","practice","calc"])
  assert(js.includes('tab: "' + tab + '"'), "missing kx-kardia tab " + tab);
assert(js.includes("TOOL_COUNT = 1 +"), "tool count computed, not typed");
// Real counts, exact, static (no count-up theatrics)
for (const c of ["88 echo lessons","30 cases","74 calculators"]) assert(js.includes(c), c);
assert(!js.includes("data-kx-count"), "no count-up");
// Signature: ECG paper grid + static trace, labelled sample, calibration meta
assert(js.includes("kxU2Grid") && js.includes("kx-u2-trace") && js.includes("Sample trace"));
assert(js.includes("25 mm/s"), "calibration meta");
// Unslop copy: sentence case groups, no shouty/italic-serif lively copy
assert(js.includes('"ECG tools"') && js.includes('"Echo, labs and cases"'));
assert(!js.includes("Read the trace with"), "generic lively lede removed");
assert(!js.includes("kx-liv"), "v1 lively classes gone");

const u2 = css.slice(css.indexOf("unslop KardiaX home"));
assert(u2.length > 500, "u2 css present");
for (const bad of ["linear-gradient","radial-gradient","font-style: italic","text-transform: uppercase",
  "letter-spacing: .08em","box-shadow: 0 8px","\\u2197"])
  assert(!u2.includes(bad), "slop in u2 css: " + bad);
assert(u2.includes("prefers-reduced-motion"), "reduced motion");
assert(u2.includes("min-height: 56px") && u2.includes("width: 44px"), "targets");
assert(!/animation:[^;]*trace/.test(u2), "trace never animated");
assert(idx.includes("kxliv2") && sw.includes("-kxliv2"), "tokens bumped");
console.log("lively-kardiax v2 unslop assertions pass");
