/* Loads the REAL icu.js in a vm with just enough DOM, a hand-turned clock for timers, and a fake
 * shared-unit API (window.SMD_ICU_GROUPS). Used by the icu-import-* and icu-merge tests. */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = readFileSync(join(ROOT, "icu.js"), "utf8");
const TIMELINE = readFileSync(join(ROOT, "icu-timeline.js"), "utf8");

function fakeEl() {
  const cls = new Set();
  const el = {
    style: {}, dataset: {}, children: [], value: "", textContent: "", innerHTML: "", scrollTop: 0,
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : on; v ? cls.add(c) : cls.delete(c); return v; } },
    addEventListener() {}, removeEventListener() {}, appendChild(c) { return c; }, removeChild() {}, remove() {}, insertBefore() {},
    querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, setAttribute() {}, removeAttribute() {}, contains: () => false,
    focus() {}, blur() {}, click() {}, closest: () => null, getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }), scrollIntoView() {},
  };
  return el;
}

export function loadIcu({ ls = {}, api = null, uid = "docA", name = "", confirm = true, before = null } = {}) {
  const store = { smd_icu_groups: api || before ? "1" : "0", ...ls };
  let timers = [], seq = 1, clock = Date.parse("2026-12-28T10:00:00Z");
  const toasts = [], listeners = {};
  const document = {
    hidden: false, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), activeElement: null,
    createElement: fakeEl, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {}, createTextNode: () => fakeEl(),
  };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } }
  const win = {
    document, location: { search: "", href: "https://x/", hash: "", pathname: "/" }, navigator: { userAgent: "node", onLine: true, vibrate() {} },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {}, matchMedia: () => ({ matches: false, addListener() {}, addEventListener() {} }),
    setTimeout: (f, ms = 0) => { const t = { id: seq++, at: clock + ms, f }; timers.push(t); return t.id; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
    setInterval: () => 0, clearInterval() {}, requestAnimationFrame: (f) => win.setTimeout(f, 0),
    fetch: async () => ({ ok: false, json: async () => ({}) }), confirm: () => confirm, alert() {}, toast: (m) => toasts.push(m),
    console: { log() {}, warn() {}, error() {}, info() {} }, Date: FakeDate, Math, JSON, Promise,
    SMD_AUTH: { currentUser: { uid, displayName: name, getIdToken: async () => "t" }, onAuthStateChanged() {} },
    SMD_ICU_GROUPS: api,
  };
  win.window = win; win.self = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  if (before) before(win, (file) => vm.runInContext(readFileSync(join(ROOT, file), "utf8"), ctx));
  vm.runInContext(TIMELINE, ctx);
  vm.runInContext(SRC, ctx);
  const settle = async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
  // Move the clock on, running timers in order.
  const tick = async (ms = 0) => {
    const end = clock + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due); clock = Math.max(clock, due.at); due.f(); await settle();
    }
    clock = end; await settle();
  };
  const fire = async (t) => { for (const f of listeners[t] || []) f({}); await settle(); };
  return { win, fire, ICU: win.ICU, S: () => win.ICU.state(), store, toasts, tick, settle, now: () => clock, roster: () => win.ICU.listPatients() };
}

/* In-memory shared unit. docs: pid -> state. writes: every upsert, with the state it carried. */
export function fakeUnit({ gid = "g1" } = {}) {
  const docs = new Map(), subs = new Map(), writes = [], events = [];
  const plain = (o) => JSON.parse(JSON.stringify(o));
  const u = {
    docs, writes, events, held: false,
    emit(pid) { const st = docs.get(pid); for (const f of subs.get(pid) || []) f({ patient: st ? { id: pid, state: plain(st), locked: !!u.locked } : null, timeline: [], tasks: [] }); },
    api: {
      isAdminRole: () => true, canInstruct: () => true, roleLabel: (r) => r, DESIGNATIONS: [],
      ensureIdentity() {}, setActiveGroup() {}, enterPatient() {}, leavePatient() {}, syncState: () => "synced",
      subscribeGroups(cb) { u.groupsCb = cb; cb([{ id: gid, name: "MICU", kind: "icu", unitType: "MICU", myRole: "head" }]); return () => {}; },
      subscribeMembers(g, cb) { cb([]); return () => {}; }, subscribePatients(g, cb) { u.boardCb = cb; cb([...docs].map(([id, state]) => ({ id, state: plain(state) }))); return () => {}; },
      subscribePresence: () => () => {}, subscribeTasks: () => () => {},
      subscribePatient(g, pid, cb) { if (!subs.has(pid)) subs.set(pid, new Set()); subs.get(pid).add(cb); if (!u.held) u.emit(pid); return () => subs.get(pid).delete(cb); },
      addTimelineEvent: async (g, pid, ev) => { events.push({ pid, ev }); return "e"; },
      removePatient: async (g, pid) => { docs.delete(pid); return pid; },
      upsertPatient: async (g, pid, state, text, opts) => {
        let out = plain(state);
        if (opts && opts.merge) out = plain(opts.merge(docs.has(pid) ? plain(docs.get(pid)) : null, { byName: "Dr B" }).state);
        writes.push({ gid: g, pid, state: out }); docs.set(pid, out); return opts && opts.merge ? { pid, state: out } : pid;
      },
    },
  };
  return u;
}

