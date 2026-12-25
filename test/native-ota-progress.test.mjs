/* native-ota-progress.test.mjs - the OTA download card must never sit at a bare 0% with
 * "measuring your connection": probe transport, probe timeout/retry, and the 4 s
 * no-sample state (elapsed + indeterminate bar + size), plus the estimated state once
 * a probe sample exists. Loads the real ES5 IIFE in a vm with a stub fetch.
 * Run: node --test --experimental-test-module-mocks test/native-ota-progress.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "native-ota.js"), "utf8");
const MB = 1048576;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeNode() {
  const n = {
    textContent: "", innerHTML: "", hidden: false, style: {}, attrs: {},
    _classes: {},
    classList: {
      toggle: (c, on) => { n._classes[c] = !!on; },
      add: (c) => { n._classes[c] = true; },
      remove: (c) => { n._classes[c] = false; },
      contains: (c) => !!n._classes[c],
    },
    setAttribute: (k, v) => { n.attrs[k] = String(v); },
    removeAttribute: (k) => { delete n.attrs[k]; },
    getAttribute: (k) => n.attrs[k],
    _ls: {},
    addEventListener: (t, f) => { n._ls[t] = f; },
  };
  return n;
}
function fakeHost() {
  const host = fakeNode();
  const bySel = {};
  host.querySelector = (sel) => {
    if (!bySel[sel]) {
      bySel[sel] = fakeNode();
      if (sel === ".otp-bar") bySel[sel].firstChild = fakeNode();
    }
    return bySel[sel];
  };
  host.firstChild = fakeNode();
  host._bySel = bySel;
  return host;
}

function load(fetchImpl) {
  const store = {};
  const g = {
    console, Date, Promise, AbortController, Math, JSON, String, Number, parseInt, isNaN,
    setTimeout, clearTimeout, setInterval, clearInterval,
    fetch: fetchImpl || (() => Promise.reject(new Error("no fetch stub"))),
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    document: {
      visibilityState: "visible",
      _vl: [],
      addEventListener: (t, f) => { if (t === "visibilitychange") g.document._vl.push(f); },
      removeEventListener: (t, f) => { const i = g.document._vl.indexOf(f); if (i >= 0) g.document._vl.splice(i, 1); },
      getElementById: () => ({}),
      createElement: () => fakeNode(),
      head: fakeNode(),
      documentElement: fakeNode(),
      body: fakeNode(),
    },
    SMD_IS_NATIVE: false,
  };
  g.window = g; g.self = g;
  vm.createContext(g);
  vm.runInContext(SRC, g, { filename: "native-ota.js" });
  return g;
}

test("meter: a probe sample gives speed and an estimated, rising byte count", () => {
  const { SMD_OTA } = load();
  const m = SMD_OTA._meter(100 * MB);
  m.sample(1 * MB, 1000);
  const a = m.read(Date.now() + 1000, "download");
  const b = m.read(Date.now() + 3000, "download");
  assert.ok(a.speed > 900000, "speed from sample: " + a.speed);
  assert.equal(a.est, true);
  assert.ok(b.bytes > a.bytes && b.pct > 0, "estimated bytes rise");
});

test("meter: no sample is not 'waiting', and the failure reason is kept", () => {
  const { SMD_OTA } = load();
  const m = SMD_OTA._meter(100 * MB);
  m.fail("HTTP 403");
  const r = m.read(Date.now() + 30000, "download");
  assert.equal(r.phase, "download");
  assert.equal(r.samples, 0);
  assert.equal(r.err, "HTTP 403");
  assert.ok(r.elapsed >= 29000, "elapsed is exposed for the card: " + r.elapsed);
});

test("card: no sample never shows a bare 0%, and after 4 s shows elapsed, size and a moving bar", () => {
  const { SMD_OTA } = load();
  const host = fakeHost();
  const pu = SMD_OTA.progressUI(host);
  const m = SMD_OTA._meter(Math.round(132.6 * MB));
  pu.update(0, "", m.read(Date.now() + 1000, "download"));
  const pc1 = host.querySelector(".otp-pc").textContent;
  assert.notEqual(pc1, "0%", "early no-sample state must not be a bare 0%");
  assert.equal(host.querySelector(".otp-bar")._classes.ind, true, "bar is indeterminate before any sample");
  m.fail("Load failed");
  pu.update(0, "", m.read(Date.now() + 9000, "download"));
  assert.notEqual(host.querySelector(".otp-pc").textContent, "0%");
  assert.match(host.querySelector(".otp-mb").textContent, /132\.6 MB/, "size is shown");
  assert.match(host.querySelector(".otp-sp").textContent, /\d+ s/, "elapsed seconds are shown after 4 s: " + host.querySelector(".otp-sp").textContent);
  assert.match(host.querySelector(".otp-sp").textContent, /Load failed/, "probe failure reason is shown");
  assert.equal(host.querySelector(".otp-bar")._classes.ind, true, "bar stays indeterminate without a sample");
  assert.equal(host.querySelector(".otp-bar").attrs["aria-valuenow"], undefined, "indeterminate bar has no aria-valuenow");
  assert.match(host.querySelector(".otp-bar").attrs["aria-valuetext"] || "", /speed not available/, "indeterminate bar names its state for screen readers");
});

test("card: once a sample exists it shows speed and a percent labelled as an estimate", () => {
  const { SMD_OTA } = load();
  const host = fakeHost();
  const pu = SMD_OTA.progressUI(host);
  const m = SMD_OTA._meter(100 * MB);
  m.sample(4 * MB, 1000);
  pu.update(0, "", m.read(Date.now() + 2000, "download"));
  assert.match(host.querySelector(".otp-sp").textContent, /MB\/s/, "speed shown: " + host.querySelector(".otp-sp").textContent);
  assert.match(host.querySelector(".otp-mb").textContent, /^about /, "MB labelled as estimate");
  assert.match(host.querySelector(".otp-pc").textContent, /^\d+%$/, "estimated percent shown once sampled: " + host.querySelector(".otp-pc").textContent);
  assert.notEqual(host.querySelector(".otp-bar")._classes.ind, true, "bar is determinate once sampled");
  assert.ok(host.querySelector(".otp-bar").attrs["aria-valuenow"] !== undefined, "determinate bar exposes aria-valuenow");
  assert.match(host.querySelector(".otp-bar").attrs["aria-valuetext"] || "", /estimated/, "estimated percent is named as an estimate for screen readers");
});

test("probe: on native it fetches the relative /api/ota/probe path and samples from text", async () => {
  const calls = [];
  const g = load((url, opts) => {
    calls.push({ url: String(url), opts });
    return new Promise((res) => setTimeout(() => res({ ok: true, status: 200, text: () => Promise.resolve("a".repeat(393216)) }), 5));
  });
  g.SMD_IS_NATIVE = true;
  const m = g.SMD_OTA._meter(100 * MB);
  assert.equal(typeof g.SMD_OTA._startProbe, "function", "startProbe is exposed for tests");
  const stop = g.SMD_OTA._startProbe("https://stewardmd.in/api/ota/file/" + "a".repeat(64), 100 * MB, m, 2000);
  for (let i = 0; i < 100 && m.read(Date.now(), "download").samples === 0; i++) { try { vm.runInContext("0", g); } catch (e) {} await sleep(10); }
  stop();
  assert.ok(calls.length >= 1, "probe ran");
  assert.match(calls[0].url, /^\/api\/ota\/probe\?n=393216/, "native probe uses the relative /api path native-bridge routes explicitly: " + calls[0].url);
  const pr = m.read(Date.now(), "download");
  assert.equal(pr.samples, 1, "one text sample recorded (err=" + JSON.stringify(pr.err) + ", calls=" + calls.length + ")");
});

test("probe: a hung fetch times out, records the failure and retries with a fresh signal", async () => {
  const signals = [];
  const g = load((url, opts) => { const s = opts && opts.signal; signals.push({ s, abortedAtCall: !!(s && s.aborted) }); return new Promise(() => {}); });
  g.SMD_IS_NATIVE = true;
  const m = g.SMD_OTA._meter(100 * MB);
  const stop = g.SMD_OTA._startProbe("https://stewardmd.in/api/ota/file/" + "b".repeat(64), 100 * MB, m, 60);
  await sleep(1750);
  stop();
  const r = m.read(Date.now(), "download");
  assert.equal(r.samples, 0);
  assert.match(r.err, /timed out/, "hung probe reports a timeout, not silence: " + JSON.stringify(r.err));
  assert.ok(signals.length >= 2, "probe retried after timeout (" + signals.length + " attempts)");
  assert.notEqual(signals[0].s, signals[1].s, "each attempt gets a fresh AbortSignal");
  assert.equal(signals[1].abortedAtCall, false, "the retry signal is not the aborted one");
});

test("probe: a rejected fetch records its message instead of being swallowed", async () => {
  const g = load(() => Promise.reject(new Error("Load failed")));
  const m = g.SMD_OTA._meter(100 * MB);
  const stop = g.SMD_OTA._startProbe("https://stewardmd.in/api/ota/file/" + "c".repeat(64), 100 * MB, m, 2000);
  for (let i = 0; i < 100 && !m.read(Date.now(), "download").err; i++) { try { vm.runInContext("0", g); } catch (e) {} await sleep(10); }
  stop();
  assert.equal(m.read(Date.now(), "download").err, "Load failed");
});

/* Owner's iPhone, 2026-12-17: "97%, about 3 s left" for 30+ minutes on a 294.6 MB update. The estimate comes from the
 * probe, so once it reaches its ceiling it must stop counting down. */
