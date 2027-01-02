/* PrepNucleus account scope (prep-acct.js): progress follows the account, never the phone.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-acct.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { adopt, ACTIVE, OWNER, PRE } = require("../prep-acct.js");

function store(init = {}) {
  const m = { ...init };
  return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
}
const prog = (n) => JSON.stringify({ v: 1, days: { 1: n } });

test("first account claims the progress that was on the phone before; a copy is kept", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  const r = adopt(ls, "A");
  assert.deepEqual(r, { changed: true, claimed: true });
  assert.equal(ls.getItem(ACTIVE), prog(60));
  assert.equal(ls.getItem(OWNER), "A");
  assert.equal(ls.getItem(PRE + "legacy"), prog(60));
});

test("a second account never sees the first account's progress", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  adopt(ls, "A");
  const r = adopt(ls, "B");
  assert.equal(r.changed, true); assert.equal(r.claimed, false);
  assert.equal(ls.getItem(ACTIVE), null);
  assert.equal(ls.getItem(PRE + "A"), prog(60));
  assert.equal(ls.getItem(OWNER), "B");
});

test("switching back restores each account's own progress", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  adopt(ls, "A"); adopt(ls, "B");
  ls.setItem(ACTIVE, prog(7));          // B studies
  adopt(ls, "A");
  assert.equal(ls.getItem(ACTIVE), prog(60));
  adopt(ls, "B");
  assert.equal(ls.getItem(ACTIVE), prog(7));
  assert.equal(ls.getItem(PRE + "A"), prog(60));
});

test("same account again changes nothing", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  adopt(ls, "A");
  assert.equal(adopt(ls, "A").changed, false);
  assert.equal(ls.getItem(ACTIVE), prog(60));
});

test("sign-out stashes and clears; signing back in restores", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  adopt(ls, "A");
  assert.equal(adopt(ls, null).changed, true);
  assert.equal(ls.getItem(ACTIVE), null);
  assert.equal(ls.getItem(PRE + "A"), prog(60));
  adopt(ls, "A");
  assert.equal(ls.getItem(ACTIVE), prog(60));
});

test("the claim happens once: progress made signed out does not go to a later account", () => {
  const ls = store({ [ACTIVE]: prog(60) });
  adopt(ls, "A"); adopt(ls, null);
  ls.setItem(ACTIVE, prog(3));          // guest session
  adopt(ls, "B");
  assert.equal(ls.getItem(ACTIVE), null);
  assert.equal(ls.getItem(PRE + "legacy"), prog(3));
});

test("a fresh phone with no progress: first sign-in starts empty and owns it", () => {
  const ls = store();
  assert.equal(adopt(ls, "A").changed, true);
  assert.equal(ls.getItem(ACTIVE), null);
  assert.equal(ls.getItem(OWNER), "A");
  assert.equal(adopt(ls, null).changed, true);
  assert.equal(adopt(ls, null).changed, false);
});
