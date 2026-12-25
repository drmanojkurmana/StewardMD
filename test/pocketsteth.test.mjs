import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Stub localStorage before importing clinix-flags.js and pocketsteth.js.
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};

const { default: FLAGS } = await import("../clinix-flags.js");
const { default: PS } = await import("../pocketsteth.js");
const { default: MOCK } = await import("../pocketsteth-mock.js");

const P = PS._pure;

test("flag smd_pocketsteth defaults ON, can be turned off, and declares query alias", () => {
  delete mem.smd_pocketsteth;
  assert.equal(FLAGS.DEFS.smd_pocketsteth.type, "bool");
  assert.equal(FLAGS.DEFS.smd_pocketsteth.def, true);
  assert.equal(FLAGS.DEFS.smd_pocketsteth.query, "pocketsteth");
  assert.equal(FLAGS.bool("smd_pocketsteth"), true);
  FLAGS.set("smd_pocketsteth", true);
  assert.equal(FLAGS.bool("smd_pocketsteth"), true);
  FLAGS.set("smd_pocketsteth", false);
  assert.equal(FLAGS.bool("smd_pocketsteth"), false);
});

test("pocketsteth.js, pocketsteth-mock.js parse cleanly in ES5-safe vm.Script", () => {
  for (const file of ["pocketsteth.js", "pocketsteth-mock.js"]) {
    const src = readFileSync(join(ROOT, file), "utf8");
    assert.doesNotThrow(() => new vm.Script(src, { filename: file }), `${file} should parse`);
    // Guard against ES6 syntax that breaks older Android WebViews.
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.equal(/\b(let|const|class)\s+/.test(noComments), false, `${file} must avoid let/const/class`);
    assert.equal(/=>/.test(noComments), false, `${file} must avoid arrow functions`);
    assert.equal(/`/.test(noComments), false, `${file} must avoid template literals`);
  }
});

test("no forbidden clinical/UI words or em dashes in pocketsteth.js strings", () => {
  const src = readFileSync(join(ROOT, "pocketsteth.js"), "utf8");
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.equal(noComments.indexOf("\u2014"), -1, "no em dash allowed");
  const literals = noComments.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g) || [];
  // The only two lines allowed to name a murmur. They warn what cleaning can hide and never claim a finding.
  const cleanWarn = "Quiet parts are turned down. This can hide a continuous murmur, so listen to the original too.";
  const cleanChip = "May hide a continuous murmur";
  assert.ok(src.includes(cleanWarn) && src.includes(cleanChip), "cleaning must carry its warning");
  // Owner 2026-12-26 ordered the murmur model connected to PocketSteth. The finding
  // strings live in pocketsteth-murmur.js; pocketsteth.js may only name the module
  // file and its two actions. Every other forbidden word still applies.
  const joined = literals.join("\n").replace(cleanWarn, "").replace(cleanChip, "")
    .replaceAll("/pocketsteth-murmur.js?v=psm1", "")
    .replaceAll("ps-murmur-one", "").replaceAll("ps-murmur-all", "")
    .replaceAll("load pocketsteth-murmur.js", "").replaceAll("ps-card ps-murmur", "ps-card");
  const forbidden = [
    /\bpatient\b/i,
    /\bheart rate\b/i,
    /\bbpm\b/i,
    /\bs1\b/i,
    /\bs2\b/i,
    /\bnormal\b/i,
    /\babnormal\b/i,
    /\bmurmur\b/i
  ];
  for (const rx of forbidden) {
    assert.equal(rx.test(joined), false, `forbidden word matched ${rx} in string literals`);
  }
  assert.ok(joined.includes("For learning only. A quiet or clear recording does not rule out heart disease."));
  assert.ok(joined.includes("Sound arrives late over Bluetooth. Do not time it against a pulse."));
  assert.ok(joined.includes("This needs the newest version of the app."));
});

test("exact quality text and view labels match spec", () => {
  assert.equal(P.qualityText("checking"), "Checking");
  assert.equal(P.qualityText("good"), "Good contact");
  assert.equal(P.qualityText("weak"), "Weak: check the mic edge is on the skin");
  assert.equal(P.qualityText("noisy"), "Noisy: hold still, light even pressure");
  assert.equal(P.qualityText("clipping"), "Too loud: ease off");
  assert.equal(P.filterLabel("raw"), "Original sound");
  assert.equal(P.filterLabel("bell"), "Filtered: Bell");
  assert.equal(P.filterLabel("diaphragm"), "Filtered: Diaphragm");
  assert.equal(P.filterLabel("wide"), "Filtered: Wide");
});

test("gain clamps to 0..60 in 6 dB steps and zoom steps independently", () => {
  assert.equal(P.clampGain(-12), 0);
  assert.equal(P.clampGain(0), 0);
  assert.equal(P.clampGain(5), 6);
  assert.equal(P.clampGain(18), 18);
  assert.equal(P.clampGain(72), 60);
  assert.equal(P.stepZoom(1, 1), 2);
  assert.equal(P.stepZoom(2, 1), 4);
  assert.equal(P.stepZoom(8, 1), 16);
  assert.equal(P.stepZoom(1024, 1), 1024);
  assert.equal(P.stepZoom(1, -1), 1);
});

test("peak counter counts discrete taps and ignores cooldown bounces", () => {
  const pc = P.createPeakCounter(0.32, 220);
  assert.equal(pc.update(0.10, 0), false);
  assert.equal(pc.update(0.65, 100), true);
  assert.equal(pc.update(0.62, 160), false, "still in cooldown and not re-armed");
  assert.equal(pc.update(0.10, 200), false, "drop below threshold re-arms");
  assert.equal(pc.update(0.55, 250), false, "within cooldown window");
  assert.equal(pc.update(0.58, 350), true, "after cooldown and re-armed");
  const st = pc.get();
  assert.equal(st.count, 2);
  assert.equal(st.maxPeak, 0.65);
  pc.reset();
  assert.equal(pc.get().count, 0);
});

test("latency delay buffer holds trace batches until outputLatencyMs elapses", () => {
  const db = P.createDelayBuffer(150);
  db.push({ t: 0.05, rawPeak: 0.2 }, 1000);
  db.push({ t: 0.10, rawPeak: 0.3 }, 1050);
  assert.equal(db.pending(), 2);
  assert.equal(db.drain(1100).length, 0);
  assert.equal(db.drain(1149).length, 0);
  const r1 = db.drain(1150);
  assert.equal(r1.length, 1);
  assert.equal(r1[0].t, 0.05);
  assert.equal(db.pending(), 1);
  const r2 = db.drain(1210);
  assert.equal(r2.length, 1);
  assert.equal(r2[0].t, 0.10);
  assert.equal(db.pending(), 0);
});

test("groupRecordings groups by anonymous sitting code and orders by site", () => {
  const recs = [
    { id: "a", sessionId: "s1", site: "mitral", createdAt: "2026-12-25T10:00:00Z" },
    { id: "b", sessionId: "s1", site: "aortic", createdAt: "2026-12-25T10:01:00Z" },
    { id: "c", sessionId: "s2", site: "pulmonary", createdAt: "2026-12-24T08:00:00Z" },
    { id: "d", sessionId: "s1", site: "tricuspid", createdAt: "2026-12-25T10:02:00Z" }
  ];
  const g = P.groupRecordings(recs);
  assert.equal(g.length, 2);
  assert.equal(g[0].sessionId, "s1");
  assert.match(g[0].code, /^S-[0-9A-F]{4}$/);
  assert.deepEqual(g[0].items.map((x) => x.site), ["aortic", "tricuspid", "mitral"]);
  assert.equal(g[1].sessionId, "s2");
});

test("preferred mic is remembered per phone model", () => {
  P.savePreferredMic("iPhone 15 Pro", "mic-front");
  P.savePreferredMic("Pixel 8", "mic-bottom");
  assert.equal(P.loadPreferredMic("iPhone 15 Pro"), "mic-front");
  assert.equal(P.loadPreferredMic("Pixel 8"), "mic-bottom");
});

test("mock plugin enforces contract and error codes", async () => {
  const m = MOCK.createMock({ autoEmit: false });
  const info = await m.listInputs();
  assert.equal(info.inputs.length, 3);
  assert.ok(info.sources.some((s) => s.id === "measurement" && s.supported));
  const out = await m.getOutput();
  assert.equal(out.type, "bluetooth");
  assert.equal(out.canMonitor, true);

  // Live without headphones must reject with NO_HEADPHONES.
  m._mock.setOutput({ name: "Phone speaker", type: "speaker", canMonitor: false });
  await assert.rejects(
    () => m.start({ mode: "live", inputId: "mic-bottom", source: "measurement", filter: "bell", gainDb: 0, maxSeconds: 0, meta: {} }),
    (err) => err && err.code === "NO_HEADPHONES"
  );

  // Record works without headphones and returns a Recording on stop.
  const started = await m.start({ mode: "record", inputId: "mic-bottom", source: "measurement", filter: "bell", gainDb: 18, maxSeconds: 20, meta: { sessionId: "s1", site: "mitral", posture: "supine" } });
  assert.equal(started.running, true);
  assert.ok(started.recordingId);
  assert.equal(started.monitoring, false);

  await m.setFilter({ filter: "wide" });
  await m.setGain({ gainDb: 24 });
  const stopped = await m.stop();
  assert.ok(stopped.recording);
  assert.equal(stopped.recording.filter, "wide");
  assert.equal(stopped.recording.gainDb, 24);

  const trace = await m.getTrace({ id: stopped.recording.id, filter: "raw", points: 120 });
  assert.equal(trace.min.length, 120);
  assert.equal(trace.max.length, 120);

  await m.share({ id: stopped.recording.id, filter: "bell" });
  await m.deleteRecording({ id: stopped.recording.id });
  const listed = await m.listRecordings();
  assert.equal(listed.recordings.some((x) => x.id === stopped.recording.id), false);

  // Permission refusal
  m._mock.setConfig({ permission: false });
  assert.equal((await m.requestPermission()).granted, false);
  await assert.rejects(
    () => m.start({ mode: "record", inputId: "mic-bottom", source: "measurement", filter: "bell", gainDb: 0, maxSeconds: 20, meta: {} }),
    (err) => err && err.code === "NO_PERMISSION"
  );
  m._mock.destroy();
});

test("bench report marks delay as reported by the phone, not measured", () => {
  const txt = P.formatBenchReport({
    model: "iPhone 15",
    os: "iOS 19",
    output: { name: "Wired", type: "wired" },
    micPhonePeaks: 10,
    micPhoneMax: 0.85,
    micEarPeaks: 1,
    micEarMax: 0.12,
    inputLatencyMs: 11,
    outputLatencyMs: 14,
    pipelineMs: 30,
    longSeconds: 1800,
    longUnderruns: 0,
    longOverruns: 0,
    longDriftMs: 2.1,
    longLimiterHits: 0,
    knockLimiterHits: 3,
    knockMaxPeak: 0.99
  });
  assert.ok(txt.includes("reported by the phone, not measured"));
  assert.ok(txt.includes("total 55 ms"));
  assert.ok(txt.includes("our buffer 30 ms"));
  assert.ok(txt.includes("Phone peaks: 10".replace("Phone", "phone")));
  const missing = P.formatBenchReport({ inputLatencyMs: 11, outputLatencyMs: 14 });
  assert.ok(missing.includes("total Not reported"));
});

/* --- Phase 0 UI fix regression tests (items 1-13) --- */

function makeFakeDom() {
  const els = new Map();
  function makeEl(id, html) {
    const el = {
      id: id || "",
      innerHTML: html || "",
      textContent: "",
      className: "",
      hidden: false,
      style: {},
      checked: false,
      clientWidth: 360,
      clientHeight: 160,
      scrollTop: 0,
      attrs: {},
      getAttribute(k) { return this.attrs[k] ?? null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() { return { left: 0, width: 360, height: 160 }; },
      getContext() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      appendChild() {}
    };
    if (id) els.set(id, el);
    return el;
  }
  const host = makeEl("clinixScroll", "");
  const doc = {
    hidden: false,
    head: { appendChild() {} },
    body: { appendChild() {} },
    getElementById(id) {
      if (id === "clinixScroll") return host;
      return els.get(id) || null;
    },
    querySelector(sel) {
      if (sel && sel.startsWith("link[")) return {};
      return null;
    },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl("", ""); },
    addEventListener() {}
  };
  return { doc, host, els, makeEl };
}

function withDom(fn) {
  const prevDoc = globalThis.document;
  const prevCap = globalThis.Capacitor;
  const prevAdd = globalThis.addEventListener;
  const prevCli = globalThis.CLINIX;
  const env = makeFakeDom();
  globalThis.document = env.doc;
  globalThis.addEventListener = () => {};
  const ctx = {
    esc: (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    ic: (n) => `<i data-ic="${n}"></i>`,
    header: (t, s) => `<header>${t} ${s || ""}</header>`,
    toast: () => {},
    haptic: () => {},
    top: () => "ps",
    go: () => {},
    back: () => {}
  };
  const cleanup = () => {
    PS._reset();
    globalThis.document = prevDoc;
    globalThis.Capacitor = prevCap;
    globalThis.addEventListener = prevAdd;
    globalThis.CLINIX = prevCli;
  };
  return Promise.resolve()
    .then(() => fn({ env, ctx, setPlugin: (p) => { globalThis.Capacitor = { Plugins: { PocketSteth: p } }; } }))
    .finally(cleanup);
}

const makeAttrEl = (attrs = {}) => ({
  checked: !!attrs.checked,
  getAttribute: (k) => (k in attrs ? String(attrs[k]) : null)
});

test("item 1: stale start resolving after 500ms calls p.stop() and ignores second tap while pending", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const calls = [];
    let resolveStart;
    const plugin = {
      listInputs: async () => ({ inputs: [{ id: "m1", name: "Bottom", edge: "bottom", kind: "builtin" }], sources: [{ id: "measurement", supported: true }], model: "iPhone", os: "iOS 19" }),
      getOutput: async () => ({ name: "Wired", type: "wired", canMonitor: true }),
      listRecordings: async () => ({ recordings: [] }),
      requestPermission: async () => ({ granted: true }),
      start: (a) => {
        calls.push({ name: "start", arg: a });
        return new Promise((res) => { resolveStart = res; });
      },
      stop: async () => { calls.push({ name: "stop" }); return { recording: null }; },
      stopPlayback: async () => { calls.push({ name: "stopPlayback" }); return { playing: false }; },
      addListener: () => Promise.resolve({ remove() {} })
    };
    setPlugin(plugin);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));

    // Tick consent and tap start.
    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(PS._state().starting, true, "state must mark starting while pending");
    assert.ok(env.host.innerHTML.includes("Starting"), "button must show Starting");

    // Second tap while pending must be ignored.
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(calls.filter((c) => c.name === "start").length, 1, "second tap ignored");

    // User hits back before start resolves (simulating 500ms slow start).
    PS.back();
    await new Promise((r) => setTimeout(r, 500));
    resolveStart({ running: true, recordingId: "r-late", sampleRate: 48000, inputLatencyMs: 10, outputLatencyMs: 10, pipelineMs: 20, activeInput: "m1", activeInputBuiltin: true, monitoring: false });
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(PS._state().running, false, "cancelled start must not leave state running");
    assert.ok(calls.some((c) => c.name === "stop"), "cancelled late start must call p.stop()");
  });
});

test("item 2: New person resets sitting code, consent, site to mitral, and stale >30m auto-resets", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));

    const firstSid = PS._state().sessionId;
    const firstCode = P.anonSessionCode(firstSid);
    assert.ok(env.host.innerHTML.includes(firstCode), "Set up shows current sitting code");

    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-site", makeAttrEl({ "data-id": "aortic" }), ctx);
    PS.act("ps-new-person", makeAttrEl(), ctx);
    assert.notEqual(PS._state().sessionId, firstSid, "new person gives a new sitting code");
    assert.equal(PS._state().consentOk, false, "new person unticks consent");
    assert.equal(PS._state().site, "mitral", "new person resets site to mitral");

    // Auto-reset when last recording in current sitting is >30 min old.
    assert.equal(typeof P.isSessionStale, "function", "isSessionStale helper exists");
    const now = Date.parse("2026-12-25T12:00:00.000Z");
    assert.equal(P.isSessionStale("2026-12-25T11:29:00.000Z", now), true);
    assert.equal(P.isSessionStale("2026-12-25T11:45:00.000Z", now), false);
    m._mock.destroy();
  });
});

test("item 3: posture choice preselected per site, saved as chosen, shown on Review", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));

    assert.ok(env.host.innerHTML.includes("Sitting"));
    assert.ok(env.host.innerHTML.includes("Lying flat"));
    assert.ok(env.host.innerHTML.includes("On left side"));

    PS.act("ps-site", makeAttrEl({ "data-id": "aortic" }), ctx);
    assert.equal(PS._state().posture, "sitting", "aortic preselects sitting");
    PS.act("ps-posture", makeAttrEl({ "data-id": "supine" }), ctx);
    assert.equal(PS._state().posture, "supine", "manual override saved");

    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    const startCall = m._mock.calls.find((c) => c.name === "start");
    assert.equal(startCall.arg.meta.posture, "supine", "chosen posture passed to start");

    PS.act("ps-stop", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(env.host.innerHTML.includes("Lying flat"), "Review displays posture");
    m._mock.destroy();
  });
});

test("item 4: interrupted reason=completed is normal finish to Review with no banner", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));

    m._mock.emitInterrupt("completed");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(PS._state().view, "review", "completed goes to Review");
    assert.equal(PS._state().banner, null, "completed sets no banner");
    m._mock.destroy();
  });
});

test("item 5: Mic/Knock/Delay checks use live mode, warn on non-builtin mic, show Not reported for null", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({
      autoEmit: false,
      inputLatencyMs: null,
      outputLatencyMs: 22,
      pipelineMs: 40,
      activeInput: "AirPods Mic",
      activeInputBuiltin: false
    });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));

    PS.act("ps-nav", makeAttrEl({ "data-id": "checks" }), ctx);
    PS.act("ps-bench-open", makeAttrEl({ "data-id": "mic" }), ctx);
    PS.act("ps-bench-mic-phone", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    let sc = m._mock.calls.filter((c) => c.name === "start").pop();
    assert.equal(sc.arg.mode, "live", "mic check runs in live mode");
    assert.ok(env.host.innerHTML.includes("AirPods Mic"), "shows real activeInput");
    const decoded = env.host.innerHTML.replace(/&#39;/g, "'");
    assert.ok(decoded.includes("This is not the phone's own mic"), "warns non-builtin mic");
    PS.act("ps-bench-stop", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));

    PS.act("ps-bench-open", makeAttrEl({ "data-id": "knock" }), ctx);
    PS.act("ps-bench-knock", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    sc = m._mock.calls.filter((c) => c.name === "start").pop();
    assert.equal(sc.arg.mode, "live", "knock check runs in live mode");
    PS.act("ps-bench-stop", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));

    PS.act("ps-bench-open", makeAttrEl({ "data-id": "delay" }), ctx);
    PS.act("ps-bench-delay", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    sc = m._mock.calls.filter((c) => c.name === "start").pop();
    assert.equal(sc.arg.mode, "live", "delay check runs in live mode");
    assert.ok(env.host.innerHTML.includes("Not reported"), "null latency renders Not reported");
    assert.ok(env.host.innerHTML.includes("40 ms"), "pipelineMs buffer rendered");
    const rep = P.formatBenchReport({ inputLatencyMs: null, outputLatencyMs: 22, pipelineMs: 40 });
    assert.ok(rep.includes("Not reported"));
    assert.equal(P.sumThreeLatency(null, 22, 40), null, "total null when any missing");
    assert.equal(P.sumThreeLatency(10, 22, 40), 72, "total summed when all three known");
    m._mock.destroy();
  });
});

test("item 6: zoom steps reach 1024, fitAmpZoom fits faint traces, compare shares scale by default", () => {
  assert.equal(P.stepZoom(512, 1), 1024);
  assert.equal(P.stepZoom(1024, 1), 1024);
  assert.equal(typeof P.fitAmpZoom, "function");
  assert.equal(P.fitAmpZoom([-0.002, 0.001], [0.002, 0.001]), 256);
  assert.equal(P.fitAmpZoom([-0.0005], [0.0005]), 1024);
  assert.equal(P.fitAmpZoom([0], [0]), 1);
  assert.equal(typeof P.computeCompareScales, "function");
  const traces = {
    a: { min: [-0.01], max: [0.01] },
    b: { min: [-0.1], max: [0.1] }
  };
  const same = P.computeCompareScales(traces, ["a", "b"], false);
  assert.equal(same.a, same.b, "same scale by default");
  const each = P.computeCompareScales(traces, ["a", "b"], true);
  assert.ok(each.a > each.b, "fit each gives faint trace bigger zoom");
});

test("item 7: stats.limiting=true shows warning next to gain control", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    const el = env.makeEl("psLimitWarn", "");
    el.hidden = true;
    m._mock.emitStats({ seconds: 1, underruns: 0, overruns: 0, ringFillMs: 40, delayDriftMs: 0, limiterHits: 1, limiting: true, activeInput: "mic-bottom", activeInputBuiltin: true, activeOutput: "AirPods Pro" });
    assert.equal(PS._state().limiting, true);
    assert.equal(el.hidden, false);
    m._mock.destroy();
  });
});

test("item 8: Review has listening gain starting at 0 dB on headphones with hint until changed", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false, output: { name: "AirPods Pro", type: "bluetooth", canMonitor: true } });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-open-rec", makeAttrEl({ "data-id": "rec-1" }), ctx);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(PS._state().reviewGainDb, 0, "Review starts at 0 dB on headphones");
    assert.ok(env.host.innerHTML.includes("Turn up gain to hear"));
    PS.act("ps-rgain", makeAttrEl({ "data-id": "6" }), ctx);
    assert.equal(PS._state().reviewGainDb, 6);
    assert.equal(PS._state().reviewGainChanged, true);
    m._mock.destroy();
  });
});

test("item 9: hearing aid gets delay warning, bluetooth live gets speaker warning", () => {
  assert.equal(P.isDelayedOutput({ type: "bluetooth" }), true);
  assert.equal(P.isDelayedOutput({ type: "hearing" }), true);
  assert.equal(P.isDelayedOutput({ type: "wired" }), false);
  assert.ok(P.BT_SPEAKER_WARNING && P.BT_SPEAKER_WARNING.includes("Use earphones, not a Bluetooth speaker."));
});

test("item 10: delete failure keeps recording and names it; delete all continues and reports remaining", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    m._mock.setConfig({ failDeleteIds: ["rec-2"] });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));

    PS.act("ps-del-confirm", makeAttrEl({ "data-id": "rec-2" }), ctx);
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(PS._state().recordings.some((x) => x.id === "rec-2"), "failed delete keeps recording");
    assert.ok(PS._state().banner && PS._state().banner.msg.includes("Aortic"), "banner names recording");

    PS.act("ps-delall-confirm", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(PS._state().recordings.length, 1, "delete all continues past failure");
    assert.ok(PS._state().banner && PS._state().banner.msg.includes("1 remain"), "reports remaining count");
    m._mock.destroy();
  });
});

test("item 11: sharing original requires confirmation and defaults to filtered view", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-open-rec", makeAttrEl({ "data-id": "rec-1" }), ctx);
    await new Promise((r) => setTimeout(r, 20));
    PS.act("ps-rfilter", makeAttrEl({ "data-id": "raw" }), ctx);
    PS.act("ps-share", makeAttrEl(), ctx);
    assert.equal(PS._state().shareOpen, true, "opens share confirm panel");
    assert.notEqual(PS._state().shareFilter, "raw", "default share choice is filtered view");
    assert.equal(m._mock.calls.filter((c) => c.name === "share").length, 0, "does not share immediately");
    PS.act("ps-share-pick", makeAttrEl({ "data-id": "raw" }), ctx);
    assert.ok(env.host.innerHTML.includes("The original also holds voices and room sounds."));
    PS.act("ps-share-confirm", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    const sh = m._mock.calls.filter((c) => c.name === "share").pop();
    assert.equal(sh.arg.filter, "raw");
    m._mock.destroy();
  });
});

test("item 12: changing filter, speed, or loop while playing calls play keeping position", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-open-rec", makeAttrEl({ "data-id": "rec-1" }), ctx);
    await new Promise((r) => setTimeout(r, 20));
    PS.act("ps-play", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));
    PS._state().reviewPosSec = 4.5;
    m._mock.clearCalls();

    PS.act("ps-loop", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));
    let pc = m._mock.calls.filter((c) => c.name === "play").pop();
    assert.ok(pc && pc.arg.loop === true && pc.arg.fromSec === 4.5, "loop restarts at same pos");

    PS.act("ps-rate", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 10));
    pc = m._mock.calls.filter((c) => c.name === "play").pop();
    assert.ok(pc && pc.arg.rate === 0.5 && pc.arg.fromSec === 4.5, "rate restarts at same pos");

    PS.act("ps-rfilter", makeAttrEl({ "data-id": "wide" }), ctx);
    await new Promise((r) => setTimeout(r, 10));
    pc = m._mock.calls.filter((c) => c.name === "play").pop();
    assert.ok(pc && pc.arg.filter === "wide" && pc.arg.fromSec === 4.5, "filter restarts at same pos");
    m._mock.destroy();
  });
});

test("item 13: interrupted with error=STORAGE_FULL says phone is full and part kept", async () => {
  await withDom(async ({ env, ctx, setPlugin }) => {
    const m = MOCK.createMock({ autoEmit: false });
    setPlugin(m);
    PS._reset();
    PS.open(ctx);
    await new Promise((r) => setTimeout(r, 10));
    PS.act("ps-consent", makeAttrEl({ checked: true }), ctx);
    PS.act("ps-start", makeAttrEl(), ctx);
    await new Promise((r) => setTimeout(r, 20));

    m._mock.emitInterrupt("other", "STORAGE_FULL");
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(PS._state().banner && /full/i.test(PS._state().banner.msg) && /kept/i.test(PS._state().banner.msg));
    m._mock.destroy();
  });
});