test("meter: once the estimate reaches its ceiling there is no countdown", () => {
  const { SMD_OTA } = load();
  const m = SMD_OTA._meter(10 * MB);
  m.sample(4 * MB, 1000);
  const t = Date.now();
  m.read(t, "download");
  const r = m.read(t + 5000, "download");   // 5 s at 4 MB/s is past 10 MB: the estimate sits at 97%
  assert.equal(r.capped, true, "estimate is flagged as capped");
  assert.equal(r.eta, null, "no ETA once capped: " + r.eta);
  const r2 = m.read(t + 15000, "download");
  assert.ok(r2.cappedFor >= 9000, "how long it has sat at the ceiling is known: " + r2.cappedFor);
});

test("card: a capped estimate says 'Still downloading' with time so far, no percent and no 's left'", () => {
  const { SMD_OTA } = load();
  const host = fakeHost();
  const pu = SMD_OTA.progressUI(host);
  const m = SMD_OTA._meter(Math.round(294.6 * MB));
  m.sample(300 * MB, 1000);   // fast enough to reach the ceiling inside the 20 s "waiting" window
  const t = Date.now();
  m.read(t, "download");
  const info = m.read(t + 2000, "download");
  info.elapsed = 31 * 60000;
  info.attempt = 1;
  pu.update(97, "", info);
  assert.equal(host.querySelector(".otp-ph").textContent, "Still downloading");
  assert.equal(host.querySelector(".otp-pc").textContent, "", "no near-full percent");
  assert.doesNotMatch(host.querySelector(".otp-sp").textContent, /left/, "no countdown: " + host.querySelector(".otp-sp").textContent);
  assert.match(host.querySelector(".otp-sp").textContent, /min so far/, "time so far is shown: " + host.querySelector(".otp-sp").textContent);
  assert.match(host.querySelector(".otp-mb").textContent, /294\.6 MB/);
  assert.equal(host.querySelector(".otp-bar")._classes.ind, true, "bar shows it is working without claiming a percent");
  info.attempt = 2; pu.update(97, "", info);
  assert.match(host.querySelector(".otp-sp").textContent, /second try/, "a second try is named");
});

