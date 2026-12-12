/* test/personal-clinic.test.mjs — My Clinic encrypted on-device store, migration, and backup/restore.
 * node --test test/personal-clinic.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const CLINIC = require("../personal-clinic.js");

function fakeLS(initial) {
  const m = Object.assign({}, initial || {});
  return {
    _map: m,
    get length() { return Object.keys(m).length; },
    key: (i) => Object.keys(m)[i] ?? null,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; }
  };
}

function fakeSS(initial) {
  const m = Object.assign({}, initial || {});
  return {
    _map: m,
    get: ({ key }) => Promise.resolve(key in m ? { value: m[key] } : { value: null }),
    set: ({ key, value }) => { m[key] = String(value); return Promise.resolve(); },
    remove: ({ key }) => { delete m[key]; return Promise.resolve(); }
  };
}

function dumpValues(ls) {
  return Object.entries(ls._map).map(([k, v]) => `${k}=${v}`).join("\n");
}

test("round trip: add/consult/investigations/rx encrypted at rest, lock + reload + unlock restores exact data", async () => {
  const ls = fakeLS();
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  const setup = await CLINIC.setupPasscode("clinic-pass-9876");
  assert.equal(setup.ok, true);

  const id = CLINIC.addPatient({ name: "Ravi Kumar", age: 42, sex: "Male", phone: "9876543210", mrn: "SMD-A7K-001" });
  assert.ok(id, "returns patient id");
  CLINIC.startConsult(id);
  CLINIC.saveConsult(id, { Temp: "101" }, { Temp: "101", cc: "high fever x4d" }, { author: "Dr A" });
  CLINIC.saveConsult(id, { Temp: "102" }, { Temp: "102", cc: "high fever, cough" }, { author: "Dr A" });
  CLINIC.startConsult(id);
  CLINIC.saveConsult(id, {}, { cc: "followup" }, { author: "Dr B" });
  CLINIC.localStore.addInvestigation(id, { name: "LFT", note: "fasting" }, { author: "Dr A" });
  CLINIC.localStore.addPrescription(id, { drug: "Tab Azithro", freq: "OD", duration: "3d" }, { author: "Dr A" });
  await CLINIC.flush();

  // Verify zero plaintext PHI and zero plaintext password in localStorage
  const rawDump = dumpValues(ls);
  assert.equal(ls.getItem("stewardmd.clinic.patients"), null, "plaintext index key must not exist");
  assert.equal(ls.getItem("stewardmd.clinic.p." + id), null, "plaintext record key must not exist");
  assert.equal(ls.getItem("stewardmd.clinic.pw"), null, "plaintext password must not exist");
  assert.ok(ls.getItem("stewardmd.clinic.verifier"), "PBKDF2 verifier stored");
  assert.ok(ls.getItem("stewardmd.clinic.enc.patients"), "encrypted index stored");
  assert.ok(ls.getItem("stewardmd.clinic.enc.p." + id), "encrypted patient record stored");
  for (const secret of ["Ravi Kumar", "9876543210", "high fever", "Tab Azithro", "clinic-pass-9876", "SMD-A7K-001"]) {
    assert.equal(rawDump.includes(secret), false, `localStorage must not contain plaintext: ${secret}`);
  }

  // Lock clears memory without deleting encrypted storage
  await CLINIC.lock();
  assert.equal(CLINIC.isUnlocked(), false);
  assert.deepEqual(CLINIC.listPatients(), []);
  assert.equal(CLINIC.getPatient(id), null);

  // Simulate fresh boot on the same localStorage
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  const initRes = await CLINIC.init();
  assert.equal(initRes.ok, false);
  assert.equal(initRes.mode, "needs_unlock");

  const unl = await CLINIC.unlock("clinic-pass-9876");
  assert.equal(unl.ok, true);
  assert.equal(CLINIC.isUnlocked(), true);
  assert.equal(CLINIC.listPatients().length, 1);
  assert.equal(CLINIC.getPatient(id).name, "Ravi Kumar");
  assert.equal(CLINIC.getPatient(id).mrn, "SMD-A7K-001");
  assert.deepEqual(CLINIC.getConsult(id), { cc: "followup" });
  const tl = CLINIC.timeline(id);
  assert.equal(tl.length, 4); // 2 consults + 1 inv + 1 rx
  assert.equal(CLINIC.localStore.listInvestigations(id)[0].name, "LFT");
  assert.equal(CLINIC.localStore.listPrescriptions(id)[0].drug, "Tab Azithro");
});

test("fail closed: locked store refuses writes and WebCrypto missing refuses setup/write", async () => {
  const ls = fakeLS();
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  assert.equal(CLINIC.needsUnlock(), true);
  assert.equal(CLINIC.addPatient({ name: "Locked Patient" }), null);
  assert.equal(CLINIC.importJSON({ patients: [{ patient: { id: "p1", name: "X" } }] }).ok, false);
  assert.equal(Object.keys(ls._map).length, 0, "no plaintext written while locked");

  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: null });
  const r = await CLINIC.setupPasscode("some-passcode-123");
  assert.equal(r.ok, false);
  assert.equal(r.error, "no_webcrypto");
  assert.equal(Object.keys(ls._map).length, 0, "no plaintext written without WebCrypto");
});

test("wrong passcode fails cleanly without unlocking or corrupting stored records", async () => {
  const ls = fakeLS();
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  await CLINIC.setupPasscode("right-passcode-123");
  const id = CLINIC.addPatient({ name: "Sita Devi", age: 30, sex: "Female" });
  CLINIC.saveConsult(id, {}, { cc: "cough x3d" });
  await CLINIC.flush();

  await CLINIC.lock();
  const bad = await CLINIC.unlock("wrong-passcode-999");
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "wrong_password");
  assert.equal(CLINIC.isUnlocked(), false);
  assert.deepEqual(CLINIC.listPatients(), []);

  // Overwriting passcode while locked must fail cleanly
  assert.equal(await CLINIC.setPassword("attacker-pass-123"), false);

  // Original right passcode still unlocks cleanly
  const good = await CLINIC.unlock("right-passcode-123");
  assert.equal(good.ok, true);
  assert.equal(CLINIC.getPatient(id).name, "Sita Devi");
  assert.deepEqual(CLINIC.getConsult(id), { cc: "cough x3d" });
});

test("migration: existing plaintext data + legacy password migrated, verified identical, then plaintext removed", async () => {
  const legacyPts = [{ id: "p_old1", name: "Meena Sharma", age: "55", sex: "Female", phone: "9111222333", mrn: "SMD-OLD-001", at: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }];
  const legacyRec = {
    patient: legacyPts[0],
    latest: { cc: "diabetes follow up" },
    consults: [{ at: "2026-01-01T00:00:00.000Z", fields: {}, vals: { cc: "diabetes follow up" }, author: "Dr K" }],
    investigations: [{ at: "2026-01-01T00:00:00.000Z", name: "HbA1c", note: "7.2%", status: "ordered", author: "Dr K" }],
    prescriptions: [{ at: "2026-01-01T00:00:00.000Z", drug: "Metformin 500", dose: "1 tab", freq: "BD", duration: "30d", remarks: "", author: "Dr K" }]
  };
  const ls = fakeLS({
    "stewardmd.clinic.patients": JSON.stringify(legacyPts),
    "stewardmd.clinic.p.p_old1": JSON.stringify(legacyRec),
    "stewardmd.clinic.pw": "legacy-clinic-pw"
  });

  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  const res = await CLINIC.init();
  assert.equal(res.ok, true);
  assert.equal(res.migrated, 1);
  assert.equal(CLINIC.hasPlaintextData(), false, "plaintext records and password removed after read-back verification");
  assert.equal(ls.getItem("stewardmd.clinic.patients"), null);
  assert.equal(ls.getItem("stewardmd.clinic.p.p_old1"), null);
  assert.equal(ls.getItem("stewardmd.clinic.pw"), null);

  const dump = dumpValues(ls);
  assert.equal(dump.includes("Meena Sharma"), false);
  assert.equal(dump.includes("legacy-clinic-pw"), false);
  assert.equal(dump.includes("diabetes follow up"), false);

  // Reload from scratch and unlock with the migrated password (now verified via PBKDF2 verifier)
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  const r2 = await CLINIC.init();
  assert.equal(r2.ok, false);
  assert.equal(r2.mode, "needs_unlock");
  const unl = await CLINIC.unlock("legacy-clinic-pw");
  assert.equal(unl.ok, true);
  assert.equal(CLINIC.getPatient("p_old1").name, "Meena Sharma");
  assert.deepEqual(CLINIC.getConsult("p_old1"), { cc: "diabetes follow up" });
  assert.equal(CLINIC.localStore.listInvestigations("p_old1")[0].name, "HbA1c");
  assert.equal(CLINIC.localStore.listPrescriptions("p_old1")[0].drug, "Metformin 500");
});

test("migration read-back check failure: plaintext copy is preserved if encrypted read-back mismatches or fails", async () => {
  const legacyPts = [{ id: "p_keep", name: "Critical Patient", age: "60", sex: "Male", phone: "9000000001", mrn: "SMD-K-001" }];
  const legacyRec = { patient: legacyPts[0], latest: { cc: "chest pain" }, consults: [{ at: "2026-01-01T00:00:00.000Z", fields: {}, vals: { cc: "chest pain" }, author: "Dr A" }] };
  const base = fakeLS({
    "stewardmd.clinic.patients": JSON.stringify(legacyPts),
    "stewardmd.clinic.p.p_keep": JSON.stringify(legacyRec)
  });
  // Sabotage read-back of the encrypted patient record
  const flakyLS = {
    get length() { return base.length; },
    key: (i) => base.key(i),
    getItem: (k) => (k === "stewardmd.clinic.enc.p.p_keep" ? '{"v":1,"alg":"AES-GCM","iv":"AAAA","ct":"AAAA"}' : base.getItem(k)),
    setItem: (k, v) => base.setItem(k, v),
    removeItem: (k) => base.removeItem(k)
  };

  CLINIC.configure({ localStorage: flakyLS, secureStorage: null, crypto: globalThis.crypto });
  const res = await CLINIC.setupPasscode("safe-pass-1234");
  assert.equal(res.ok, false);
  assert.ok(base.getItem("stewardmd.clinic.patients"), "plaintext index MUST NOT be deleted on read-back failure");
  assert.ok(base.getItem("stewardmd.clinic.p.p_keep"), "plaintext patient record MUST NOT be deleted on read-back failure");
  assert.equal(base.getItem("stewardmd.clinic.verifier"), null, "verifier must not be committed on failed migration");
});

test("encrypted backup export + import, and old plaintext backup import", async () => {
  const ls = fakeLS();
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  await CLINIC.setupPasscode("clinic-pass-1234");
  const id1 = CLINIC.addPatient({ name: "Arjun Rao", age: 35, sex: "Male" });
  CLINIC.saveConsult(id1, {}, { cc: "migraine" });
  await CLINIC.flush();

  // Export encrypted backup
  const bk = await CLINIC.exportBackup();
  assert.equal(bk.ok, true);
  assert.equal(bk.filename, "stewardmd-clinic-backup.smdbak");
  assert.equal(bk.envelope.includes("Arjun Rao"), false, "encrypted backup has no plaintext PHI");
  const envObj = JSON.parse(bk.envelope);
  assert.equal(envObj.smd_enc, 1);
  assert.equal(envObj.version, 1);

  // Fresh store: wrong passcode import fails cleanly
  const ls2 = fakeLS();
  CLINIC.configure({ localStorage: ls2, secureStorage: null, crypto: globalThis.crypto });
  await CLINIC.setupPasscode("different-pass-1234");
  const badImp = await CLINIC.importBackup(bk.envelope, "wrong-pass");
  assert.equal(badImp.ok, false);
  assert.equal(badImp.error, "wrong_password");
  assert.equal(CLINIC.listPatients().length, 0);

  // Right passcode restores encrypted backup and stores encrypted at rest
  const okImp = await CLINIC.importBackup(bk.envelope, "clinic-pass-1234");
  assert.equal(okImp.ok, true);
  assert.equal(okImp.added, 1);
  assert.equal(okImp.encrypted, true);
  assert.equal(CLINIC.getPatient(id1).name, "Arjun Rao");
  assert.equal(dumpValues(ls2).includes("Arjun Rao"), false, "imported backup stored encrypted at rest");

  // Old plaintext JSON backup can still be imported (and is encrypted at rest)
  const oldPlaintextBackup = JSON.stringify({
    app: "StewardMD My Clinic",
    version: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    patients: [{
      patient: { id: "p_legacy_bak", name: "Old Backup Patient", age: "50", sex: "Female", phone: "9888777666", mrn: "SMD-BAK-001" },
      latest: { cc: "hypothyroidism" },
      consults: [{ at: "2026-01-01T00:00:00.000Z", fields: {}, vals: { cc: "hypothyroidism" }, author: "Dr Old" }],
      investigations: [{ at: "2026-01-01T00:00:00.000Z", name: "TSH", note: "8.4", status: "ordered", author: "Dr Old" }],
      prescriptions: [{ at: "2026-01-01T00:00:00.000Z", drug: "Thyronorm 50", dose: "1 tab", freq: "OD", duration: "60d", remarks: "", author: "Dr Old" }]
    }]
  });
  const oldImp = await CLINIC.importBackup(oldPlaintextBackup);
  assert.equal(oldImp.ok, true);
  assert.equal(oldImp.added, 1);
  assert.equal(oldImp.legacyPlaintext, true);
  assert.equal(CLINIC.getPatient("p_legacy_bak").name, "Old Backup Patient");
  assert.deepEqual(CLINIC.getConsult("p_legacy_bak"), { cc: "hypothyroidism" });
  assert.equal(CLINIC.localStore.listInvestigations("p_legacy_bak")[0].name, "TSH");
  assert.equal(CLINIC.localStore.listPrescriptions("p_legacy_bak")[0].drug, "Thyronorm 50");
  assert.equal(dumpValues(ls2).includes("Old Backup Patient"), false, "legacy backup encrypted at rest after import");
});

test("native SecureStoragePlugin: auto-encrypts with Keychain key and upgrades seamlessly to passcode", async () => {
  const ls = fakeLS({
    "stewardmd.clinic.patients": JSON.stringify([{ id: "p_nat", name: "Native Plain", age: "28", sex: "Male", phone: "9123456789", mrn: "SMD-NAT-001" }]),
    "stewardmd.clinic.p.p_nat": JSON.stringify({ patient: { id: "p_nat", name: "Native Plain", age: "28", sex: "Male", phone: "9123456789", mrn: "SMD-NAT-001" }, latest: { cc: "sprain" }, consults: [] })
  });
  const ss = fakeSS();

  CLINIC.configure({ localStorage: ls, secureStorage: ss, crypto: globalThis.crypto });
  const initRes = await CLINIC.init();
  assert.equal(initRes.ok, true);
  assert.equal(initRes.mode, "keychain");
  assert.equal(initRes.migrated, 1);
  assert.ok(ss._map.smd_clinic_key, "Keychain holds generated device key");
  assert.equal(ls.getItem("stewardmd.clinic.patients"), null, "plaintext removed after Keychain migration");
  assert.equal(dumpValues(ls).includes("Native Plain"), false);

  // Without passcode, backup() refuses plaintext export
  const noPwBk = await CLINIC.backup();
  assert.equal(noPwBk.ok, false);
  assert.equal(noPwBk.error, "no_password");

  // Upgrading to a clinic passcode stores passcode ONLY in Keychain, sets verifier in LS, and re-encrypts
  const up = await CLINIC.setupPasscode("native-pass-1234");
  assert.equal(up.ok, true);
  assert.equal(ss._map.smd_clinic_pw, "native-pass-1234");
  assert.equal(ss._map.smd_clinic_key, undefined);
  assert.equal(ls.getItem("stewardmd.clinic.pw"), null, "never stored in localStorage");
  assert.ok(ls.getItem("stewardmd.clinic.verifier"), "PBKDF2 verifier stored in localStorage");

  // Fresh boot auto-unlocks via Keychain passcode and reads encrypted patient
  CLINIC.configure({ localStorage: ls, secureStorage: ss, crypto: globalThis.crypto });
  const r2 = await CLINIC.init();
  assert.equal(r2.ok, true);
  assert.equal(r2.mode, "passcode");
  assert.equal(CLINIC.getPatient("p_nat").name, "Native Plain");
  assert.deepEqual(CLINIC.getConsult("p_nat"), { cc: "sprain" });
});

test("delete patient removes encrypted patient key and updates index", async () => {
  const ls = fakeLS();
  CLINIC.configure({ localStorage: ls, secureStorage: null, crypto: globalThis.crypto });
  await CLINIC.setupPasscode("clinic-pass-delete");
  const id = CLINIC.addPatient({ name: "Temp Patient" });
  await CLINIC.flush();
  assert.ok(ls.getItem("stewardmd.clinic.enc.p." + id));

  CLINIC.deletePatient(id);
  await CLINIC.flush();
  assert.equal(CLINIC.listPatients().length, 0);
  assert.equal(ls.getItem("stewardmd.clinic.enc.p." + id), null);
});