/* A fake Firestore shared by several devices, with real optimistic transactions: a transaction whose
 * document changed after it was read runs again. Loads the real icu-crypto.js + icu-collab.js. */
const DEL = { del: 1 };
export function fakeFirestore() {
  const docs = new Map(), ver = new Map(), subs = new Map(), state = { offline: false, txRuns: 0, onTxRead: null };
  const copy = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const snap = (path) => ({ id: path.split("/").pop(), exists: docs.has(path), data: () => copy(docs.get(path)) });
  const col = (path) => ({ forEach: (f) => { for (const p of docs.keys()) if (p.slice(0, p.lastIndexOf("/")) === path) f(snap(p)); } });
  function fire(path) { const c = path.slice(0, path.lastIndexOf("/")); for (const f of [...(subs.get(path) || [])]) f(snap(path)); for (const f of [...(subs.get(c) || [])]) f(col(c)); }
  function put(path, data, merge) { const cur = merge ? copy(docs.get(path)) || {} : {}; for (const k in data) if (data[k] === DEL) delete cur[k]; else cur[k] = copy(data[k]); docs.set(path, cur); ver.set(path, (ver.get(path) || 0) + 1); fire(path); }
  const sub = (path, f, first) => { if (!subs.has(path)) subs.set(path, new Set()); subs.get(path).add(f); f(first()); return () => subs.get(path).delete(f); };
  const off = () => { if (state.offline) throw Object.assign(new Error("client is offline"), { code: "unavailable" }); };
  let auto = 0;
  const docRef = (path) => ({
    path, id: path.split("/").pop(), get: async () => snap(path), set: async (d, o) => { off(); put(path, d, o && o.merge); }, update: async (d) => { off(); put(path, d, true); },
    delete: async () => { off(); docs.delete(path); ver.set(path, (ver.get(path) || 0) + 1); fire(path); }, onSnapshot: (f) => sub(path, f, () => snap(path)), collection: (c) => colRef(path + "/" + c),
  });
  const colRef = (path) => ({ doc: (id) => docRef(path + "/" + (id || "auto" + ++auto)), add: async (d) => { off(); const r = docRef(path + "/auto" + ++auto); put(r.path, d); return r; }, orderBy: () => colRef(path), where: () => colRef(path), onSnapshot: (f) => sub(path, f, () => col(path)) });
  const db = {
    collection: colRef, collectionGroup: () => ({ where: () => ({ onSnapshot: () => () => {} }) }),
    async runTransaction(fn) {
      for (let i = 0; i < 5; i++) {
        off(); state.txRuns++; const reads = new Map(), writes = [];
        const out = await fn({ get: async (r) => { reads.set(r.path, ver.get(r.path) || 0); const s = snap(r.path); if (state.onTxRead) await state.onTxRead(r.path); return s; }, set: (r, d, o) => writes.push([r.path, d, o && o.merge]) });
        off(); if ([...reads].some(([p, v]) => (ver.get(p) || 0) !== v)) continue;
        writes.forEach((w) => put(...w)); return out;
      }
      throw new Error("aborted");
    },
  };
  return { docs, db, state, FieldValue: { serverTimestamp: () => 1, delete: () => DEL } };
}
export function device(fsdb, { uid, name, key, ls }) {
  const real = (ms) => new Promise((r) => setTimeout(r, ms));
  const h = loadIcu({ uid, name, ls, before: (win, run) => {
    win.firebase = { firestore: { FieldValue: fsdb.FieldValue } }; win.SMD_DB = fsdb.db; win.SMD_ACCOUNT = { profile: () => ({ name }) };
    win.crypto = globalThis.crypto; win.btoa = btoa; win.atob = atob; win.TextEncoder = TextEncoder; win.TextDecoder = TextDecoder; win.Uint8Array = Uint8Array;
    win.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, key }) });
    run("icu-crypto.js"); run("icu-collab.js");
  } });
  h.wait = async (ms = 0) => { await h.tick(ms); await real(25); await h.tick(0); await real(5); };
  h.open = async (gid, pid) => { h.ICU.open(); await h.wait(10); h.ICU._grpUse({ id: gid, name: "MICU", kind: "icu", unitType: "MICU", myRole: "head" }); h.ICU.resumeView({ screen: "patient", ptId: pid }); await h.wait(10); };
  return h;
}
