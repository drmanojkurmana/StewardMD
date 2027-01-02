/* A: at a WardSynQ hospital the desk Billing button and the per-patient Bill action open a choice sheet.
 * "OPD fees" goes to /clinic-billing with orgId (plus patientId and ticketId for one patient), exactly as
 * native clinics do; "Hospital cashier" keeps the old WardSynQ cashier. Native clinics are unchanged.
 * The consultation fee lives only in q_orders (clinic-billing); the WardSynQ cashier reads /ward/charges,
 * which is built from clinical charges, never q_orders, so one fee cannot be billed in both places.
 * C: on opd.html only, the floating bug pill is off and "Report a problem" sits in the sidebar/menu.
 * node --test --experimental-test-module-mocks test/opd-billing-choice.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../opd.html", import.meta.url), "utf8");
const dash = readFileSync(new URL("../opd-dashboard.js", import.meta.url), "utf8");
const bug = readFileSync(new URL("../wardsynq/site/bug-reporter.js", import.meta.url), "utf8");

test("wardsynq: both billing entry points offer the choice; fees go to clinic-billing with explicit orgId", () => {
  assert.match(html, /function billingTarget\(mrn,tid\)\{\s*return isWardSynQHospital\(\) \? "choice" : opdFeesUrl\(mrn,tid\);/);
  assert.match(html, /function opdFeesUrl\(mrn,tid\)\{\s*var u="\/clinic-billing\?orgId="\+encodeURIComponent\(st\.orgId\|\|st\.hospital\|\|""\);/);
  assert.match(html, /if\(mrn\) u\+="&patientId="\+encodeURIComponent\(mrn\);/);
  assert.match(html, /if\(tid\) u\+="&ticketId="\+encodeURIComponent\(tid\);/);
  assert.match(html, /bll\.onclick = function \(\) \{ openBillingChoice\(\); \};/, "the Billing button offers the choice");
  assert.match(html, /openBillingChoice\(mrn, tid\);/, "the per-patient Bill action offers the choice");
  assert.match(html, /id="billChoiceFees"[^>]*>OPD fees<\/button>/);
  assert.match(html, /id="billChoiceCashier"[^>]*>Hospital cashier<\/button>/);
  assert.match(html, /document\.getElementById\("billChoiceFees"\)\.onclick=function\(\)\{ location\.href=opdFeesUrl\(mrn,tid\); \};/);
  assert.match(html, /document\.getElementById\("billChoiceCashier"\)\.onclick=function\(\)\{ close\(\); openWardSynqCashier\(mrn\|\|""\); \};/);
});

test("native: no choice sheet, straight to clinic-billing with orgId (and patient and ticket per patient)", () => {
  assert.match(html, /function openBillingChoice\(mrn,tid\)\{\s*if\(!isWardSynQHospital\(\)\)\{ location\.href=opdFeesUrl\(mrn,tid\); return; \}/);
  assert.match(html, /location\.href = "\/clinic-billing\?patientId=" \+ encodeURIComponent\(mrn\) \+ "&orgId=" \+ encodeURIComponent\(curOrg\) \+ "&ticketId=" \+ encodeURIComponent\(tid\);/, "the native per-patient path is unchanged");
});

test("one ledger: the WardSynQ cashier never reads the clinic-billing orders", () => {
  const capture = readFileSync(new URL("../functions/_wardsynq/charge-capture.js", import.meta.url), "utf8");
  assert.ok(!/q_orders/.test(capture), "ward charges are built without q_orders");
  assert.match(html, /window\.WARD\.open\(\{orgId:st\.orgId,act:"cashier"/, "the hospital cashier is still the ward.js cashier");
});

test("C: no floating pill on opd.html; Report a problem in classic and dashboard sidebars, opening the same reporter", () => {
  assert.match(html, /window\.WSQ_BUG_REPORTER_NO_FAB=true;<\/script>\s*<script src="\/wardsynq\/site\/bug-reporter\.js\?v=5"><\/script>/);
  assert.match(bug, /if \(G\.WSQ_BUG_REPORTER_NO_FAB\) return;/, "other pages keep the pill: they never set the flag");
  assert.match(html, /id="bugReport">Report a problem<\/button>/);
  assert.match(html, /\["billing","pharmacy","noshows","rooms","staff","tariffBtn","disp","brand","clinics","bugReport"\]/, "classic sidebar moves the entry in");
  assert.match(html, /window\.WSQ_BUG_REPORTER && window\.WSQ_BUG_REPORTER\.open\) window\.WSQ_BUG_REPORTER\.open\(\)/, "it opens the same reporter");
  assert.match(dash, /"bugReport"\]\.forEach/, "dashboard shell keeps the entry");
  assert.match(dash, /\["bugReport", "mgmt", "bug_report", "Report a problem", ""\]/, "dashboard sidebar places the entry");
  assert.match(html, /\.opd-sidebar button\{[^}]*min-height:44px/, "sidebar targets are 44px");
});
