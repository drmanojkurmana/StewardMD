import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const store = require("../research-idb.js");
const backup = require("../research-backup.js");

function sha256(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj), "utf8").digest("hex");
}

test("v57 multi-store encrypted backup/restore drill: IEC + MasterChart + Image + Manuscript + Checklist wipe and byte-exact recovery", { timeout: 180000 }, async () => {
  const bag = {};
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(bag, k) ? bag[k] : null),
    setItem: (k, v) => { bag[k] = String(v); },
    removeItem: (k) => { delete bag[k]; },
    key: () => null,
    get length() { return Object.keys(bag).length; }
  };

  await store._setBackend({ records: {}, local: {} });
  const fixtures = [
    ["prj_drill_1", "iec", "iec", { status: "approved", reference: "IEC/DRILL/2026/01", date: "2026-06-15" }],
    ["prj_drill_1", "masterchart", "chart", { sample: false, fileName: "cohort_clean.csv", columns: ["id", "arm", "event"], rows: [["1", "A", "0"], ["2", "B", "1"]] }],
    ["prj_drill_1", "image", "km_1", { dataUrl: "data:image/jpeg;base64,DRILLV57IMG", width: 10, height: 10, name: "km.jpg" }],
    ["prj_drill_1", "strobe", "flow", { screened: 220, included: 180, completed: 175 }],
    ["prj_drill_1", "pubconsent", "main", { signed: true, date: "2026-06-16" }]
  ];
  for (const [pid, kind, id, val] of fixtures) {
    await store.put(pid, kind, id, val);
  }
  const sourceDigest = sha256(fixtures);

  const phrase = "v57-multi-store-drill-2026";
  const exp = await backup.exportFile(phrase, { includeImages: true });
  assert.equal(exp.ok, true);
  const rawEnc = await exp.blob.text();

  const wrong = await backup.readFile(rawEnc, "wrong-phrase");
  assert.equal(wrong.ok, false);

  const tampered = JSON.parse(rawEnc);
  tampered.data = (tampered.data[0] === "A" ? "B" : "A") + tampered.data.slice(1);
  const tamperedRes = await backup.readFile(JSON.stringify(tampered), phrase);
  assert.equal(tamperedRes.ok, false);

  // Full local wipe simulating clean recovery environment
  await store._setBackend({ records: {}, local: {} });
  assert.equal(await store.get("prj_drill_1", "iec", "iec"), null);
  assert.equal(await store.get("prj_drill_1", "masterchart", "chart"), null);

  const opened = await backup.readFile(exp.blob, phrase);
  assert.equal(opened.ok, true);
  assert.equal(opened.counts.records, fixtures.length);
  const restored = await backup.restore(opened.data, "replace");
  assert.equal(restored.ok, true);
  assert.equal(restored.added, fixtures.length);

  const restoredFixtures = [];
  for (const [pid, kind, id] of fixtures) {
    restoredFixtures.push([pid, kind, id, await store.get(pid, kind, id)]);
  }
  assert.equal(sha256(restoredFixtures), sourceDigest, "Restored multi-store records must match byte-exact SHA-256");
});
