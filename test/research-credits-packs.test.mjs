// ResearchMD credits screen must order the packs billing really sells (2026-12-27). The server sends the billing
// table as an object { boost: { mt, amount } }; the screen read only arrays, fell back to tokens_50k, and the
// order route refused every purchase with 400.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { plans } from "../functions/api/billing/[[path]].js";

function load() {
  const w = { SMD_RESEARCH: {}, console };
  w.window = w; vm.createContext(w);
  vm.runInContext(readFileSync(new URL("../research-screen-credits.js", import.meta.url), "utf8").replace(/\(this\)\s*;?\s*$/, "(window);"), w);
  return w;
}

test("server pack table (object) becomes the list the order route accepts", () => {
  const w = load(), norm = w.SMD_RESEARCH._normalizeResearchPacks;
  assert.equal(typeof norm, "function");
  const server = plans({}).tokens;
  const list = norm(server);
  assert.equal(JSON.stringify(list.map((p) => p.pack)), JSON.stringify(["boost", "plus", "power"]));
  for (const p of list) {
    assert.ok(server[p.pack], p.pack + " is a key billing accepts");
    assert.equal(p.inr, server[p.pack].amount / 100);
    assert.equal(p.tokens, server[p.pack].mt);
  }
  assert.equal(norm(null).length, 0);
  assert.equal(norm([{ pack: "x" }]).length, 1, "an array still works");
});

test("offline fallback uses real billing keys, never tokens_50k", () => {
  const src = readFileSync(new URL("../research-screen-credits.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /tokens_50k|tokens_200k|tokens_500k/);
  for (const k of Object.keys(plans({}).tokens)) assert.match(src, new RegExp('pack: "' + k + '"'));
});
