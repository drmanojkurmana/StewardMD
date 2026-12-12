/* test/icu-collab-encrypt.test.mjs — At-rest encryption + safe migration for ICU collaboration.
 * Covers:
 *   1. index.html loads icu-crypto.js before icu-collab.js with ?v= tokens; build-www.sh copies it.
 *   2. Encryption ships ON by default (no flag disables it when SMD_ICU_CRYPTO is loaded).
 *   3. Encrypt/decrypt round trip through SMD_ICU_CRYPTO + SMD_ICU_GROUPS (upsertPatient -> subscribePatients/subscribePatient).
 *   4. Legacy plaintext doc still reads cleanly.
 *   5. Opening a group / patient with plaintext docs migrates them safely: writes enc first, confirms,
 *      then deletes plaintext fields (preserving expiresAt/severity); result reads back identical.
 *   6. Failed write (key error or Firestore set error) leaves the plaintext doc completely intact;
 *      partial migration recovers safely and never deletes plaintext if enc cannot decrypt.
 *   7. Fail-closed on upsertPatient when key fetch fails; account isolation in key cache.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveGroupKey } from "../functions/_icu_crypto.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const SECRET = "test-icu-group-secret";
const DELETE_SENTINEL = { __fv: "delete" };

function clone(x) {
  if (x === DELETE_SENTINEL) return DELETE_SENTINEL;
  if (x instanceof Date) return new Date(x.getTime());
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map(clone);
  const out = {};
  for (const k of Object.keys(x)) out[k] = clone(x[k]);
  return out;
}

function makeHarness({ keyStatus = 200, uid = "docA", failSetOn = null } = {}) {
  const store = new Map(); // path -> doc object
  const ops = [];
  const listeners = new Map(); // path -> Set<fn>

  function docData(path) {
    const d = store.get(path);
    return d ? clone(d) : null;
  }
  function notify(path) {
    const ls = listeners.get(path);
    if (ls) {
      const exists = store.has(path);
      const snap = { id: path.split("/").pop(), exists, data: () => docData(path) };
      for (const fn of ls) fn(snap);
    }
    const parts = path.split("/");
    const colPath = parts.slice(0, -1).join("/");
    const cls = listeners.get(colPath);
    if (cls) {
      const docs = [];
      for (const [p, v] of store.entries()) {
        const pp = p.split("/");
        if (pp.slice(0, -1).join("/") === colPath) {
          docs.push({ id: pp[pp.length - 1], data: () => clone(v) });
        }
      }
      const qsnap = { forEach: (fn) => docs.forEach(fn) };
      for (const fn of cls) fn(qsnap);
    }
  }
  function applyMerge(path, data) {
    const cur = store.has(path) ? clone(store.get(path)) : {};
    for (const k of Object.keys(data)) {
      if (data[k] === DELETE_SENTINEL) delete cur[k];
      else cur[k] = clone(data[k]);
    }
    store.set(path, cur);
  }
  function docRef(path) {
    return {
      get: async () => ({ id: path.split("/").pop(), exists: store.has(path), data: () => docData(path) }),
      set: async (data, opts) => {
        ops.push({ op: "set", path, data: clone(data), merge: !!(opts && opts.merge) });
        if (typeof failSetOn === "function" && failSetOn(data, path, ops)) {
          throw new Error("simulated-write-failure");
        }
        if (opts && opts.merge) applyMerge(path, data);
        else store.set(path, clone(data));
        notify(path);
      },
      update: async (data) => {
        ops.push({ op: "update", path, data: clone(data) });
        if (!store.has(path)) throw new Error("not-found");
        applyMerge(path, data);
        notify(path);
      },
      delete: async () => { store.delete(path); notify(path); },
      onSnapshot: (okCb) => {
        if (!listeners.has(path)) listeners.set(path, new Set());
        listeners.get(path).add(okCb);
        const exists = store.has(path);
        okCb({ id: path.split("/").pop(), exists, data: () => docData(path) });
        return () => listeners.get(path)?.delete(okCb);
      },
      collection: (sub) => colRef(path + "/" + sub),
    };
  }
  function colRef(path) {
    return {
      doc: (id) => docRef(path + "/" + (id || "auto1")),
      orderBy: () => colRef(path),
      onSnapshot: (okCb) => {
        if (!listeners.has(path)) listeners.set(path, new Set());
        listeners.get(path).add(okCb);
        const docs = [];
        for (const [p, v] of store.entries()) {
          const pp = p.split("/");
          if (pp.slice(0, -1).join("/") === path) {
            docs.push({ id: pp[pp.length - 1], data: () => clone(v) });
          }
        }
        okCb({ forEach: (fn) => docs.forEach(fn) });
        return () => listeners.get(path)?.delete(okCb);
      },
    };
  }

  let curUid = uid;
  const win = {
    addEventListener: () => {},
    SMD_AUTH: {
      get currentUser() {
        return curUid ? { uid: curUid, getIdToken: async () => "tok-" + curUid } : null;
      },
    },
    SMD_DB: { collection: (name) => colRef(name) },
    firebase: {
      firestore: {
        FieldValue: {
          serverTimestamp: () => "@serverTimestamp",
          delete: () => DELETE_SENTINEL,
          arrayUnion: (x) => x,
        },
      },
    },
  };

  let keyFetches = 0;
  const origFetch = globalThis.fetch;
  const origWindow = globalThis.window;
  const origLocalStorage = globalThis.localStorage;
  const origDocument = globalThis.document;
  const origLocation = globalThis.location;

  const ls = {};
  globalThis.localStorage = {
    getItem: (k) => (k in ls ? ls[k] : null),
    setItem: (k, v) => { ls[k] = String(v); },
    removeItem: (k) => { delete ls[k]; },
  };
  globalThis.document = { hidden: false, addEventListener: () => {} };
  globalThis.location = { search: "?icuenc=0" }; // even with ?icuenc=0, encryption stays ON
  globalThis.window = win;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "/api/icu/group-key") {
      keyFetches++;
      const status = typeof keyStatus === "function" ? keyStatus() : keyStatus;
      if (status !== 200) return { ok: false, status, json: async () => ({ error: "denied" }) };
      const body = JSON.parse(init.body);
      const key = await deriveGroupKey(SECRET, body.gid);
      return { ok: true, status: 200, json: async () => ({ ok: true, key }) };
    }
    throw new Error("unexpected fetch: " + url);
  };

  new Function("window", read("icu-crypto.js"))(win);
  new Function("window", read("icu-collab.js"))(win);

  return {
    win, store, ops, ls,
    get keyFetches() { return keyFetches; },
    setUid(nextUid) { curUid = nextUid; },
    emitCollection(colPath) {
      const cls = listeners.get(colPath);
      if (!cls) return;
      const docs = [];
      for (const [p, v] of store.entries()) {
        const pp = p.split("/");
        if (pp.slice(0, -1).join("/") === colPath) {
          docs.push({ id: pp[pp.length - 1], data: () => clone(v) });
        }
      }
      const qsnap = { forEach: (fn) => docs.forEach(fn) };
      for (const fn of cls) fn(qsnap);
    },
    restore() {
      globalThis.fetch = origFetch;
      globalThis.window = origWindow;
      globalThis.localStorage = origLocalStorage;
      globalThis.document = origDocument;
      globalThis.location = origLocation;
    },
  };
}

const flush = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test("index.html loads icu-crypto.js before icu-collab.js with ?v= tokens; build-www.sh copies root *.js", () => {
  const html = read("index.html");
  const mCrypto = html.match(/<script src="\/icu-crypto\.js\?v=([^"]+)" defer><\/script>/);
  const mCollab = html.match(/<script src="\/icu-collab\.js\?v=([^"]+)" defer><\/script>/);
  assert.ok(mCrypto, "index.html must include /icu-crypto.js with ?v= token");
  assert.ok(mCollab, "index.html must include /icu-collab.js with ?v= token");
  assert.ok(mCrypto.index < mCollab.index, "icu-crypto.js must load before icu-collab.js");
  const build = read("scripts/build-www.sh");
  assert.match(build, /for f in \*\.js; do[\s\S]*cp "\$f" "\$WWW\/"/, "build-www.sh copies all root *.js including icu-crypto.js");
});

test("firestore.rules allows encrypted patient shape and merge writes omitting expiresAt", () => {
  const rules = read("firestore.rules");
  assert.match(rules, /match \/patients\/\{pid\}\s*\{[\s\S]*allow read: if isMember\(groupId\);[\s\S]*allow create, update: if isMember\(groupId\) && retentionCapped\(\);/);
  assert.match(rules, /function retentionCapped\(\)\s*\{\s*return !\('expiresAt' in request\.resource\.data\)/);
});

test("encryption ships ON by default with no opt-out flag", () => {
  const h = makeHarness();
  try {
    h.ls.smd_icu_encrypt = "0";
    assert.equal(h.win.SMD_ICU_GROUPS._icuEncOn(), true);
  } finally {
    h.restore();
  }
});

test("encrypt/decrypt round trip via upsertPatient and subscribePatients/subscribePatient", async () => {
  const h = makeHarness();
  try {
    const G = h.win.SMD_ICU_GROUPS;
    const C = h.win.SMD_ICU_CRYPTO;
    const state = {
      patient: { name: "Ramesh Kumar", diagnosis: "Septic shock", bed: "ICU-4", age: 58, sex: "M" },
      vitals: [{ ts: 1000, hr: 112, map: 58 }],
      alerts: [{ id: "derived-should-strip" }],
    };

    await G.upsertPatient("grp1", "pt1", state, "Admitted");
    const rawDoc = h.store.get("icuGroups/grp1/patients/pt1");
    assert.ok(rawDoc, "patient doc saved");
    assert.ok(C.isCipher(rawDoc.enc), "enc field holds eg1: ciphertext");
    assert.equal("name" in rawDoc, false, "plaintext name deleted");
    assert.equal("dx" in rawDoc, false, "plaintext dx deleted");
    assert.equal("bed" in rawDoc, false, "plaintext bed deleted");
    assert.equal("state" in rawDoc, false, "plaintext state deleted");
    assert.ok(rawDoc.expiresAt instanceof Date, "expiresAt preserved");

    let listSeen = null;
    const off1 = G.subscribePatients("grp1", (list) => { listSeen = list; });
    await flush();
    off1();
    assert.equal(listSeen.length, 1);
    assert.equal(listSeen[0].name, "Ramesh Kumar");
    assert.equal(listSeen[0].dx, "Septic shock");
    assert.equal(listSeen[0].bed, "ICU-4");
    assert.deepEqual(listSeen[0].state.vitals, [{ ts: 1000, hr: 112, map: 58 }]);

    let vmSeen = null;
    const off2 = G.subscribePatient("grp1", "pt1", (vm) => { vmSeen = vm; });
    await flush();
    off2();
    assert.equal(vmSeen.patient.name, "Ramesh Kumar");
    assert.equal(vmSeen.patient.dx, "Septic shock");
    assert.equal(vmSeen.patient.bed, "ICU-4");
  } finally {
    h.restore();
  }
});

test("legacy plaintext doc still reads cleanly", async () => {
  const h = makeHarness({ keyStatus: 503 }); // even if key endpoint is unavailable, plaintext legacy docs still read
  try {
    const G = h.win.SMD_ICU_GROUPS;
    const legacy = {
      name: "Sita Devi",
      dx: "ARDS",
      bed: "Bed 2",
      severity: "critical",
      savedAt: 1700000000000,
      state: { patient: { name: "Sita Devi", diagnosis: "ARDS", bed: "Bed 2" }, vitals: [{ spo2: 88 }] },
    };
    h.store.set("icuGroups/grp1/patients/ptLegacy", legacy);

    let listSeen = null;
    const off1 = G.subscribePatients("grp1", (list) => { listSeen = list; });
    await flush();
    off1();
    assert.equal(listSeen.length, 1);
    assert.equal(listSeen[0].name, "Sita Devi");
    assert.equal(listSeen[0].dx, "ARDS");
    assert.equal(listSeen[0].bed, "Bed 2");
    assert.equal(listSeen[0].severity, "critical");
    assert.deepEqual(listSeen[0].state, legacy.state);

    let vmSeen = null;
    const off2 = G.subscribePatient("grp1", "ptLegacy", (vm) => { vmSeen = vm; });
    await flush();
    off2();
    assert.equal(vmSeen.patient.name, "Sita Devi");
    assert.deepEqual(vmSeen.patient.state, legacy.state);
  } finally {
    h.restore();
  }
});

test("migration rewrites a plaintext doc safely (encrypted write confirmed before plaintext delete) and reads back identical", async () => {
  const h = makeHarness();
  try {
    const G = h.win.SMD_ICU_GROUPS;
    const C = h.win.SMD_ICU_CRYPTO;
    const expiry = new Date(Date.now() + 5 * 86400000);
    const legacy = {
      name: "Anil Rao",
      dx: "DKA",
      bed: "3",
      severity: "review",
      savedAt: 1700000123000,
      expiresAt: expiry,
      lastUpdate: { by: "docB", byName: "Dr B", text: "Insulin started", at: 1700000123000 },
      state: {
        patient: { name: "Anil Rao", diagnosis: "DKA", bed: "3", age: 34 },
        vitals: [{ hr: 108, rr: 26 }],
        labs: [{ k: 5.4, ph: 7.12 }],
      },
    };
    h.store.set("icuGroups/grp1/patients/ptMig", clone(legacy));

    // Baseline read shape from mapPatientDoc on the legacy plaintext doc
    const expected = G._mapPatientDoc("ptMig", clone(legacy));

    const snapshots = [];
    const off = G.subscribePatients("grp1", (list) => { snapshots.push(list); });
    await flush(60);
    off();

    // Check write sequence: first set must write enc ONLY (without DELETE_SENTINEL),
    // and only AFTER that confirmed write may a second set delete name/dx/bed/state.
    assert.equal(h.ops.length, 2, "two sequential writes: enc first, then delete plaintext");
    assert.ok(C.isCipher(h.ops[0].data.enc), "first write writes enc ciphertext");
    assert.equal(h.ops[0].merge, true, "first write uses merge:true");
    assert.equal("name" in h.ops[0].data, false, "first write does not delete plaintext");
    assert.equal(h.ops[1].data.name, DELETE_SENTINEL, "second write deletes plaintext name");
    assert.equal(h.ops[1].data.dx, DELETE_SENTINEL, "second write deletes plaintext dx");
    assert.equal(h.ops[1].data.bed, DELETE_SENTINEL, "second write deletes plaintext bed");
    assert.equal(h.ops[1].data.state, DELETE_SENTINEL, "second write deletes plaintext state");

    const stored = h.store.get("icuGroups/grp1/patients/ptMig");
    assert.ok(C.isCipher(stored.enc), "stored doc now has enc");
    assert.equal("name" in stored, false, "stored doc has no plaintext name");
    assert.equal("dx" in stored, false, "stored doc has no plaintext dx");
    assert.equal("bed" in stored, false, "stored doc has no plaintext bed");
    assert.equal("state" in stored, false, "stored doc has no plaintext state");
    assert.equal(stored.severity, "review", "operational severity preserved");
    assert.equal(new Date(stored.expiresAt).getTime(), expiry.getTime(), "DPDP expiresAt not extended or removed");

    // Final decrypted read matches legacy read identically
    const readBack = await G._mapPatientDocDec("ptMig", stored, "grp1");
    assert.deepEqual(readBack, expected);
    assert.ok(snapshots.length >= 1);
    assert.deepEqual(snapshots[snapshots.length - 1][0], expected);
  } finally {
    h.restore();
  }
});

test("failed write leaves plaintext doc intact (both encrypted write failure and key failure)", async () => {
  // Case 1: Firestore write for `enc` fails
  const h1 = makeHarness({
    failSetOn: (data) => Boolean(data && data.enc),
  });
  try {
    const G = h1.win.SMD_ICU_GROUPS;
    const legacy = {
      name: "Meena Kumari",
      dx: "CAP",
      bed: "7",
      state: { patient: { name: "Meena Kumari", diagnosis: "CAP", bed: "7" }, vitals: [{ hr: 92 }] },
    };
    h1.store.set("icuGroups/grp1/patients/ptFail1", clone(legacy));

    let seen = null;
    const off = G.subscribePatients("grp1", (list) => { seen = list; });
    await flush(50);
    off();

    assert.equal(h1.ops.length, 1, "only the failed enc write was attempted; delete was never called");
    assert.deepEqual(h1.store.get("icuGroups/grp1/patients/ptFail1"), legacy, "plaintext doc remains completely intact");
    assert.equal(seen[0].name, "Meena Kumari", "reader still sees patient");
  } finally {
    h1.restore();
  }

  // Case 2: Delete step fails after enc write succeeds -> enc saved, plaintext intact, reads back identical,
  // and subsequent open finishes stripping plaintext once writes succeed again.
  let blockDelete = true;
  const h2 = makeHarness({
    failSetOn: (data) => blockDelete && data && data.name === DELETE_SENTINEL,
  });
  try {
    const G = h2.win.SMD_ICU_GROUPS;
    const legacy = {
      name: "Vikram Patel",
      dx: "Stroke",
      bed: "2",
      state: { patient: { name: "Vikram Patel", diagnosis: "Stroke", bed: "2" } },
    };
    h2.store.set("icuGroups/grp1/patients/ptPartial", clone(legacy));

    const off = G.subscribePatients("grp1", () => {});
    await flush(50);
    off();

    const mid = h2.store.get("icuGroups/grp1/patients/ptPartial");
    assert.ok(h2.win.SMD_ICU_CRYPTO.isCipher(mid.enc), "enc was written");
    assert.equal(mid.name, "Vikram Patel", "plaintext stayed intact when delete failed");

    // Re-open once writes work again -> partial migration cleans up plaintext
    blockDelete = false;
    let finalList = null;
    const off2 = G.subscribePatients("grp1", (list) => { finalList = list; });
    await flush(50);
    off2();

    const done = h2.store.get("icuGroups/grp1/patients/ptPartial");
    assert.ok(h2.win.SMD_ICU_CRYPTO.isCipher(done.enc));
    assert.equal("name" in done, false, "leftover plaintext cleaned up on next open");
    assert.equal(finalList[0].name, "Vikram Patel");
  } finally {
    h2.restore();
  }
});

test("doc with corrupt enc is re-encrypted from plaintext (plaintext wins, old enc discarded)", async () => {
  const h = makeHarness();
  try {
    const G = h.win.SMD_ICU_GROUPS;
    const C = h.win.SMD_ICU_CRYPTO;
    h.store.set("icuGroups/grp1/patients/ptCorrupt", {
      enc: "eg1:badciphertext",
      name: "Safe Name",
      dx: "Safe Dx",
      bed: "9",
      state: { patient: { name: "Safe Name", diagnosis: "Safe Dx", bed: "9" } },
    });
    const ok = await G._migratePatientDoc(h.win.SMD_DB, "grp1", "ptCorrupt", h.store.get("icuGroups/grp1/patients/ptCorrupt"));
    assert.equal(ok, true, "migration succeeds by encrypting from plaintext");
    assert.equal(h.ops.length, 2, "enc write first, then plaintext delete");
    assert.ok(C.isCipher(h.ops[0].data.enc), "first write writes fresh enc from plaintext");
    const stored = h.store.get("icuGroups/grp1/patients/ptCorrupt");
    assert.ok(C.isCipher(stored.enc), "stored enc replaced with a valid ciphertext");
    assert.equal("name" in stored, false, "plaintext removed only after confirmed enc write");
    const round = await C.decObj("grp1", stored.enc);
    assert.equal(round.name, "Safe Name");
    assert.equal(round.dx, "Safe Dx");
    assert.equal(round.bed, "9");
  } finally {
    h.restore();
  }
});

test("stale enc + newer plaintext: display shows plaintext before migration, migration stores newer plaintext in enc", async () => {
  const h = makeHarness();
  try {
    const G = h.win.SMD_ICU_GROUPS;
    const C = h.win.SMD_ICU_CRYPTO;
    const oldState = { patient: { name: "Old Name", diagnosis: "Old Dx", bed: "1" }, vitals: [{ hr: 70 }] };
    const staleEnc = await C.encObj("grp1", { name: "Old Name", dx: "Old Dx", bed: "1", state: oldState });
    const newState = { patient: { name: "New Name", diagnosis: "New Dx", bed: "5" }, vitals: [{ hr: 110 }] };
    const mixed = {
      enc: staleEnc,
      name: "New Name",
      dx: "New Dx",
      bed: "5",
      severity: "critical",
      savedAt: 1700000200000,
      state: newState,
    };
    h.store.set("icuGroups/grp1/patients/ptStale", clone(mixed));

    // Display before migration: newest plaintext wins over stale enc.
    const shown = await G._mapPatientDocDec("ptStale", clone(mixed), "grp1");
    assert.equal(shown.name, "New Name", "display shows newer plaintext name, not stale enc");
    assert.equal(shown.dx, "New Dx");
    assert.equal(shown.bed, "5");
    assert.deepEqual(shown.state, newState);
    assert.equal(shown.locked, undefined, "plaintext beside enc is shown, not locked");

    // Migration: encrypt FROM plaintext, write enc first, then strip plaintext.
    const ok = await G._migratePatientDoc(h.win.SMD_DB, "grp1", "ptStale", clone(mixed));
    assert.equal(ok, true);
    assert.equal(h.ops.length, 2, "enc write first, then plaintext delete");
    assert.ok(C.isCipher(h.ops[0].data.enc), "first write writes enc");
    assert.equal(h.ops[0].merge, true);
    assert.equal("name" in h.ops[0].data, false, "first write does not delete plaintext yet");
    assert.equal(h.ops[1].data.name, DELETE_SENTINEL, "second write deletes plaintext");

    const stored = h.store.get("icuGroups/grp1/patients/ptStale");
    assert.ok(C.isCipher(stored.enc), "stored doc has enc");
    assert.equal("name" in stored, false, "plaintext name removed");
    assert.equal("dx" in stored, false, "plaintext dx removed");
    assert.equal("bed" in stored, false, "plaintext bed removed");
    assert.equal("state" in stored, false, "plaintext state removed");
    assert.equal(stored.severity, "critical", "operational fields preserved");

    const pii = await C.decObj("grp1", stored.enc);
    assert.equal(pii.name, "New Name", "stored enc decrypts to the NEWER plaintext, not stale enc");
    assert.equal(pii.dx, "New Dx");
    assert.equal(pii.bed, "5");
    assert.deepEqual(pii.state, newState);

    const readBack = await G._mapPatientDocDec("ptStale", stored, "grp1");
    assert.equal(readBack.name, "New Name");
    assert.equal(readBack.dx, "New Dx");
    assert.deepEqual(readBack.state, newState);
  } finally {
    h.restore();
  }
});

test("upsertPatient on new client never sends plaintext PHI values in its write", async () => {
  const h = makeHarness();
  try {
    const G = h.win.SMD_ICU_GROUPS;
    await G.upsertPatient("grp1", "ptUpsert", { patient: { name: "Pat Secret", diagnosis: "Secret Dx", bed: "8" }, vitals: [] }, "Admitted");
    assert.equal(h.ops.length, 1, "single upsert write");
    const sent = h.ops[0].data;
    assert.ok(h.win.SMD_ICU_CRYPTO.isCipher(sent.enc), "write carries enc ciphertext");
    assert.equal(sent.name, DELETE_SENTINEL, "plaintext name replaced by delete sentinel");
    assert.equal(sent.dx, DELETE_SENTINEL, "plaintext dx replaced by delete sentinel");
    assert.equal(sent.bed, DELETE_SENTINEL, "plaintext bed replaced by delete sentinel");
    assert.equal(sent.state, DELETE_SENTINEL, "plaintext state replaced by delete sentinel");
    assert.equal(JSON.stringify(sent).includes("Pat Secret"), false, "no plaintext PHI value in the write");
  } finally {
    h.restore();
  }
});

test("upsertPatient fails closed when key endpoint fails, and key cache is scoped per uid", async () => {
  const h = makeHarness({ keyStatus: 503, uid: "docA" });
  try {
    const G = h.win.SMD_ICU_GROUPS;
    await assert.rejects(() => G.upsertPatient("grp1", "pt1", { patient: { name: "Secret" } }, "Save"));
    assert.equal(h.store.has("icuGroups/grp1/patients/pt1"), false, "no cleartext written on key failure");
  } finally {
    h.restore();
  }

  // Account switch does not reuse previous user's cached key
  let allow = true;
  const hAcc = makeHarness({ keyStatus: () => (allow ? 200 : 403), uid: "docA" });
  try {
    await hAcc.win.SMD_ICU_CRYPTO.fetchKey("grp1");
    assert.equal(hAcc.keyFetches, 1);
    // Same user hits cache
    await hAcc.win.SMD_ICU_CRYPTO.fetchKey("grp1");
    assert.equal(hAcc.keyFetches, 1);
    // Switch to docB (not a member -> 403) must NOT hit docA's cached key
    hAcc.setUid("docB");
    allow = false;
    await assert.rejects(() => hAcc.win.SMD_ICU_CRYPTO.fetchKey("grp1"), /key_http_403/);
    assert.equal(hAcc.keyFetches, 2);
  } finally {
    hAcc.restore();
  }
});