test("card: fail(message, retry) keeps the card as a plain error with a Try again button", () => {
  const { SMD_OTA } = load();
  const host = fakeHost();
  const pu = SMD_OTA.progressUI(host);
  let retried = 0;
  pu.fail("The connection was too slow or dropped.", () => { retried++; });
  assert.equal(host.hidden, false, "card stays visible");
  assert.match(host.innerHTML, /Try again/);
  assert.match(host.innerHTML, /role="alert"/);
  assert.equal(host.querySelector(".otp-msg").textContent, "The connection was too slow or dropped.");
  host.querySelector(".otp-retry")._ls.click();
  assert.equal(retried, 1, "Try again runs the retry");
  const host2 = fakeHost(); const pu2 = SMD_OTA.progressUI(host2); pu2.fail();
  assert.equal(host2.hidden, true, "fail() with no message still hides the card (banner)");
});

function fakeUpdater() {
  const u = { downloads: [], sets: [], nexts: [], listeners: [], resolvers: [] };
  u.plugin = {
    download: (args) => { u.downloads.push(args); return new Promise((res, rej) => u.resolvers.push({ res, rej })); },
    set: (a) => { u.sets.push(a); return Promise.resolve(); },
    next: (a) => { u.nexts.push(a); return Promise.resolve(); },
    addListener: (ev, fn) => { u.listeners.push(fn); return Promise.resolve({ remove: () => {} }); },
  };
  return u;
}
const PENDING = () => ({ version: 1009, zipUrl: "https://stewardmd.pages.dev/api/ota/file/" + "d".repeat(64), zipHash: "d".repeat(64), zipSize: 294 * MB });

