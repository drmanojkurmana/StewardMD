/* The four AI readers are not in the iOS app until they are validated, and iOS has no access codes. Lessons stay.
 * node --test test/ios-ai-readers.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const src = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
function load(f, platform) {
  const w = { location: { search: "?fundx=1&kardiox=1&thorex=1&sknx=1" }, localStorage: { getItem: () => "1", setItem() {} }, SMD_PRO: { hasEarlyAccess: () => true }, document: { addEventListener() {}, readyState: "complete", getElementById: () => null } };
  if (platform) w.Capacitor = { getPlatform: () => platform };
  w.window = w; vm.createContext(w); vm.runInContext(src(f), w); return w;
}
const R = { fundx: "SMD_FUNDX_FLAGS", kardiox: "SMD_KARDIOX_FLAGS", thorex: "SMD_THOREX_FLAGS", sknx: "SMD_SKNX_FLAGS" };
test("iOS: off whatever the link, plan or saved setting says; Android and web unchanged", () => {
  for (const k of Object.keys(R)) {
    assert.equal(load(k + "-flags.js", "ios")[R[k]].bool("smd_" + k), false, k);
    for (const p of ["android", null]) assert.equal(load(k + "-flags.js", p)[R[k]].bool("smd_" + k), true, k + " " + p);
  }
  assert.equal(load("kardiox-flags.js", "ios").SMD_KARDIOX_FLAGS.bool("smd_kardiox_learn"), true, "ECG lessons stay");
});
test("the code gate never opens a reader or a code box on iOS", () => {
  const w = load("experimental.js", "ios"); let opened = 0; const said = []; w.toast = (m) => said.push(m);
  w.SMD_XACCESS.gate("fundx", () => { opened++; }); assert.equal(opened, 0); assert.match(said[0], /not available on iPhone and iPad/);
});
