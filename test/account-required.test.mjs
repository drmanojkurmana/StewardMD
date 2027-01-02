import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../account-required.js", import.meta.url), "utf8");
const ctx = { window: {} }; ctx.window.window = ctx.window; vm.runInNewContext(src.replace("typeof window !== \"undefined\" ? window : this", "window"), ctx);
const P = ctx.window.SMD_ACCOUNT_REQUIRED._pure;

test("real accounts count as signed in", () => {
  for (const t of ["google", "email", "apple"]) assert.equal(P.isSignedInAccount({ type: t }), true, t);
  assert.equal(P.isSignedInAccount({ email: "a@b.in" }), true);
});
test("guest and empty never count as signed in", () => {
  assert.equal(P.isSignedInAccount({ type: "guest", expiresAt: Date.now() + 1e6 }), false);
  assert.equal(P.isSignedInAccount({ type: "guest", email: "x@y.in" }), false);
  assert.equal(P.isSignedInAccount({ type: "tester", name: "Tester" }), false, "a session left by the removed tester login");
  assert.equal(P.isSignedInAccount(null), false);
  assert.equal(P.isSignedInAccount({}), false);
  assert.equal(P.isGuestAccount({ type: "guest" }), true);
});
test("index.html loads the guard and never shows the gate close button", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<script src="\/account-required\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /#accountGateClose\{display:none!important\}/);
  assert.match(html, /#guestBlock,#guestBtn\{display:none!important\}/);
});
