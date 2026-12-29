/* The hospital staff session ends with the StewardMD sign-in it was opened under.
 *
 * It lasts up to 12 hours on the server, so one left on a shared phone recorded the next user's ward entries as
 * the previous person. The real files run in a small sandbox: every sign-out route, the account-change guard, the
 * unsent bedside entries (kept, never sent as anyone else), the "Acting as" strip and the way from the front desk
 * to the ward. The browser is faked; the tokens are the server's own.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const { mintStaffSession } = await import("../functions/_opd_auth.js");

const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const ENV = { QUEUE_TOKEN_SECRET: "test-secret-that-is-long-enough-for-hmac" };
const tokFor = (org, id) => mintStaffSession(ENV, org, id, Date.now());
const settle = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const DR_A = { uid: "uid-a", email: "a@x.test" }, DR_B = { uid: "uid-b", email: "b@x.test" };
const rec = (u) => JSON.stringify({ type: "google", uid: u.uid, email: u.email });

function phone({ store = {}, user = null, files = ["signout-fix.js", "hospital-auth.js"], routes = {}, confirm = () => true, sso = "in" } = {}) {
  const ls = new Map(Object.entries(store)), win = {}, doc = {}, calls = [], log = [], byId = new Map(), confirms = [], toasts = [];
  const mk = (tag) => ({
    tagName: tag, id: "", _html: "", style: {}, attrs: {}, listeners: {}, children: [],
    get innerHTML() { return this._html; }, set innerHTML(v) { this._html = String(v); },
    classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, focus() {},
    appendChild(c) { this.children.push(c); if (c.id) byId.set(c.id, c); return c; },
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }, removeEventListener() {},
    querySelector(sel) { return sel === ".q-fd" && /class="q-fd"/.test(this._html) ? {} : null; }, querySelectorAll: () => [], closest: () => null,
  });
  const sb = {
    console, Promise, Date, JSON, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, atob, crypto: webcrypto,
    navigator: { userAgent: "node", onLine: true }, location: { href: "", search: "", hash: "", reload: () => log.push("reload") },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    document: { readyState: "complete", visibilityState: "visible", body: mk("body"), head: mk("head"), documentElement: mk("html"), createElement: mk,
      getElementById: (id) => byId.get(id) || null, querySelector: () => null, querySelectorAll: () => [],
      addEventListener: (t, f) => (doc[t] ||= []).push(f), removeEventListener() {} },
    addEventListener: (t, f) => (win[t] ||= []).push(f), dispatchEvent: (e) => { (win[e.type] || []).forEach((f) => f(e)); return true; },
    Event: class { constructor(type) { this.type = type; } },
    confirm: (m) => { confirms.push(m); return confirm(m); }, toast: (m) => toasts.push(m), prompt: () => "", scrollTo() {}, scrollY: 0,
    SMD_SSO: { state: () => sso },
    fetch: (url, o = {}) => {
      const c = { path: String(url).replace(/^https?:\/\/[^/]+/, ""), headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : null };
      calls.push(c);
      const h = routes[c.path.split("?")[0]];
      if (h === "network") return Promise.reject(new Error("offline"));
      const out = typeof h === "function" ? h(c) : h || { ok: false, error: "not_found" };
      return Promise.resolve({ ok: !!out.ok, status: out.ok ? 200 : 404, json: () => Promise.resolve(out) });
    },
  };
  const setUser = (u) => { sb.SMD_AUTH.currentUser = u ? { ...u, getIdToken: () => Promise.resolve("jwt-" + u.uid) } : null; };
  sb.SMD_AUTH = { signOut: () => { log.push("firebase"); setUser(null); return Promise.resolve(); }, onAuthStateChanged: () => () => {} };
  setUser(user);
  sb.firebase = { auth: () => sb.SMD_AUTH };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  vm.createContext(sb);
  for (const f of files) vm.runInContext(src(f), sb, { filename: f });
  const signOutTap = () => { const t = { closest: () => t }; (doc.click || []).forEach((f) => f({ target: t, preventDefault() {}, stopImmediatePropagation() {} })); };
  const resume = () => (doc.visibilitychange || []).forEach((f) => f({}));
  const tap = (id, attr, act) => { const t = { getAttribute: (k) => (k === attr ? act : null), disabled: false, id: "" }; t.closest = () => t; byId.get(id).listeners.click.forEach((f) => f({ target: t, preventDefault() {}, stopPropagation() {} })); };
  return { sb, ls, calls, log, confirms, toasts, setUser, signOutTap, resume, tap, el: (id) => byId.get(id) };
}
/** A phone where Dr A's StewardMD account is in, and `staff` has signed in to org-a on it. */
async function shared(opts = {}) {
  const tok = await tokFor("org-a", "nurse1");
  const p = phone({ user: DR_A, ...opts, store: { stewardmd_account: rec(DR_A), smd_opd_workplace: "wardsynq:org-a", ...(opts.store || {}) } });
  p.ls.set("smd_opd_staff_tok", tok);
  p.sb.SMD_HOSPITAL_AUTH.noteStaffSession(tok);
  return { ...p, tok };
}

