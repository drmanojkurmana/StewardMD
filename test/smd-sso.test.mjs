/* One sign-in for every module (smd-sso.js, owner 2026-12-19: "After sign in AnatoMotion is again asking for sign in
 * ... All should have one single sign-in ... fix this forever").
 * Runs the real smd-sso.js, id-token.js, prep-bank-client.js and account-required.js against a fake Firebase whose
 * saved session comes back a moment AFTER the app opens, which is what made modules ask for sign-in again. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeAuth() {
  const subs = [];
  const A = {
    currentUser: null, tokenCalls: 0,
    onAuthStateChanged(fn) { subs.push(fn); },
    fire(u) { A.currentUser = u; subs.forEach((f) => f(u)); },
  };
  return A;
}
function user(uid) {
  return { uid, getIdToken: () => Promise.resolve("tok-" + uid), getIdTokenResult: () => Promise.resolve({ token: "tok-" + uid, expirationTime: new Date(Date.now() + 3600e3).toUTCString() }) };
}
function storage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
function makeWin(opts) {
  opts = opts || {};
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    id, textContent: "", style: {}, isConnected: true, hidden: false,
    classList: { set: new Set(opts.hiddenIds && opts.hiddenIds.includes(id) ? ["hidden"] : []),
      contains(c) { return this.set.has(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); } },
  });
  const listeners = {};
  const win = {
    localStorage: storage(opts.storage), console: { log() {}, warn() {} },
    setTimeout, clearTimeout, setInterval: (f, ms) => { const t = setInterval(f, ms); t.unref && t.unref(); return t; }, clearInterval,
    Promise, JSON, Date, Math, Object, String, Number, Array, Error,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    addEventListener(n, f) { (listeners[n] = listeners[n] || []).push(f); },
    dispatchEvent(e) { (listeners[e.type] || []).forEach((f) => f(e)); return true; },
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    document: {
      readyState: "complete", hidden: false,
      getElementById: (id) => el(id),
      addEventListener() {},
      head: { appendChild() {} },
    },
    getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    requestIdleCallback: (f) => setTimeout(f, 0),
    _els: els,
  };
  win.window = win;
  win.globalThis = win;
  return win;
}
function load(win, files) {
  const ctx = vm.createContext(win);
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return win;
}
const GOOGLE = JSON.stringify({ type: "google", name: "Dr M", email: "m@example.com" });

test("a module that asks before Firebase has restored the saved session waits and gets the token", async () => {
  const win = makeWin({ storage: { stewardmd_account: GOOGLE } });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  load(win, ["smd-sso.js", "id-token.js"]);
  const S = win.SMD_SSO;
  assert.equal(S.state(), "restoring");
  assert.equal(S.signedIn(), true, "the saved account counts while restoring, so nothing flashes a sign-in");
  const tokP = S.token({ wait: 3000 });
  await wait(30);
  A.fire(user("u1"));   // Firebase finishes restoring
  assert.equal(await tokP, "tok-u1");
  assert.equal(S.state(), "in");
  assert.equal(S.uid(), "u1");
  assert.equal(win.SMD_IDTOKEN(), "tok-u1", "the token cache every AI call reads is primed by the same token");
});

test("a lookup that also works signed out: no wait without an account, a short wait for a session coming back", async () => {
  const guest = makeWin({});
  guest.SMD_AUTH = fakeAuth();
  load(guest, ["smd-sso.js"]);
  const quick = await Promise.race([guest.SMD_SSO.savedToken(), wait(100).then(() => "waited")]);
  assert.equal(quick, null, "nobody signed in: answers at once, though Firebase has not answered yet");
  assert.equal(guest.SMD_SSO.email(), "");

  const win = makeWin({ storage: { stewardmd_account: GOOGLE } });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  load(win, ["smd-sso.js"]);
  const tokP = win.SMD_SSO.savedToken();
  await wait(30);
  A.fire({ ...user("u1"), email: "m@example.com" });
  assert.equal(await tokP, "tok-u1");
  assert.equal(win.SMD_SSO.email(), "m@example.com");

  const lost = makeWin({ storage: { stewardmd_account: GOOGLE } });
  lost.SMD_AUTH = fakeAuth();   // Firebase never answers
  load(lost, ["smd-sso.js"]);
  const t0 = Date.now();
  assert.equal(await lost.SMD_SSO.savedToken(), null);
  assert.ok(Date.now() - t0 < 3000, "a lookup is never held up for long");
});

test("id-token's refresh no longer answers null while the session is restoring", async () => {
  const win = makeWin({ storage: { stewardmd_account: GOOGLE } });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  load(win, ["smd-sso.js", "id-token.js"]);
  const p = win.SMD_IDTOKEN_REFRESH(3000);
  await wait(20);
  A.fire(user("u2"));
  assert.equal(await p, "tok-u2");
});

test("the bank client mints its session with the restored token, and drops it on another account", async () => {
  const win = makeWin({ storage: { stewardmd_account: GOOGLE } });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  win.SMD_API_BASE = "https://stewardmd.in";
  const posts = [];
  win.fetch = (url, o) => {
    if (/\/api\/access$/.test(url)) return Promise.resolve({ ok: true, json: () => Promise.resolve({ subscriptionsLive: false, modules: {} }) });
    posts.push({ url, auth: o && o.headers && o.headers.Authorization });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ sessionId: "s-" + posts.length, sessionKey: "k", expiresAt: Math.floor(Date.now() / 1000) + 600 }) });
  };
  load(win, ["smd-sso.js", "id-token.js", "prep-bank-client.js"]);
  const C = win.PREP_BANK_CLIENT;
  const hP = C.signRequestHeaders("app/anatomotion/x.bin.gz");
  await wait(20);
  A.fire(user("ua"));
  const h = await hP;
  assert.equal(h.Authorization, "Bearer tok-ua");
  assert.equal(h["X-SMD-Session"], "s-1");
  assert.equal(posts[0].auth, "Bearer tok-ua");
  A.fire(user("ub"));   // another account on the same phone, same page lifetime
  const h2 = await C.signRequestHeaders("app/anatomotion/x.bin.gz");
  assert.equal(h2["X-SMD-Session"], "s-2", "account B never signs with account A's session");
  assert.equal(h2.Authorization, "Bearer tok-ub");
});

test("signed out for real: modules get a 401 the screens can read, and the one gate comes back", async () => {
  const win = makeWin({ storage: { stewardmd_account: GOOGLE }, hiddenIds: ["accountGate", "smdBootSplash", "introPoster", "splash", "smdOb2Pre"] });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  win.SMD_API_BASE = "https://stewardmd.in";
  win.fetch = () => Promise.reject(new Error("no network expected"));
  load(win, ["smd-sso.js", "id-token.js", "prep-bank-client.js", "account-required.js"]);
  const S = win.SMD_SSO;
  A.fire(null);                       // Firebase: no saved session
  assert.equal(S.state(), "restoring", "one 'no user' answer is confirmed before it counts");
  await wait(1700);
  assert.equal(S.state(), "out");
  assert.equal(S.signedIn(), false);
  assert.equal(S.sessionLost(), true);
  await assert.rejects(win.PREP_BANK_CLIENT.getSession(), (e) => e.code === "login-required" && e.status === 401);
  win.SMD_ACCOUNT_REQUIRED.check();
  assert.equal(win._els.accountGate.classList.contains("hidden"), false, "the app's one sign-in sheet is up");
  assert.equal(win._els.accountTitle.textContent, "Please sign in again");
  // Signing in once brings every module back.
  const back = S.signIn("module");
  A.fire(user("u9"));
  assert.equal((await back).uid, "u9");
  assert.equal(S.signedIn(), true);
});

test("a session left by the removed tester login does not open the app", async () => {
  const win = makeWin({ storage: { stewardmd_account: JSON.stringify({ type: "tester", name: "Tester" }) } });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  load(win, ["smd-sso.js"]);
  A.fire(null);
  await wait(1700);
  assert.equal(win.SMD_SSO.signedIn(), false);
  assert.equal(win.SMD_SSO.sessionLost(), false);
});

test("one door: modules open for every signed-in doctor while subscriptions are off", async () => {
  const win = makeWin({ storage: { stewardmd_account: GOOGLE }, hiddenIds: ["accountGate"] });
  const A = fakeAuth();
  win.SMD_AUTH = A;
  load(win, ["smd-sso.js"]);
  const S = win.SMD_SSO;
  let ran = 0;
  assert.equal(S.open("anatomotion", () => ran++), true, "opens while the session is restoring");
  A.fire(user("u1"));
  assert.equal(S.open("clinix", () => ran++), true);
  assert.equal(ran, 2);
  assert.equal(S.access("prep").ok, true);
  // Subscriptions live: the module opens only when the account holds it.
  S._test.setAccess({ live: true, modules: { prep: true, anatomotion: false } });
  assert.equal(S.access("prep").ok, true);
  assert.equal(S.access("anatomotion").ok, false);
  assert.equal(S.access("anatomotion").reason, "subscription");
  let shown = "";
  win.SMD_PRO_NOTICE = { show: (f) => { shown = f; } };
  assert.equal(S.open("anatomotion", () => ran++), false);
  assert.equal(shown, "AnatoMotion");
  assert.equal(ran, 2);
  // Signed out for real: the door still opens (sign-in has one place, the app sheet), and the sheet comes up.
  S._test.setAccess(null);
  A.fire(null);
  assert.equal(S.access("clinix").reason, "signin");
  assert.equal(S.open("clinix", () => ran++), true);
  assert.equal(ran, 3);
  assert.equal(win._els.accountGate.classList.contains("hidden"), false, "the one sheet is up over the module");
  // Kill switch: old behaviour.
  win.localStorage.setItem("smd_sso", "0");
  assert.equal(S.open("anatomotion", () => ran++), true);
});

test("the app loads the one sign-in before app.js and before everything that asks 'signed in?'", () => {
  const html = read("index.html");
  const at = (s) => html.indexOf(s);
  assert.match(html, /<script src="\/smd-sso\.js\?v=[^"]+" defer><\/script>/);
  for (const f of ["/app.js?v=", "/account.js?v=", "/account-required.js?v=", "/id-token.js?v=", "/home.js?v=", "/remote-media.js?v=", "/anatomotion-loader.js?v="]) {
    assert.ok(at("/smd-sso.js?v=") < at(f), "smd-sso.js before " + f);
  }
});

test("Home opens every listed module through the one door, and each listed module is a real tile action", () => {
  const home = read("home.js"), sso = read("smd-sso.js");
  assert.match(home, /function gateModules\(\)/);
  assert.match(home, /S\.open\(k, function \(\) \{ out = fn\.apply\(self, args\); \}\)/);
  const block = sso.slice(sso.indexOf("var MODULES = {"), sso.indexOf("};", sso.indexOf("var MODULES = {")));
  const ids = [...block.matchAll(/^\s+([a-z]+): \{ name:/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 15);
  const act = home.slice(home.indexOf("var ACT = {"), home.indexOf("function gateModules()"));
  for (const id of ids) assert.match(act, new RegExp("\\n    " + id + ": function"), "ACT." + id);
});

test("AnatoMotion asks the one sign-in, renews a refused session once, and reads its 3D data binary-safe", () => {
  const am = read("anatomotion.mjs");
  assert.match(am, /SSO\.signIn\('module'\)\.then\(\(\) => \{ if \(S\.view === 'viewer' && S\.sel === id\) openViewer\(id\); \}\)/);
  assert.match(am, /renewed = true; i--;/);
  assert.match(am, /G\.CapacitorWebFetch/);
  assert.match(am, /prep-bank-client\.js\?v=img3-sso1/);
});

/* Forever: a NEW screen must not read the Firebase session on its own. It asks SMD_SSO (token(), signedIn(), open()).
 * The files listed here predate the one sign-in; the list may only shrink. */
