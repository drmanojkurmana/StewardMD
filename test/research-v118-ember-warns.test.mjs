/* test/research-v118-ember-warns.test.mjs
 * Ember audit v118 WARN fixes:
 * 1. Manuscript load has an 8-second timer that clears the spinner, shows a
 *    plain timeout message with a working Retry action, and invalidates the
 *    late response so it cannot overwrite silently.
 * 2. Checklist CSV export flashes a notice instead of silently returning when
 *    items have not loaded, and names an incomplete export *-checklist-draft.csv.
 * 3. The cover letter sources ethics board/consent from the recorded IEC
 *    record instead of hardcoding a committee name and consent claim.
 * 4. Google Play RTDN verification fails closed (501) when PLAY_RTDN_TOKEN is
 *    unset, and the billing route header no longer calls the implemented
 *    store webhooks "(scaffold)".
 * No literal en/em dashes in any edited source file.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifyGooglePlayRtdn } from "../functions/_iap.js";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const manuscriptSrc = read("research-screen-manuscript.js");
const checklistSrc = read("research-screen-checklist.js");
const researchSrc = read("research.js");
const iapSrc = read("functions/_iap.js");
const billingSrc = read("functions/api/billing/[[path]].js");

test("WARN 1: manuscript load has an 8s _loadTimer timeout with Retry", () => {
  assert.match(manuscriptSrc, /st\._loadTimer/);
  assert.match(manuscriptSrc, /setTimeout\(function \(\) \{[\s\S]{0,900}?8000\)/);
  assert.match(manuscriptSrc, /typeof setTimeout === "function"/);
  assert.match(manuscriptSrc, /typeof clearTimeout === "function"/);
  assert.match(manuscriptSrc, /clearTimeout\(st\._loadTimer\)/);
  assert.match(manuscriptSrc, /clearMyLoadTimer\(\)/);
  assert.match(
    manuscriptSrc,
    /loadError = "Manuscript took too long to load\. Check your connection and tap Retry\."/
  );
  assert.match(manuscriptSrc, /if \(!st\.loading \|\| mySeq !== seq\) return;/);
  assert.match(manuscriptSrc, /data-rmd-action="man-retry"/);
  assert.match(manuscriptSrc, /btnManRetry\.onclick = function \(\) \{\s*load\(container, st\._loadParams \|\| null\);/);
});

test("WARN 2: checklist exportCsv warns when unloaded and drafts incomplete CSVs", () => {
  assert.match(
    checklistSrc,
    /"Checklist items have not loaded yet\. Tap Retry and try again\.", "warn"/
  );
  assert.match(checklistSrc, /var remCount = remainingRequiredCount\(\);/);
  assert.match(checklistSrc, /var isDraft = !st\.approved \|\| remCount > 0;/);
  assert.match(checklistSrc, /"-checklist" \+ \(isDraft \? "-draft" : ""\) \+ "\.csv"/);
  assert.match(checklistSrc, /Draft checklist CSV ready \(not yet approved; /);
  /* Unresolved-token export block stays intact. */
  assert.match(checklistSrc, /Export blocked: checklist CSV contains unresolved analysis tokens\./);
  /* Button copy unchanged. */
  assert.match(checklistSrc, /data-rmd-export="csv">Download CSV<\/button>/);
});

test("WARN 3: cover letter ethics wording comes from the IEC record, not hardcoded", () => {
  const start = researchSrc.indexOf("spCovBtn");
  const end = researchSrc.indexOf("spTitleBtn", start);
  assert.ok(start > 0 && end > start, "spCovBtn handler not found");
  const handler = researchSrc.slice(start, end);
  assert.doesNotMatch(handler, /"Institutional Ethics Committee"/);
  assert.doesNotMatch(handler, /"Written informed consent obtained from patient\."/);
  assert.match(handler, /iecRec\.board \|\| iecRec\.committee \|\| iecRec\.iecName/);
  assert.match(handler, /"as recorded on the Ethics step"/);
  assert.match(handler, /"Consent status as recorded on the Ethics step\."/);
  assert.match(handler, /iecStatus === "waiver"/);
  assert.match(handler, /notRequired: true/);
});

test("WARN 4: billing header drops stale scaffold labels", () => {
  assert.doesNotMatch(billingSrc, /\(scaffold\)/);
  assert.doesNotMatch(billingSrc, /scaffolded here/);
  assert.match(billingSrc, /Apple Root CA - G3 x5c chain validation/);
  assert.match(billingSrc, /stay fail-closed/);
  assert.match(iapSrc, /rtdn-token-not-configured/);
});

test("WARN 4: verifyGooglePlayRtdn fails closed when PLAY_RTDN_TOKEN is unset", async () => {
  const body = {
    message: {
      messageId: "m1",
      data: Buffer.from(JSON.stringify({ packageName: "in.stewardmd.app" })).toString("base64")
    }
  };
  const req = new Request("https://stewardmd.in/api/billing/google/rtdn", { method: "POST" });

  const missing = await verifyGooglePlayRtdn({}, body, req);
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 501);
  assert.equal(missing.reason, "rtdn-token-not-configured");

  const blank = await verifyGooglePlayRtdn({ PLAY_RTDN_TOKEN: "   " }, body, req);
  assert.equal(blank.ok, false);
  assert.equal(blank.status, 501);
  assert.equal(blank.reason, "rtdn-token-not-configured");

  /* With a token configured, a missing/wrong supplied token is still 401. */
  const wrong = await verifyGooglePlayRtdn({ PLAY_RTDN_TOKEN: "good-tok" }, body, req);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.status, 401);
  assert.equal(wrong.reason, "invalid-rtdn-token");
});

test("no literal en/em dashes in edited source files", () => {
  const files = {
    "research-screen-manuscript.js": manuscriptSrc,
    "research-screen-checklist.js": checklistSrc,
    "research.js": researchSrc,
    "functions/_iap.js": iapSrc,
    "functions/api/billing/[[path]].js": billingSrc
  };
  for (const [rel, src] of Object.entries(files)) {
    assert.equal(src.includes("\u2013"), false, rel + " contains a literal en dash");
    assert.equal(src.includes("\u2014"), false, rel + " contains a literal em dash");
  }
});
