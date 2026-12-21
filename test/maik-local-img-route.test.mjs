// An on-device (Kompact) photo question must skip Edge/casual/clarify routes exactly like a MaiK Cloud one,
// or "What does this show?" never reaches the model (owner report 2026-12-22).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../home.js", import.meta.url), "utf8");

test("image-question flag counts on-device attached images, not only cloud ones", () => {
  const line = src.split("\n").find((l) => l.includes("var _cloudImgQ = false;"));
  assert.ok(line, "flag line exists");
  assert.match(line, /cloudPending\(\)\.length/);
  assert.match(line, /attached\(\)\.length/);
});

test("the flag still forces the clinical route and skips Edge", () => {
  assert.match(src, /var _skipEdge = [^;]*_cloudImgQ/);
  assert.match(src, /if \(_cloudImgQ && route\.kind !== "clinical"\) route = \{ kind: "clinical" \};/);
});
