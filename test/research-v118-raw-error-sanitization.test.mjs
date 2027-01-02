/* test/research-v118-raw-error-sanitization.test.mjs
 * Raw server/JS error text must never reach ResearchMD users (v118):
 * stripRawErrorText (research.js, exposed as SMD.stripRawErrorText) drops
 * JS engine messages, permission codes, connectivity codes and raw HTTP /
 * status numbers, while plain English guidance passes through untouched.
 * errHtml never renders "(HTTP <status>)", even in the collapsed support
 * details. The manuscript and checklist receivers route every server error
 * message through a cleanErrMsg helper (SMD.stripRawErrorText when present,
 * a local fallback otherwise) instead of interpolating raw err.message.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SMD = require("../research.js");
const ROOT = process.cwd();

test("stripRawErrorText is exposed on SMD and strips raw JS/server leaks", () => {
  assert.equal(typeof SMD.stripRawErrorText, "function");
  const strip = SMD.stripRawErrorText;
  const rawLeaks = [
    "Cannot read properties of undefined (reading 'manuscript')",
    "Cannot read property 'title' of null",
    "permission-denied",
    "Missing or insufficient permissions. PERMISSION_DENIED",
    "HTTP 500 Internal Server Error",
    "403",
    "TypeError: x is not a function",
    "foo is not defined",
    "undefined is not an object",
    "null is not an object",
    "Request failed with status 503",
    "ECONNREFUSED 127.0.0.1",
    "connect ETIMEDOUT 10.0.0.1:443",
    "getaddrinfo ENOTFOUND api.example.internal",
    "Error: something broke\n    at Object.<anonymous> (app.js:10:5) - stack trace",
    "failed with code: 500",
    "Request failed (502)",
    "500 Internal Server Error",
    "Cannot read properties of undefined"
  ];
  for (const raw of rawLeaks) {
    assert.equal(strip(raw), "", `expected strip to blank: ${raw}`);
  }
});

test("stripRawErrorText preserves plain English guidance", () => {
  const strip = SMD.stripRawErrorText;
  assert.equal(strip("Check your connection and try again."), "Check your connection and try again.");
  assert.equal(
    strip("Study label and citation are required."),
    "Study label and citation are required."
  );
  assert.equal(strip(""), "");
  assert.equal(strip(null), "");
});

test("friendlyError no longer passes raw JS engine messages through", () => {
  const F = SMD.p2.friendlyError;
  const f = F({ message: "Cannot read properties of undefined (reading 'x')" });
  assert.ok(!/Cannot read propert/.test(f.message));
  assert.equal(f.message, "Check your connection and try again.");
});

test("errHtml never renders a raw HTTP status anywhere in its output", () => {
  const E = SMD.p2.errHtml;
  const cases = [
    { code: "unauthorized", status: 401 },
    { code: "weird_code", status: 500 },
    { code: "project_not_found", status: 404 },
    { status: 403 }
  ];
  for (const err of cases) {
    const h = E(err);
    assert.ok(!h.includes("(HTTP "), `errHtml leaked "(HTTP " for ${JSON.stringify(err)}`);
    assert.ok(!/HTTP\s*\d{3}/.test(h), `errHtml leaked a raw HTTP status for ${JSON.stringify(err)}`);
    assert.ok(h.includes("Code:"), "errHtml still shows the support code line");
  }
});

test("manuscript _mapPoError sanitizes raw messages and keeps plain guidance", () => {
  globalThis.window = globalThis;
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { contains: () => true },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {} })
  };
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {}
  };
  globalThis.SMD_RESEARCH = SMD;
  const src = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  new Function("window", "global", src)(globalThis, globalThis);
  const mapPoError = globalThis.SMD_RESEARCH.screens.manuscript._mapPoError;
  assert.equal(typeof mapPoError, "function");
  assert.equal(
    mapPoError({ message: "Cannot read properties of undefined (reading 'x')" }),
    "Could not complete draft. Try again."
  );
  assert.equal(
    mapPoError({ message: "PERMISSION_DENIED: caller lacks spreadsheets.get" }),
    "Could not complete draft. Try again."
  );
  assert.equal(mapPoError({ message: "Please sign in again to continue." }), "Please sign in again to continue.");
  assert.equal(
    mapPoError({ code: "ceiling_input_tokens", message: "Input for outline exceeds the model limit. Trim quotes and try again." }),
    "Input for outline exceeds the model limit. Trim quotes and try again."
  );
});

test("manuscript _manuscriptAiError executed: raw HTTP and JS engine messages never surface", () => {
  globalThis.window = globalThis;
  if (!globalThis.document) {
    globalThis.document = {
      head: { appendChild: () => {} },
      body: { contains: () => true },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute: () => {} })
    };
  }
  if (!globalThis.localStorage) {
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  }
  globalThis.SMD_RESEARCH = SMD;
  const src = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  new Function("window", "global", src)(globalThis, globalThis);
  const aiError = globalThis.SMD_RESEARCH.screens.manuscript._manuscriptAiError;
  assert.equal(typeof aiError, "function");

  const generic = aiError({ code: "other", message: "Request failed (502)" }, "Fallback guidance here.");
  assert.equal(generic.message, "Fallback guidance here.");
  assert.ok(!/502/.test(generic.message));

  const leading = aiError({ code: "other", message: "500 Internal Server Error" });
  assert.ok(!/500/.test(leading.message), leading.message);
  assert.ok(!/Internal Server Error/.test(leading.message), leading.message);

  const jsEngine = aiError({ message: "Cannot read properties of undefined (reading 'manuscript')" });
  assert.ok(!/Cannot read propert/.test(jsEngine.message), jsEngine.message);

  const invalidBody = aiError({ code: "invalid_body", message: "Request failed (502)" }, "Check the section text and try again.");
  assert.equal(invalidBody.message, "Check the section text and try again.");

  const invalidDraft = aiError({ code: "invalid_draft", message: "500 Internal Server Error" });
  assert.equal(invalidDraft.message, "MaiK's draft did not pass safety checks. Try again.");

  const plain = aiError({ code: "invalid_body", message: "Please shorten the section and try again." });
  assert.equal(plain.message, "Please shorten the section and try again.");
});

test("manuscript and checklist screens contain none of the audited raw leak patterns", () => {
  const manuscript = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  const checklist = fs.readFileSync(path.join(ROOT, "research-screen-checklist.js"), "utf8");
  const manuscriptLeaks = [
    /'Error: '\s*\+\s*esc\(err\.message/,
    /Could not mark as final: /,
    /st\.saveNotice = \(err && err\.message\)/,
    /st\.exportNotice = err\.message \|\|/,
    /error: \(err && err\.message\) \|\| "PubMed/,
    /\(resp\.data && resp\.data\.error && resp\.data\.error\.message\) \|\| "Draft request failed"/,
    /loadError = rawLoadMsg/,
    /showConsentBlockedInModal\(err\.message\)/,
    /String\(err\)/
  ];
  for (const pat of manuscriptLeaks) {
    assert.ok(!pat.test(manuscript), `research-screen-manuscript.js still matches ${pat}`);
  }
  const checklistLeaks = [
    /st\.error = \(err && err\.message\)/,
    /approveError = msg\s*\n?\s*\? String\(msg\)/
  ];
  for (const pat of checklistLeaks) {
    assert.ok(!pat.test(checklist), `research-screen-checklist.js still matches ${pat}`);
  }
  // Both receivers route through the shared sanitizer helper.
  assert.match(manuscript, /function cleanErrMsg\(/);
  assert.match(checklist, /function cleanErrMsg\(/);
  assert.match(manuscript, /SMD\.stripRawErrorText/);
  assert.match(checklist, /SMD\.stripRawErrorText/);
});

test("edited source files contain zero literal en/em dash characters", () => {
  const files = [
    "research.js",
    "research-screen-manuscript.js",
    "research-screen-checklist.js",
    "functions/_iap.js"
  ];
  for (const f of files) {
    const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!txt.includes("\u2013"), `${f} contains a literal en dash`);
    assert.ok(!txt.includes("\u2014"), `${f} contains a literal em dash`);
  }
});
