import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const screens = readFileSync(new URL("../surgx-screens.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../surgx.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
test("Audio Scribe uses existing on-device voice only", () => {
  assert.match(screens, /engine: "clinical"/);
  assert.match(screens, /SMD_VOICE/);
  assert.match(screens, /Settings > Voice models/);
  assert.doesNotMatch(screens, /engine: "fast"|noCloud: false/);
});
test("mic buttons: main + per-field, cancel, auto-structure", () => {
  for (const a of ["scribemain", "scribecancel", "fieldmic"]) assert.ok(screens.includes(`data-sgx="${a}"`) || screens.includes(`act === "${a}"`), a);
  assert.match(screens, /scribeFinish\(target === "__dictation"\)/);
  assert.match(screens, /provenance\[target\] = "voice"/);
});
test("safety wording preserved", () => {
  assert.match(screens, /never adds a fact/);
  assert.match(screens, /number you did not say is dropped, not corrected/);
  assert.match(screens, /applyExtraction/);
});
test("UI fixes: full-width transcript, sticky never covers, tokens", () => {
  assert.match(css, /\.sgx-dict-text \{[^}]*width: 100%/s);
  assert.match(css, /sgx-notewrap \{ background: var\(--sgx-grouped\)/);
  assert.match(css, /\.sgx-mic \{[^}]*width: 64px; height: 64px/s);
  assert.ok((index.match(/scribe5/g) || []).length >= 2);
});

test("v2 Apple HIG: glass sticky only, grouped content, subtle fill tint", () => {
  assert.match(css, /--sgx-grouped: #F2F2F7/);
  assert.match(css, /sgx-notesec \.sgx-fld \{/);
  assert.match(css, /sgxFill 1\.2s ease-out both/);
  assert.doesNotMatch(css, /--jf/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(screens, /sgx-notetitle/);
  assert.match(screens, /sgx-prog/);
  assert.match(screens, /state\.justFilled\[x\.k\] = i \+ 1/);
});

test("v5 clean orb: mic morphs to solid teal orb in place, no rings/glow/rainbow", () => {
  assert.match(screens, /function micSVG/);
  assert.match(screens, /function orbHTML/);
  assert.doesNotMatch(screens + css, /sgx-stop|sgx-wave|sgxRing|sgxOrbBreath|sgxMicPulse|sgxRise/);
  assert.match(css, /font-optical-sizing: auto/);
  assert.match(css, /"SF Pro Display"/);
  assert.match(css, /\.sgx-mic \{[^}]*background: rgba\(120,120,128,\.16\);[^}]*box-shadow: none/s);
  assert.match(css, /\.sgx-orb \{[^}]*inset: 0; border-radius: 50%[^}]*#0F5E55/s);
  assert.match(css, /\.sgx-mic\.rec \.sgx-orb \{ opacity: 1; transform: scale\(1\); \}/);
  assert.match(css, /\.sgx-fieldmic\.rec \.sgx-orb \{ opacity: 1; transform: scale\(1\); \}/);
  assert.match(css, /@keyframes sgxOrbBars/);
  assert.match(css, /\.sgx-microw \{[^}]*height: 64px/s);
  assert.match(css, /sgx-mictimer:not\(:empty\)::before/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*sgx-orb i[^}]*animation: none/);
});