test("install: a second request for the version already downloading joins it instead of starting another", async () => {
  const g = load(() => new Promise(() => {}));
  const u = fakeUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  const silent = g.SMD_OTA.install(PENDING(), null, false);           // Automatic updates, on open
  await sleep(5);
  const seen = [];
  const tapped = g.SMD_OTA.install(PENDING(), (pct, label, info) => { if (info) seen.push(info); });   // Settings tap
  await sleep(20);
  assert.equal(u.downloads.length, 1, "one native download, not two (got " + u.downloads.length + ")");
  u.resolvers[0].res({ id: "abc" });
  const [a, b] = await Promise.all([silent, tapped]);
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  assert.deepEqual(u.nexts.map((x) => x.id), ["abc"], "the silent path queues it");
  assert.deepEqual(u.sets.map((x) => x.id), ["abc"], "the tap applies it now");
  assert.ok(seen.length > 0, "the joining caller still gets a progress card");
  const third = g.SMD_OTA.install(PENDING(), null, false);
  await sleep(5);
  assert.equal(u.downloads.length, 2, "after it settles, a new request starts a new download");
  u.resolvers[1].res({ id: "def" }); await third;
});

test("install: a retry after a timeout is shown as a second try that starts over", async () => {
  const g = load(() => new Promise(() => {}));
  const u = fakeUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  const seen = [];
  const run = g.SMD_OTA.install(PENDING(), (pct, label, info) => { if (info) seen.push(info); });
  await sleep(20);
  u.resolvers[0].rej(new Error("Timed out downloading bundle"));
  await sleep(20);
  assert.equal(u.downloads.length, 2, "one automatic retry");
  assert.equal(seen[seen.length - 1].attempt, 2, "the card knows it is the second try");
  u.resolvers[1].rej(new Error("Timed out downloading bundle"));
  const res = await run;
  assert.equal(res.ok, false); assert.equal(res.error, "network");
});

/* Owner 2026-12-18: "When automatic updates are on they should be automatically downloaded in background once app is open
 * and ask can we restart to use new version before restart". The automatic download must never apply the bundle by
 * itself (next() is applied by the updater whenever the app goes to the background); it stores it and asks. */
