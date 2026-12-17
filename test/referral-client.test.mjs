// Unit tests for referral-flags.js and pure helpers / source invariants of referral.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadFlags(searchStr) {
  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
  };
  globalThis.location = { search: searchStr || "" };
  delete require.cache[require.resolve("../referral-flags.js")];
  return require("../referral-flags.js");
}

test("referral-flags: smd_referral2 defaults ON (owner 2026-12-09), supports localStorage and ?referral2=1 override", () => {
  const F = loadFlags("");
  assert.equal(F.bool("smd_referral2"), true);
  assert.equal(F.get("smd_referral2"), true);
  assert.equal(F.get("unknown_flag"), null);

  F.set("smd_referral2", true);
  assert.equal(F.bool("smd_referral2"), true);
  F.set("smd_referral2", false);
  assert.equal(F.bool("smd_referral2"), false);

  const Fq = loadFlags("?foo=bar&referral2=1");
  assert.equal(Fq.bool("smd_referral2"), true);

  const FqOff = loadFlags("?referral2=0");
  FqOff.set("smd_referral2", true);
  assert.equal(FqOff.bool("smd_referral2"), false, "query param overrides localStorage");
});

test("referral.js pure helpers: normCode, formatShareText, errorText, statusSummary", () => {
  const R = require("../referral.js");
  assert.equal(R.normCode(" ab-cd 2345! "), "ABCD2345");
  assert.equal(R.normCode(null), "");

  const share = R.formatShareText("abcd2345", 30);
  assert.equal(share.title, "Join me on StewardMD");
  assert.match(share.text, /ABCD2345/);
  assert.match(share.text, /30 days/);
  assert.doesNotMatch(share.text, /[—–]/);

  assert.match(R.errorText("self-referral"), /own invite code/i);
  assert.match(R.errorText("referrer-cap-reached"), /monthly invite limit/i);
  assert.match(R.errorText("same-device"), /device/i);
  assert.match(R.errorText("same-email-alias"), /email/i);
  assert.match(R.errorText("already-claimed"), /already been claimed/i);
  assert.match(R.errorText("verification-required", { needsPhone: true, needsClinician: true }), /mobile number and registration/i);
  assert.match(R.errorText("verification-required", { needsPhone: false, needsClinician: true }), /medical registration or college ID/i);

  const sum = R.statusSummary({
    code: "xy987654",
    count: 3,
    daysEarned: 90,
    monthCount: 2,
    maxPerMonth: 10,
    rewardDays: 30,
    pendingCode: "abcd2345",
    verified: { phone: true, clinician: false, ready: false },
  });
  assert.deepEqual(sum, {
    code: "XY987654",
    count: 3,
    daysEarned: 90,
    monthCount: 2,
    maxPerMonth: 10,
    rewardDays: 30,
    claimed: null,
    pendingCode: "ABCD2345",
    phoneVerified: true,
    clinicianVerified: false,
    readyToClaim: false,
  });
});

test("ES5 and copy invariants on referral-flags.js and referral.js", () => {
  for (const file of ["../referral-flags.js", "../referral.js"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(src, /[—–]/, `${file} must not contain em-dash or en-dash`);
    // Strip block and line comments before checking ES5 syntax constraints
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(codeOnly, /(^|[;{}\n])\s*(let|const|class)\s+[A-Za-z_$]/m, `${file} must stay ES5 (no let/const/class)`);
    assert.doesNotMatch(codeOnly, /=>/, `${file} must stay ES5 (no arrow functions)`);
    assert.doesNotMatch(codeOnly, /`/, `${file} must stay ES5 (no template literals)`);
  }
});
