import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const CLINIC_SRC = readFileSync(new URL("../personal-clinic.js", import.meta.url), "utf8");
const QUEUE_SRC = readFileSync(new URL("../queue.js", import.meta.url), "utf8");
const INDEX_HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const SW_SRC = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

function makeMemStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(String(k), String(v)); },
    removeItem(k) { m.delete(String(k)); },
    get length() { return m.size; },
    key(i) { return Array.from(m.keys())[i] ?? null; },
    _raw() { return Object.fromEntries(m.entries()); }
  };
}

function loadClinic(initialLS) {
  const ls = makeMemStorage(initialLS);
  const win = { localStorage: ls };
  const mod = { exports: {} };
  new Function("window", "module", "crypto", "TextEncoder", "TextDecoder", "btoa", "atob", CLINIC_SRC)(
    win,
    mod,
    webcrypto,
    TextEncoder,
    TextDecoder,
    (s) => Buffer.from(s, "binary").toString("base64"),
    (s) => Buffer.from(s, "base64").toString("binary")
  );
  const C = win.SMD_CLINIC;
  C.configure({ localStorage: ls, secureStorage: null, crypto: webcrypto });
  return { C, ls };
}

test("changePasscode verifies current passcode, rejects wrong current passcode, and re-encrypts with new passcode", async () => {
  const { C } = loadClinic({});
  const s = await C.setupPasscode("clinic-pass-old-1");
  assert.equal(s.ok, true);
  const pid = C.addPatient({ name: "Meera Nair", age: "41", sex: "Female", phone: "9876543210" });
  C.saveConsult(pid, { complaint: "Fever" }, { complaint: "Fever" }, { author: "Dr Rao" });
  await C.flush();

  const bad = await C.changePasscode("wrong-current-pass", "clinic-pass-new-2");
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "wrong_password");

  const good = await C.changePasscode("clinic-pass-old-1", "clinic-pass-new-2");
  assert.equal(good.ok, true);
  await C.lock();
  assert.equal(C.needsUnlock(), true);

  const oldUnlock = await C.unlock("clinic-pass-old-1");
  assert.equal(oldUnlock.ok, false);
  assert.equal(oldUnlock.error, "wrong_password");

  const newUnlock = await C.unlock("clinic-pass-new-2");
  assert.equal(newUnlock.ok, true);
  assert.equal(C.getPatient(pid).name, "Meera Nair");
  assert.equal(C.getConsult(pid).complaint, "Fever");
});

test("queue.js openTicketEmr triggers init() and open({ afterUnlock, closeOnUnlock: true }) when SMD_CLINIC is locked", async () => {
  const opened = [];
  const clinicOpens = [];
  let unlocked = false;
  const clinicStub = {
    needsUnlock: () => !unlocked,
    init: () => Promise.resolve({ ok: false, mode: "needs_unlock" }),
    open: (opts) => { clinicOpens.push(opts); },
    addPatient: () => "p_local_1",
    getPatient: () => ({ id: "p_local_1", mrn: "SMD-ABC-001", phone: "9999900000" }),
    listPatients: () => [],
    localStore: { getConsult: () => ({}), saveConsult: () => {} }
  };
  const win = {
    localStorage: makeMemStorage({}),
    addEventListener: () => {},
    OPDEMR: { openProfile: (o) => opened.push(o) },
    SMD_CLINIC: clinicStub,
    toast: () => {}
  };
  const doc = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ classList: { add() {}, remove() {} }, style: {} }),
    body: { appendChild() {} },
    addEventListener: () => {}
  };
  try { new Function("window", "document", "location", QUEUE_SRC)(win, doc, { search: "" }); } catch (e) {}
  const Q = win.QUEUE;
  Object.assign(Q._st, {
    session: { id: "s1", doctorName: "Dr Asha" },
    me: { name: "Dr Asha" },
    orgId: "org_clinic_1",
    ghisToken: null,
    tickets: [{ id: "t1", name: "Ramesh", ghisPatientId: "" }]
  });

  Q._openTicketEmr("t1", "assess");
  assert.equal(opened.length, 0, "must not open EMR before clinic unlocks");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(clinicOpens.length, 1, "prompts clinic unlock overlay");
  assert.equal(clinicOpens[0].closeOnUnlock, true);

  unlocked = true;
  clinicOpens[0].afterUnlock();
  assert.equal(opened.length, 1, "opens EMR after unlock callback fires");
  assert.equal(opened[0].source, "local");
  assert.equal(opened[0].patientId, "p_local_1");
});

test("personal-clinic.js and queue.js are ES5-clean, index.html bumps ?v= tokens, sw.js bumps CACHE, and app-facing strings have no em-dash/en-dash", () => {
  assert.match(INDEX_HTML, /(?:<script src="\/personal-clinic\.js|"\/personal-clinic\.js)\?v=gold6-pm1-wa1-p1clinic1[^"]*"/); // contains: later PRs append their own markers
  assert.match(INDEX_HTML, /(?:<script src="\/queue\.js|"\/queue\.js)\?v=[^"]*-p1clinic1[^"]*"/);
  assert.match(SW_SRC, /var CACHE = "[^"]*-p1clinic1[-"]/);

  // Strip JS comments and confirm ES5 syntax & zero forbidden template literals or let/const/arrow.
  const stripped = CLINIC_SRC
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
  assert.equal(/\b(?:let|const|class)\s+/.test(stripped), false, "personal-clinic.js must stay ES5 (no let/const/class)");
  assert.equal(/=>/.test(stripped), false, "personal-clinic.js must stay ES5 (no arrow functions)");
  assert.equal(/`/.test(stripped), false, "personal-clinic.js must stay ES5 (no template literals)");
  assert.equal(/[—–]/.test(stripped), false, "personal-clinic.js code/UI strings must contain no em-dash or en-dash");

  const strippedQueue = QUEUE_SRC
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
  assert.equal(/\b(?:let|const|class)\s+/.test(strippedQueue), false, "queue.js must stay ES5");
  assert.equal(/=>/.test(strippedQueue), false, "queue.js must stay ES5");
  assert.equal(/`/.test(strippedQueue), false, "queue.js must stay ES5");
  assert.equal(/[—–]/.test(strippedQueue), false, "queue.js must contain no em-dash or en-dash");

  // Check NFC scan path in index.html handles locked SMD_CLINIC.
  assert.match(INDEX_HTML, /C\.needsUnlock && C\.needsUnlock\(\)/);
  assert.match(INDEX_HTML, /openLocalByUhid\(C, uhid\)/);
});