function readyUpdater(bundles) {
  const u = fakeUpdater();
  u.plugin.list = () => Promise.resolve({ bundles: bundles || [{ id: "abc", version: "1009", status: "pending" }] });
  return u;
}
test("auto: the background download stores the update and neither restarts nor queues it", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  const run = g.SMD_OTA.install(PENDING(), null, "ready");
  await sleep(5);
  u.resolvers[0].res({ id: "abc", version: "1009" });
  const res = await run;
  assert.equal(res.ok, true); assert.equal(res.ready, true);
  assert.equal(u.sets.length, 0, "no set(): nothing restarts without a yes");
  assert.equal(u.nexts.length, 0, "no next(): the updater would apply it on leaving the app");
  assert.deepEqual(g.SMD_OTA.ready(), { id: "abc", version: 1009, at: g.SMD_OTA.ready().at }, "the waiting update is remembered");
});

test("auto: a Settings tap for the same version uses the stored download, with no second download", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  g.localStorage.setItem("smd_ota_ready", JSON.stringify({ id: "abc", version: 1009 }));
  const res = await g.SMD_OTA.install(PENDING(), () => {});
  assert.equal(res.ok, true);
  assert.equal(u.downloads.length, 0, "no download");
  assert.deepEqual(u.sets.map((x) => x.id), ["abc"], "restarts into the stored bundle");
  assert.equal(g.SMD_OTA.ready(), null, "cleared once applied");
});

test("auto: a stored update that has gone missing is downloaded again", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater([]);
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  g.localStorage.setItem("smd_ota_ready", JSON.stringify({ id: "gone", version: 1009 }));
  const run = g.SMD_OTA.install(PENDING(), null, "ready");
  await sleep(20);
  assert.equal(u.downloads.length, 1, "downloads it again");
  u.resolvers[0].res({ id: "abc2" }); await run;
  assert.equal(g.SMD_OTA.ready().id, "abc2");
});

test("Later: the waiting update is applied when the app next starts, and a bundle that fails twice is dropped", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  g.localStorage.setItem("smd_ota_version", "1008");
  g.localStorage.setItem("smd_ota_ready", JSON.stringify({ id: "abc", version: 1009 }));
  g.SMD_OTA._applyReadyAtLaunch(); await sleep(10);
  assert.deepEqual(u.sets.map((x) => x.id), ["abc"], "next start switches to it");
  // The updater rolled it back (it never reported ready): still on 1008 at the next start.
  g.SMD_OTA._applyReadyAtLaunch(); await sleep(10);
  assert.equal(u.sets.length, 2, "one more try");
  g.SMD_OTA._applyReadyAtLaunch(); await sleep(10);
  assert.equal(u.sets.length, 2, "no third try: no restart loop");
  assert.equal(g.SMD_OTA.ready(), null, "dropped");
});

test("Later: once the phone runs the new version the waiting record is cleared without another restart", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  g.localStorage.setItem("smd_ota_version", "1009");
  g.localStorage.setItem("smd_ota_ready", JSON.stringify({ id: "abc", version: 1009, tries: 1 }));
  g.SMD_OTA._applyReadyAtLaunch(); await sleep(10);
  assert.equal(u.sets.length, 0);
  assert.equal(g.SMD_OTA.ready(), null);
});

test("Restart now: restartNow() applies the waiting update with set()", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  g.localStorage.setItem("smd_ota_ready", JSON.stringify({ id: "abc", version: 1009 }));
  const res = await g.SMD_OTA.restartNow();
  assert.equal(res.ok, true);
  assert.deepEqual(u.sets.map((x) => x.id), ["abc"]);
  assert.equal(u.nexts.length, 0);
});

/* Owner's Android, 2026-12-19: "Once I switch app or go back to app home page it stops downloading". The download runs on
 * in the updater; the page must find it again at the point it reached, not start a new card at 0%. */