test("signing out of StewardMD ends the hospital staff session, even when the hospital cannot be told", async () => {
  for (const unbind of [() => Promise.resolve({ ok: true }), () => Promise.reject(new Error("offline")), () => { throw new Error("broken"); }]) {
    const p = await shared();
    const seen = [];
    p.sb.SMD_WSQ_PUSH = { bound: () => ({ "org-a": "tail" }), accountSignOut: () => Promise.resolve({ ok: true }),
      unbind: (org) => { seen.push([org, p.sb.SMD_HOSPITAL_AUTH.staffTokenFor(org)]); return unbind(); } };
    let closed = 0; p.sb.WARD = { close: () => closed++ };
    p.signOutTap();
    assert.equal(p.ls.has("smd_opd_staff_tok"), false, "gone before any network answer");
    await settle();
    assert.deepEqual(seen[0], ["org-a", p.tok], "alerts are released with the session being ended");
    assert.equal(p.ls.has("smd_opd_workplace"), false);
    assert.equal(p.ls.has("smd_opd_staff_owner"), false);
    assert.ok(closed >= 1, "the ward forgets its patients");
    assert.deepEqual(p.log, ["firebase", "reload"]);
    assert.equal(p.sb.SMD_HOSPITAL_AUTH.staffTokenFor("org-a"), "");
  }
});

test("a phone that could not be taken off the hospital's alerts says so on the next launch; a confirmed release does not", async () => {
  for (const [ok, left] of [[false, true], [true, false]]) {
    const p = await shared();
    p.sb.SMD_WSQ_PUSH = { bound: () => ({ "org-a": "tail" }), accountSignOut: () => Promise.resolve({ ok: true }), unbind: () => Promise.resolve({ ok }) };
    await p.sb.SMD_HOSPITAL_AUTH.releaseAccount();
    assert.equal(p.ls.has("smd_wsq_push_unbind_failed"), left);
  }
});

test("the end of a guest session ends it too, before the reload", async () => {
  const guest = await shared({ user: null, store: { stewardmd_account: "null" }, files: ["signout-fix.js", "hospital-auth.js", "guest-timer.js"] });
  guest.ls.set("stewardmd_account", JSON.stringify({ type: "guest", expiresAt: Date.now() - 1000 }));
  guest.sb.SMD_GUEST_BAR.tick();
  await settle();
  assert.equal(guest.ls.has("smd_opd_staff_tok"), false, "guest timer");
  assert.ok(guest.log.includes("reload"));
});

test("another account signed in: the session is never sent, and ends on resume or on the sign-in event", async () => {
  for (const how of ["resume", "event"]) {
    const p = await shared();
    p.resume();
    assert.ok(p.ls.has("smd_opd_staff_tok"), "the same account keeps it");
    p.setUser(DR_B); p.ls.set("stewardmd_account", rec(DR_B));
    const h = await p.sb.SMD_HOSPITAL_AUTH.headersFor("org-a");
    assert.equal(h["X-Staff-Token"], undefined, "not sent even before the guard has run");
    assert.equal(h.Authorization, "Bearer jwt-uid-b");
    if (how === "resume") p.resume(); else p.sb.dispatchEvent({ type: "smd:auth" });
    assert.equal(p.ls.has("smd_opd_staff_tok"), false, how);
    assert.match(p.toasts[0], /Hospital sign-in ended/);
  }
});