const DIRECT_BASELINE = new Set(`abdm.js account-required.js account.js anchor-email.js bug-report.js bulletins-desk.js caseshare.js
clinix-screens.js cme-screens.js connect-agent-onboarding.js connect-source.js content-crypt.js digest.js
discharge.js email-auth.js endoreport-flags.js engagement.js experimental.js followcare.js fundx-providers.js
ghis-ward.js home.js hospital-auth.js iap.js icu-collab.js icu-crypto.js icu.js id-token.js image-zoom.js
kardia-sync-relay.js kardiox-providers.js kardiox-screens.js kb-loader.js kits-share.js ku.js lazy-boot.js
maik-backup.js maik-engine.js mail.js native-ota.js native-push.js native-watch.js nmc-register.js
offline-db.js onboard-v2.js opd-emr.js personal-clinic.js pglog-ai.js pglog-backup.js pglog-photos.js
pglog-screens.js pglog-store.js phone-verify.js prep-acct.js prep-action-row.js prep-arena.js prep-ask.js
prep-bank-client.js prep-cohort.js prep-create.js prep-decks.js prep-focus.js prep-import.js prep-nudges.js
prep-play.js prep-pro.js prep-qgen.js prep-social.js prep-sync.js prep.js prescription.js privacy.js
pro-badge.js pro-notice.js pro-paywall.js profile-setup.js queue.js reasoning.js recent.js referral.js
referrals.js research-screen-grade.js research-screen-thesis.js research.js review-desk.js review-prepfix.js
role-features.js share-card.js shared-clinic-ui.js sidebar-redesign.js sknx-cloudvision.js sknx-llm.js
smd-sso.js steward-id-onboard.js steward-id.js streak.js study-select.js study.js thorex-llm.js verify.js
ward.js wardsynq-record-boot.js watch-lab.js welcome-email.js`.split(/\s+/));
test("no new screen reads the Firebase session directly (it uses the one sign-in)", () => {
  const root = new URL("../", import.meta.url);
  const offenders = [];
  for (const f of readdirSync(root)) {
    if (!/\.(?:js|mjs)$/.test(f) || /-content|pack/.test(f)) continue;
    const s = readFileSync(new URL(f, root), "utf8");
    if (/\.currentUser\b|getIdToken\s*\(|SMD_IDTOKEN\s*\(/.test(s) && !DIRECT_BASELINE.has(f)) offenders.push(f);
  }
  assert.deepEqual(offenders, [], "use window.SMD_SSO.token() / signedIn() instead: " + offenders.join(", "));
});

test("the tester / reviewer login is gone from the app", () => {
  const html = read("index.html"), app = read("app.js");
  assert.doesNotMatch(html, /tester(Block|Toggle|Form|Id|Pw|Submit)\b|account-tester|tester-input/);
  assert.doesNotMatch(app, /testerToggle|testerPw|type:"tester"|"tester"===/);
});