const setVis = (g, v) => { g.document.visibilityState = v; g.document._vl.slice().forEach((f) => f()); };
test("leaving the page: a card opened later joins the running download where it is, not at 0%", async () => {
  const g = load(() => new Promise(() => {}));
  const u = fakeUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  const first = [];
  const run = g.SMD_OTA.install(PENDING(), (pct, label, info) => { if (info) first.push(info); }, () => true);
  await sleep(20);
  assert.equal(g.SMD_OTA.downloading().version, "1009", "the running download can be found");
  u.listeners.forEach((f) => f({ percent: 30 }));   // Android: 30% of the zip has landed
  await sleep(5);
  const later = [];
  const again = g.SMD_OTA.install(PENDING(), (pct, label, info) => { if (info) later.push(info); }, () => true);
  await sleep(20);
  assert.equal(u.downloads.length, 1, "no second download");
  assert.ok(later.length > 0 && later[0].pct >= 40, "the reopened card starts at the same point (got " + (later[0] && later[0].pct) + "%)");
  assert.equal(later[0].est, false, "and it is the real figure, not a fresh estimate");
  u.resolvers[0].res({ id: "abc" });
  await Promise.all([run, again]);
  assert.equal(g.SMD_OTA.downloading(), null, "nothing is downloading once it lands");
});

test("leaving the page: a tapped download that lands after the page closed is kept and asked about, not applied", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  let onScreen = true;
  const run = g.SMD_OTA.install(PENDING(), () => {}, () => onScreen);
  await sleep(20);
  onScreen = false;   // the doctor went back to Home
  u.resolvers[0].res({ id: "abc", version: "1009" });
  const res = await run;
  assert.equal(res.ok, true); assert.equal(res.ready, true);
  assert.equal(u.sets.length, 0, "no restart in the middle of work");
  assert.equal(g.SMD_OTA.ready().id, "abc", "the update waits for the restart question");
  g.localStorage.removeItem("smd_ota_ready"); await sleep(1600);   // lets the question's wait loop end
});

test("leaving the page: the card still on screen restarts into the update as before", async () => {
  const g = load(() => new Promise(() => {}));
  const u = readyUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin } };
  const run = g.SMD_OTA.install(PENDING(), () => {}, () => true);
  await sleep(20);
  u.resolvers[0].res({ id: "abc", version: "1009" });
  const res = await run;
  assert.equal(res.ok, true);
  assert.deepEqual(u.sets.map((x) => x.id), ["abc"]);
});

test("switching apps (iPhone): a download cut off in the background waits and starts again on return, with no error", async () => {
  const g = load(() => new Promise(() => {}));
  const u = fakeUpdater();
  g.Capacitor = { Plugins: { CapacitorUpdater: u.plugin }, getPlatform: () => "ios" };
  const seen = [];
  const run = g.SMD_OTA.install(PENDING(), (pct, label, info) => { if (info) seen.push(info); }, () => true);
  await sleep(20);
  setVis(g, "hidden");                                           // switched to another app
  u.resolvers[0].rej(new Error("The network connection was lost."));
  await sleep(30);
  assert.equal(u.downloads.length, 1, "nothing is retried while the app is away");
  setVis(g, "visible");                                          // back in StewardMD
  await sleep(800);
  assert.equal(u.downloads.length, 2, "the download starts again on return");
  u.resolvers[1].rej(new Error("The network connection was lost."));   // a real failure on screen still gets its one retry
  await sleep(30);
  assert.equal(u.downloads.length, 3, "the normal retry is still there");
  u.resolvers[2].res({ id: "abc" });
  const res = await run;
  assert.equal(res.ok, true, "no error was shown for leaving the app");
});

test("switching apps: the card tells iPhone and Android apart honestly", () => {
  const g = load(() => new Promise(() => {}));
  g.Capacitor = { Plugins: {}, getPlatform: () => "android" };
  const h = fakeHost(); g.SMD_OTA.progressUI(h);
  assert.match(h.innerHTML, /switch to another app\. It keeps downloading/);
  g.Capacitor.getPlatform = () => "ios";
  const h2 = fakeHost(); g.SMD_OTA.progressUI(h2);
  assert.match(h2.innerHTML, /Switching to another app stops it, and it starts again by itself when you come back/);
  assert.doesNotMatch(h.innerHTML + h2.innerHTML, /Keep the app open/);
});