test("app start: a session nobody can be shown to have started ends; one still being restored is not touched", async () => {
  const tok = await tokFor("org-a", "nurse1");
  const old = phone({ user: DR_A, store: { stewardmd_account: rec(DR_A), smd_opd_staff_tok: tok } });
  old.resume();
  assert.equal(old.ls.has("smd_opd_staff_tok"), false, "stored before the account was remembered with it");

  const own = JSON.stringify({ t: tok.slice(-12), u: DR_A.uid, e: DR_A.email });
  const restoring = phone({ sso: "restoring", store: { smd_opd_staff_tok: tok, smd_opd_staff_owner: own } });
  restoring.resume();
  assert.ok(restoring.ls.has("smd_opd_staff_tok"), "nobody yet is not nobody");
  const out = phone({ sso: "out", store: { smd_opd_staff_tok: tok, smd_opd_staff_owner: own } });
  out.resume();
  assert.equal(out.ls.has("smd_opd_staff_tok"), false, "Firebase answered: nobody is signed in");
  const lapsed = phone({ sso: "out", store: { stewardmd_account: rec(DR_A), smd_opd_staff_tok: tok, smd_opd_staff_owner: own } });
  lapsed.resume();
  assert.ok(lapsed.ls.has("smd_opd_staff_tok"), "the same person's lapsed sign-in is not another person");
  // The next guest is another person.
  const g = phone({ sso: "out", store: { stewardmd_account: JSON.stringify({ type: "guest", expiresAt: 2 }), smd_opd_staff_tok: tok, smd_opd_staff_owner: JSON.stringify({ t: tok.slice(-12), u: "guest:1", e: "" }) } });
  g.resume();
  assert.equal(g.ls.has("smd_opd_staff_tok"), false);
});

test("unsent ward entries: signing out says so and can be cancelled; none waiting asks nothing", async () => {
  const p = await shared({ confirm: () => false, store: { smd_ward_unsent: JSON.stringify({ "staff:org-a~nurse1": 2, "fb:uid-z": 5 }) } });
  p.signOutTap(); await settle();
  assert.equal(p.confirms.length, 1);
  assert.match(p.confirms[0], /^2 ward entries have not reached/, "their own, not the ones another person left");
  assert.ok(p.ls.has("smd_opd_staff_tok"), "cancelled: still signed in");
  assert.deepEqual(p.log, []);
  const none = await shared(); none.signOutTap(); await settle();
  assert.equal(none.confirms.length, 0);
});

test("a sign-out part way through a sync never sends the rest under the next credential, and nothing is lost", async () => {
  const { sb } = phone({ files: ["ward-offline.js"] });
  let me = "staff:org-a~nurse1"; const sent = [], counts = [];
  const store = { ...sb.WARD_OFFLINE.memoryStore(), durable: true };
  const box = sb.WARD_OFFLINE.create({ store, actor: () => me, headers: () => Promise.resolve({}), onCounts: (c) => counts.push({ ...c }),
    fetch: (u, o) => { sent.push([me, JSON.parse(o.body).n]); me = "fb:uid-b"; return Promise.resolve({ status: 200, json: () => ({ ok: true }) }); } });
  await box.enqueue("fluid", { n: 1, entries: [] }); await box.enqueue("fluid", { n: 2, entries: [] });
  assert.deepEqual(counts.at(-1), { "staff:org-a~nurse1": 2 });
  const r = await box.sync();
  assert.deepEqual(sent, [["staff:org-a~nurse1", 1]], "the second entry was not sent as fb:uid-b");
  assert.equal(r.stopped, "auth");
  assert.equal((await box.list()).length, 1, "still held for the nurse");
  assert.equal(box.state().waiting, 0); assert.equal(box.state().others, 1);
  assert.equal((await box.sync()).sent, 0);
  me = "staff:org-a~nurse1";
  assert.equal((await box.sync()).sent, 1, "sent when the nurse is back");
});

test("sign-out empties the ward's read cache on this device and leaves the outbox alone", async () => {
  const p = await shared();
  const cleared = []; let onlyCache = null;
  p.sb.indexedDB = { open: (name, v) => {
    assert.deepEqual([name, v], ["wardsynq-offline-v1", 1]);
    const req = {}; setTimeout(() => { req.result = { close() {}, transaction: (b) => { onlyCache = b; const t = { objectStore: (s) => ({ clear: () => { cleared.push(s); setTimeout(() => t.oncomplete(), 0); } }) }; return t; } }; req.onsuccess(); }, 0); return req; } };
  await p.sb.SMD_HOSPITAL_AUTH.releaseAccount();
  assert.equal(onlyCache, "cache"); assert.ok(cleared.length && cleared.every((s) => s === "cache"));
});

// ---- the ward and the front desk ------------------------------------------------------------------------------

