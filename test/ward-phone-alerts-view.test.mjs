/* What the ward screens say about phone alerts: a standing notice while the hospital's alerts are off, untested or
 * reach nobody; this phone's own state with a switch; who was paged for a score; and the administrator's test card.
 * Real ward.js and admin.js. node --test test/ward-phone-alerts-view.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSite } from "./wsq-site-i18n-harness.mjs";

const SRC = readFileSync(new URL("../ward.js", import.meta.url), "utf8");
function load(extra) {
  const win = { ...extra };
  const doc = { getElementById: () => null, createElement: () => ({ classList: { add() {}, remove() {} } }), body: { appendChild() {} } };
  new Function("window", "document", "location", "localStorage", SRC)(win, doc, { search: "", hash: "" }, { getItem: () => null, setItem: () => {} });
  return win.WARD;
}
const base = { orgId: "org-wsq", ward: "", patients: [], view: "list", sel: null, problems: [], due: [], dueAt: "", busy: false, err: "", note: "", refusal: null, loaded: true };
const cover = (state, onDuty = 3, withPhone = 1) => ({ ok: true, wards: [], phoneAlerts: { state, onDuty, withPhone } });
const both = (extra) => [{ view: "list" }, { view: "critsboard", critsBoard: [] }].map((v) => load()._render(Object.assign({}, base, v, extra)));

test("the ward list and the critical results board carry the standing notice for every state that is not proven to work", () => {
  for (const [state, words] of [["off", /Phone alerts are off for this hospital/], ["no-phone", /Nobody on duty has a phone registered/], ["nobody-on-duty", /Nobody is on duty to be alerted/],
    ["untested", /on, not yet tested/], ["not-configured", /cannot be sent from this server/], ["unknown", /Do not assume they are/], ["something-new", /Do not assume they are/]]) {
    for (const html of both({ alertCover: cover(state) })) {
      assert.match(html, words, state);
      assert.match(html, /w-hint warn" id="wHospitalPhones"/, state);
    }
  }
  for (const html of both({ alertCover: false })) assert.match(html, /could not be read\. Do not assume they are/);
  for (const html of both({ alertCover: cover("live") })) { assert.match(html, /on and tested\. 1 of 3 on duty/); assert.doesNotMatch(html, /warn" id="wHospitalPhones"/); }
});

test("this phone: on, off, blocked and not registered are told apart, each with the switch that fits", () => {
  const at = (state) => both({ alertCover: cover("live"), phoneStatus: { state } });
  for (const html of at("on")) assert.match(html, /Critical alerts on this phone:<\/b> on\..*data-w-act="phonealerts:off"/);
  for (const html of at("off")) assert.match(html, /warn" id="wThisPhone".*off\. You will not be alerted on this phone.*data-w-act="phonealerts:on"/);
  for (const html of at("blocked")) assert.match(html, /blocked\. This phone does not let StewardMD show notifications/);
  for (const html of at("pending")) assert.match(html, /not registered yet, so no alert can arrive/);
  for (const html of at("unsupported")) { assert.match(html, /This browser does not receive critical alerts/); assert.doesNotMatch(html, /phonealerts:/); }
});

test("the switch turns this phone's alerts on and off through native-push, for the hospital worked in, off only after a yes", async () => {
  const calls = [];
  const G = { SMD_WSQ_PUSH: { status: () => Promise.resolve({ state: "on" }), setOn: (on, org) => { calls.push([on, org]); return Promise.resolve({}); } } };
  const W = load(G); W._st.orgId = "org-wsq";
  W._dispatch("phonealerts:off"); assert.deepEqual(calls, [], "asked first");
  W._dispatch("askcancel"); assert.deepEqual(calls, [], "cancel changes nothing");
  W._dispatch("phonealerts:off"); W._dispatch("askok");
  assert.deepEqual(calls, [[false, "org-wsq"]]);
  await new Promise((r) => setTimeout(r, 10));
  W._dispatch("phonealerts:on");
  assert.deepEqual(calls.at(-1), [true, "org-wsq"], "on needs no question");
});

test("the score card says who was paged, never a fixed sentence", () => {
  const chart = (paging) => load()._render(Object.assign({}, base, { view: "chart", sel: { encounterId: "e1", patientId: "p1", name: "P" }, news2: { ok: true, tool: "NEWS2", score: { scorable: true, total: 8, risk: "high" }, paging } }));
  const not = chart({ state: "not-paged", paged: false, say: "Nobody has been paged: this hospital's phone alerts are off. Call the doctor now." });
  assert.match(not, /w-hint warn" id="wNews2Paging"/); assert.match(not, /Call the doctor now/);
  assert.match(chart({ state: "sent", paged: true, say: "Alert sent to 1 phone. Nobody has acknowledged it yet." }), /Alert sent to 1 phone/);
  for (const h of [not, chart(undefined)]) assert.doesNotMatch(h, /Nothing here pages anyone/);
});

test("Admin: off, on but not yet tested, tested, and unreadable each read differently; the test button appears once alerts are on", () => {
  const { win } = loadSite({ lang: "en", pages: ["admin.js"] });
  const c = { esc: win.WSQ.esc, t: win.WSQ.t, tSafe: win.WSQ.tSafe, en: win.WSQ.en };
  const s = (x) => win.WSQ._alertCard.html(c, { ok: true, levels: {}, defaults: {}, minutes: {}, failures: [], noDevice: [], sms: { ready: true }, phones: { ok: true, checked: 0 }, ...x });
  const off = s({ enabled: false, test: { tested: false } });
  assert.match(off, /Phone alerts are off\./); assert.doesNotMatch(off, /id="alTest"/);
  const un = s({ enabled: true, test: { tested: false } });
  assert.match(un, /on, not yet tested/); assert.match(un, /Real alerts are being sent/); assert.match(un, /id="alTest"/);
  assert.match(s({ enabled: true, test: { tested: false, sentAt: "2026-12-29T01:00:00Z" } }), /has not been confirmed/);
  assert.match(s({ enabled: true, test: { tested: true, confirmedBy: "admin1", confirmedAt: "2026-12-29T01:02:00Z" } }), /on and tested.*admin1.*2026-12-29 01:02 UTC/s);
  const unread = s({ enabled: true, test: null });
  assert.match(unread, /could not be read/); assert.doesNotMatch(unread, /on and tested/);
});
