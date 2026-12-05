/* Headless check of prep-acct.js in a real page: sign in as A, switch to B, back to A, sign out.
 * node test/run-prep-acct-ui.mjs */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import assert from "node:assert/strict";

const b = await chromium.launch();
const p = await b.newPage();
await p.route("https://acct.test/", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>t</title>" }));
await p.goto("https://acct.test/");
await p.evaluate(() => {
  var cbs = [];
  window.SMD_AUTH = { currentUser: null, onAuthStateChanged: function (f) { cbs.push(f); } };
  window.__as = function (uid) { window.SMD_AUTH.currentUser = uid ? { uid: uid } : null; cbs.forEach(function (f) { f(window.SMD_AUTH.currentUser); }); };
  localStorage.setItem("smd_prep_v1", JSON.stringify({ v: 1, days: { 1: 60 } }));
  window.PREP = { _st: { store: { stale: 1 }, mem: { x: 1 } }, isOpen: function () { return false; } };
});
await p.addScriptTag({ path: new URL("../prep-acct.js", import.meta.url).pathname });
const get = () => p.evaluate(() => ({ a: localStorage.getItem("smd_prep_v1"), o: localStorage.getItem("smd_prep_owner"), cached: window.PREP._st.store }));

await p.evaluate(() => window.__as("A"));
let s = await get(); assert.equal(s.o, "A"); assert.match(s.a, /60/, "A keeps the progress that was on the phone");
await p.evaluate(() => window.__as("B"));
s = await get(); assert.equal(s.o, "B"); assert.equal(s.a, null, "B starts clean"); assert.equal(s.cached, null, "prep.js cache dropped");
await p.evaluate(() => localStorage.setItem("smd_prep_v1", JSON.stringify({ v: 1, days: { 1: 5 } })));
await p.evaluate(() => window.__as("A"));
s = await get(); assert.match(s.a, /60/, "A sees A");
await p.evaluate(() => window.__as(null));
s = await get(); assert.equal(s.a, null, "signed out shows nothing"); assert.equal(s.o, "");
await p.evaluate(() => window.__as("B"));
s = await get(); assert.match(s.a, /"days":\{"1":5\}/, "B sees B");
await p.evaluate(() => localStorage.setItem("smd_prep_acct", "0"));
await p.evaluate(() => window.__as("A"));
s = await get(); assert.equal(s.o, "B", "flag off: no swap");
await b.close();
console.log("prep-acct ui ok");