const WHO = (over) => ({ ok: true, kind: "staff", name: "nurse1", role: "nurse", orgId: "org-a", orgCode: "ASHA", mode: "wardsynq", caps: ["queue.view", "emr.view", "emr.vitals"], ...over });
const BOARD = { ok: true, rooms: [], pool: [] };
const APP = ["signout-fix.js", "hospital-auth.js", "ward-offline.js", "ward.js", "queue.js"];
const deskRoutes = (who, board = BOARD) => ({ "/api/queue/whoami": who, "/api/queue/opd-board": board,
  "/api/queue/ward/list": { ok: true, patients: [] }, "/api/queue/ward/staff-identities": { ok: true, identities: { nurse1: { name: "Asha Rao", employeeId: "N-12", role: "nurse" } } } });

test("the ward says who is being recorded: name, role, and the account instead when the session is another hospital's", async () => {
  const p = await shared({ files: APP, routes: deskRoutes(WHO()) });
  p.sb.WARD.open({ orgId: "org-a" });
  assert.match(p.el("smdWard").innerHTML, /Acting as <b>nurse1<\/b>/, "never blank while the server is asked");
  await settle();
  const bar = p.sb.WARD._render(p.sb.WARD._st);
  assert.match(bar, /Acting as <b>Asha Rao \(N-12\)<\/b>, nurse/);
  assert.match(bar, /data-w-act="switchuser"/);
  for (const view of ["chart", "offline", "reports"]) assert.match(p.sb.WARD._render({ ...p.sb.WARD._st, view }), /id="wActing"/, view);
  p.sb.WARD.open({ orgId: "org-b" }); await settle();
  assert.equal(p.sb.WARD._st.acting.staff, false, "the account acts in hospital B, and the strip says so");
  assert.equal(p.sb.WARD._st.acting.key, "fb:uid-a");
});

test("a name is escaped and a phone-number sign-in is not shown", async () => {
  const p = await shared({ files: APP });
  assert.match(p.sb.WARD._render({ ...p.sb.WARD._st, acting: { key: "staff:x", staff: true, name: "<img src=x>", role: "" } }), /&lt;img src=x&gt;/);
  p.ls.set("smd_opd_staff_tok", await tokFor("org-a", "9876543210"));
  p.sb.SMD_HOSPITAL_AUTH.noteStaffSession(p.ls.get("smd_opd_staff_tok"));
  p.sb.WARD.open({ orgId: "org-a" });
  assert.ok(!p.el("smdWard").innerHTML.includes("9876543210"));
});

test("hospital staff who sign in at the front desk reach the ward of their own hospital", async () => {
  const p = await shared({ files: APP, store: { smd_opd_workplace: "" }, routes: deskRoutes(WHO()) });
  p.sb.QUEUE.open(); await settle();
  assert.match(p.el("smdQueue").innerHTML, /data-q-act="fdward"/);
  assert.equal(p.ls.get("smd_opd_workplace"), "wardsynq:org-a", "the home screen's ward button opens it too");
  p.tap("smdQueue", "data-q-act", "fdward"); await settle();
  const list = p.calls.find((c) => c.path.startsWith("/api/queue/ward/list"));
  assert.match(list.path, /orgId=org-a/);
  assert.equal(list.headers["X-Staff-Token"], p.tok);
  // Signing out at the desk leaves nothing of that hospital behind.
  p.tap("smdQueue", "data-q-act", "staffout"); await settle();
  assert.equal(p.ls.has("smd_opd_staff_tok"), false);
  assert.equal(p.ls.has("smd_opd_workplace"), false);
  assert.equal(p.sb.WARD._st.orgId, "");
});

test("the ward is offered only to a role that reads charts, in a hospital that runs WardSynQ, and still when the clinic board is refused", async () => {
  for (const [who, board, offered] of [[WHO({ caps: ["queue.view"] }), BOARD, false], [WHO({ mode: "native" }), BOARD, false], [WHO({ twoStepRequired: true }), BOARD, false], [WHO(), { ok: false }, true]]) {
    const p = await shared({ files: APP, store: { smd_opd_workplace: "" }, routes: deskRoutes(who, board) });
    p.sb.QUEUE.open(); await settle();
    assert.equal(/fdward/.test(p.el("smdQueue").innerHTML), offered, JSON.stringify(who.caps) + who.mode);
  }
});

test("the desk lets go of a staff session that ended elsewhere", async () => {
  const p = await shared({ files: APP, routes: deskRoutes(WHO()) });
  p.sb.QUEUE.open(); await settle();
  p.setUser(DR_B); p.ls.set("stewardmd_account", rec(DR_B)); p.resume();
  assert.match(p.el("smdQueue").innerHTML, /hospital sign-in ended/i);
  assert.equal(p.sb.QUEUE._st.staffTok, ""); assert.equal(p.sb.QUEUE._st.staffWho, null);
});
