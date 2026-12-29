/* Critical-result alerts on this phone: on by default once a hospital is chosen, an explicit off always wins,
 * a phone that refuses notifications says so, and leaving a hospital still takes the phone off it. The real
 * wardsynq-flags.js, hospital-auth.js, wardsynq-alert-ui.js and native-push.js in a vm; only the OS plugin,
 * storage and fetch are stand-ins.
 *
 * node --test test/wsq-phone-alerts-device.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const settle = () => new Promise((r) => setTimeout(r, 20));
const TOKEN = "device-token-abcdef123456", TAIL = TOKEN.slice(-12);
const WORK = { smd_opd_workplace: "wardsynq:org-a" };

function phone({ store = {}, permission = "granted", answers = {} } = {}) {
  const ls = new Map(Object.entries(store)), calls = [], toasts = [], listeners = {}, asked = [];
  const os = { permission };
  const plugin = {
    addListener: (ev, fn) => { listeners[ev] = fn; },
    checkPermissions: () => Promise.resolve({ receive: os.permission }),
    requestPermissions: () => { asked.push(1); if (os.permission === "prompt") os.permission = os.answer || "granted"; return Promise.resolve({ receive: os.permission }); },
    // What iOS and Android do: registering hands the app its device token.
    register: () => { setTimeout(() => listeners.registration({ value: TOKEN }), 0); return Promise.resolve(); },
  };
  const sb = {
    console, Promise, Date, JSON, setTimeout, clearTimeout, atob, crypto: webcrypto, navigator: { userAgent: "node" }, location: { href: "", search: "" },
    document: { querySelector: () => null, getElementById: () => null, visibilityState: "visible" },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    SMD_AUTH: { currentUser: { getIdToken: () => Promise.resolve("acct-jwt") }, onAuthStateChanged: () => () => {} },
    toast: (m) => toasts.push(m),
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { PushNotifications: plugin } },
    fetch: (url, o = {}) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, "");
      calls.push({ path, headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : null });
      const status = answers[path] || 200;
      if (status === "network") return Promise.reject(new Error("offline"));
      return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve({ ok: status < 400 }) });
    },
  };
  sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb);
  for (const f of ["wardsynq-flags.js", "hospital-auth.js", "wardsynq-alert-ui.js", "native-push.js"]) vm.runInContext(src(f), sb, { filename: f });
  const of = (route) => calls.filter((c) => c.path === "/api/push/" + route);
  return { sb, ls, calls, toasts, listeners, os, asked, of, P: sb.SMD_WSQ_PUSH };
}

test("default: a clinician who chooses a hospital is registered for its critical alerts without finding a setting", async () => {
  const p = phone({ store: WORK, permission: "prompt" });
  assert.equal(p.sb.SMD_WARDSYNQ_FLAGS.get("smd_wsq_push"), true);
  for (const other of ["smd_wardsynq", "smd_wardsynq_shadow", "smd_wardsynq_cutover"]) assert.equal(p.sb.SMD_WARDSYNQ_FLAGS.get(other), false, other + " still ships off");
  assert.equal(p.asked.length, 0, "no permission prompt at launch");
  assert.equal((await p.P.status("org-a")).state, "pending", "not registered yet is never shown as on");
  await p.P.bind("org-a", true);   // what queue.js pickwsq and a staff sign-in call
  await settle();
  assert.equal(p.asked.length, 1);
  assert.deepEqual(p.of("register-member").map((c) => c.body.orgId), ["org-a"]);
  assert.equal((await p.P.status("org-a")).state, "on");
});

test("a hospital chosen before this change is registered at launch when the phone already allows notifications", async () => {
  const p = phone({ store: WORK });
  await settle();
  assert.deepEqual(p.of("register-member").map((c) => c.body.orgId), ["org-a"]);
  assert.equal(p.asked.length, 0);
});

test("explicit off is respected: nothing is asked, nothing is bound, at launch, on choosing a hospital, or on a new token", async () => {
  const p = phone({ store: { ...WORK, smd_wsq_push: "0" } });
  await p.P.bind("org-a", true);
  p.listeners.registration({ value: TOKEN });
  await settle();
  assert.equal(p.of("register-member").length, 0);
  assert.equal(p.asked.length, 0);
  assert.equal((await p.P.status("org-a")).state, "off");
});

test("turning all StewardMD notifications off takes the phone off its hospitals and is not undone at the next launch", async () => {
  const p = phone({ store: WORK });
  await settle();
  await p.sb.SMD_disableNativePush();
  assert.deepEqual(p.of("unregister-member").map((c) => c.body.orgId), ["org-a"]);
  assert.equal((await p.P.status("org-a")).state, "off");
  const next = phone({ store: Object.fromEntries(p.ls) });
  await settle();
  assert.equal(next.of("register-member").length, 0);
  assert.equal((await next.P.setOn(true, "org-a")).state === "off", false, "the person can turn them on again");
  await settle();
  assert.equal((await next.P.status("org-a")).state, "on");
});

test("the switch: off releases this phone at every hospital, on registers it again", async () => {
  const p = phone({ store: { ...WORK, smd_wsq_push_orgs: JSON.stringify({ "org-b": TAIL }) } });
  await settle();
  assert.equal((await p.P.setOn(false, "org-a")).state, "off");
  assert.deepEqual(p.of("unregister-member").map((c) => c.body.orgId).sort(), ["org-a", "org-b"]);
  assert.equal(p.ls.get("smd_wsq_push"), "0", "the choice is saved on the phone");
  await p.P.setOn(true, "org-a"); await settle();
  assert.equal((await p.P.status("org-a")).state, "on");
});

test("off while the hospital cannot be told: said once, still off, and retried on the next registration", async () => {
  const answers = { "/api/push/unregister-member": "network" };
  const p = phone({ store: WORK, answers });
  await settle();
  assert.equal((await p.P.setOn(false, "org-a")).state, "off");
  assert.match(p.toasts.join("|"), /may still receive this hospital's alerts/);
  delete answers["/api/push/unregister-member"];
  p.listeners.registration({ value: TOKEN }); await settle();
  assert.equal(p.of("unregister-member").length, 2);
  assert.deepEqual(JSON.parse(p.ls.get("smd_wsq_push_orgs")), {});
  assert.equal(p.of("register-member").length, 1, "never bound again");
});

test("the phone's own settings refuse notifications: blocked, said plainly, never on", async () => {
  const p = phone({ store: WORK, permission: "denied" });
  await p.P.bind("org-a", true);
  assert.equal((await p.P.status("org-a")).state, "blocked");
  assert.match(p.toasts.join("|"), /blocked for StewardMD on this phone/);
  // Registered earlier, then switched off in the phone's settings.
  const q = phone({ store: { ...WORK, smd_wsq_push_orgs: JSON.stringify({ "org-a": TAIL }) }, permission: "denied" });
  assert.equal((await q.P.status("org-a")).state, "blocked");
});

test("a hospital that refuses the registration is not shown as on", async () => {
  const p = phone({ store: WORK, answers: { "/api/push/register-member": 403 } });
  await settle();
  assert.equal((await p.P.status("org-a")).state, "pending");
});

test("staff sign-out and account sign-out still take this phone off the hospital, with the default on", async () => {
  const p = phone({ store: WORK });
  await settle();
  await p.P.unbind("org-a");
  assert.equal(p.of("unregister-member").at(-1).body.orgId, "org-a");
  assert.equal(p.of("unregister-member").at(-1).headers.Authorization, "Bearer acct-jwt");
  const q = phone({ store: WORK });
  await settle();
  assert.equal((await q.P.accountSignOut(500)).ok, true);
  assert.equal(q.of("unregister-member").length, 1);
  assert.deepEqual(JSON.parse(q.ls.get("smd_wsq_push_orgs")), {});
});

test("a test alert opens with no patient and one button that confirms it arrived", () => {
  const p = phone();
  const view = p.sb.SMD_WSQ_ALERT.view({ phase: "detail", kind: "test", notice: { kind: "test", hospital: "Asha <Hospital>" } });
  assert.match(view, /Asha &lt;Hospital&gt;/);
  assert.match(view, /data-wsq-act="confirmtest"/);
  assert.ok(!/data-wsq-act="ack"|MRN/.test(view));
});
