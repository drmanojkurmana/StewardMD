/* test/ward-transfer-says-what-changed.test.mjs - the real ward.js, moving a patient on an accepted transfer request:
 * what the server says about the stay type and the monitors is still on the screen after the lists reload, and a
 * monitor left linked is an error, not a quiet success.
 *
 * node --test test/ward-transfer-says-what-changed.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../ward.js", import.meta.url), "utf8");
function load() {
  const win = {}, doc = { getElementById: () => null, createElement: () => ({ classList: { add() {}, remove() {} } }), body: { appendChild() {} }, querySelector: () => null };
  new Function("window", "document", "location", "localStorage", SRC)(win, doc, { search: "" }, { getItem: () => null, setItem: () => {} });
  return win.WARD;
}
const REQ = { id: "xr1", version: 3, status: "bed-assigned", from: { ward: "Ward A", bed: "1" }, to: { ward: "Critical Care" }, bed: { bed: "3" } };
async function execute(answer) {
  const W = load();
  Object.assign(W._st, { orgId: "o", view: "list", transfers: [REQ], patients: [], loaded: true });
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => (/transfer-execute/.test(String(url)) ? { ok: true, written: 1, transferred: true, ...answer } : { ok: true, patients: [], requests: [] }) });
  try {
    W._dispatch("xferexec:xr1"); W._dispatch("askok");
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 5));
  } finally { globalThis.fetch = real; }
  return W;
}

test("a monitor that stayed linked is an error on the screen after the ward list reloads", async () => {
  const W = await execute({ stayClass: "ICU", stayClassBefore: "IPD", stayClassKept: null, devicesUnlinked: [], devicesNotUnlinked: [{ deviceId: "mon-7", error: "write_failed" }] });
  assert.match(W._st.err, /Still linked to this patient: mon-7/);
  assert.match(W._st.note, /Patient moved\. Stay type is now ICU\./);
  assert.match(W._render(W._st), /mon-7/);
});

test("an untyped ward says the stay type was kept, and unlinked monitors are named", async () => {
  const W = await execute({ stayClass: "IPD", stayClassBefore: "IPD", stayClassKept: "ward_type_not_set", devicesUnlinked: ["mon-1", "mon-2"] });
  assert.equal(W._st.err, "");
  assert.match(W._st.note, /The type of Critical Care is not set, so the stay type is still General/);
  assert.match(W._st.note, /Monitors unlinked: mon-1, mon-2/);
});
