// A spaced-out decimal ("2. 5-3. 5") is one claim, not three (iPhone 2026-12-02: the mechanical
// mitral valve INR 2.5-3.5 was shown as "target INR is 2." plus "5-3." and "5.").
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function load() {
  const ctx = { window: {}, console };
  ctx.self = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../kb/ai/maik-grounding.js", import.meta.url), "utf8"), ctx);
  return ctx.window.SMD_MAIK_GROUND;
}

test("a decimal spaced out by the model stays one claim", () => {
  const G = load();
  const parts = G.splitClaims("For a mechanical mitral valve, the target INR is 2. 5–3. 5.").map((c) => c.text);
  assert.equal(parts.length, 1);
});

test("a normal decimal range stays one claim", () => {
  const G = load();
  assert.equal(G.splitClaims("The target INR is 2.5–3.5.").length, 1);
});

test("real sentence breaks after numbers still split", () => {
  const G = load();
  const parts = G.splitClaims("Give 1 g IV. Repeat at 6 hours. Then stop.").map((c) => c.text);
  assert.equal(JSON.stringify(parts), JSON.stringify(["Give 1 g IV.", "Repeat at 6 hours.", "Then stop."]));
});
