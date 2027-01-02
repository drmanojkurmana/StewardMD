/* Tests for Morning rounds and night-duty digest (digest-flags.js, digest.js).
 * Run: node --test --experimental-test-module-mocks --experimental-sqlite test/digest.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FLAGS = require("../digest-flags.js");
const D = require("../digest.js");

function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, String(v)]));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

test("digest-flags: smd_digest defaults ON with query alias and zero side effects", () => {
  assert.deepEqual(Object.keys(FLAGS.DEFS), ["smd_digest"]);
  assert.equal(FLAGS.DEFS.smd_digest.type, "bool");
  assert.equal(FLAGS.DEFS.smd_digest.def, true);
  assert.equal(FLAGS.DEFS.smd_digest.query, "digest");
  assert.equal(FLAGS.on(), true);
  assert.equal(FLAGS.bool("smd_digest"), true);

  const src = readFileSync(join(ROOT, "digest-flags.js"), "utf8");
  assert.ok(!/addEventListener|setTimeout|setInterval|fetch\(|XMLHttpRequest|document\./.test(src));
  assert.ok(!/require\(|^import /m.test(src));
});

test("digest: ES5 syntax check on shipped client files", () => {
  for (const file of ["digest-flags.js", "digest.js", "digest-ui.js"]) {
    const src = readFileSync(join(ROOT, file), "utf8");
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/[\u2013\u2014]/.test(noComments), file + " must have zero em-dash or en-dash in code/UI");
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(noComments), file + " must have zero emojis");
    // Strip single/double quoted string literals left-to-right before checking JS keywords.
    const codeOnly = noComments.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
    assert.ok(!/\b(let|const|class)\b/.test(codeOnly), file + " must stay ES5 (no let/const/class)");
    assert.ok(!/=>/.test(codeOnly), file + " must stay ES5 (no arrow functions)");
    assert.ok(!/`/.test(codeOnly), file + " must stay ES5 (no template literals)");
  }
  const css = readFileSync(join(ROOT, "digest-ui.css"), "utf8");
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(css), "digest-ui.css must have zero emojis");
});

test("digest scheduling: parseTime validates HH:MM inputs strictly", () => {
  assert.deepEqual(D.parseTime("07:30"), { h: 7, m: 30, hhmm: "07:30" });
  assert.deepEqual(D.parseTime("7:05"), { h: 7, m: 5, hhmm: "07:05" });
  assert.deepEqual(D.parseTime("20:00"), { h: 20, m: 0, hhmm: "20:00" });
  assert.deepEqual(D.parseTime("00:00"), { h: 0, m: 0, hhmm: "00:00" });
  assert.deepEqual(D.parseTime("23:59"), { h: 23, m: 59, hhmm: "23:59" });
  for (const bad of ["24:00", "07:60", "-1:30", "abc", "", null, undefined, "07:3"]) {
    assert.equal(D.parseTime(bad), null, "expected null for " + String(bad));
  }
});

test("digest scheduling: DST-free IST (UTC+05:30, offset -330) across morning, evening, exact minute, and UTC midnight crossing", () => {
  const IST = -330;
  // 2026-10-07 07:15 IST = 01:45 UTC
  const t1 = Date.UTC(2026, 9, 7, 1, 45, 0);
  assert.equal(D.nextOccurrence("07:30", t1, IST), Date.UTC(2026, 9, 7, 2, 0, 0), "07:30 IST is 02:00 UTC same day");
  assert.equal(D.nextOccurrence("20:00", t1, IST), Date.UTC(2026, 9, 7, 14, 30, 0), "20:00 IST is 14:30 UTC same day");

  // Exact 07:30:00 IST = 02:00:00 UTC -> strictly after, so next morning is tomorrow
  const tExact = Date.UTC(2026, 9, 7, 2, 0, 0);
  assert.equal(D.nextOccurrence("07:30", tExact, IST), Date.UTC(2026, 9, 8, 2, 0, 0));

  // 2026-10-07 13:30 IST = 08:00 UTC -> evening today, morning tomorrow
  const tMid = Date.UTC(2026, 9, 7, 8, 0, 0);
  const schedMid = D.buildSchedule({ enabled: true, morning: "07:30", evening: "20:00" }, tMid, IST);
  assert.deepEqual(schedMid.map((s) => [s.slot, s.at]), [
    ["evening", Date.UTC(2026, 9, 7, 14, 30, 0)],
    ["morning", Date.UTC(2026, 9, 8, 2, 0, 0)]
  ]);

  // UTC midnight crossing: 2026-10-07 19:00 UTC = 2026-10-08 00:30 IST!
  // Local IST date is already Oct 8, so both 07:30 and 20:00 fall on Oct 8 IST.
  const tCross = Date.UTC(2026, 9, 7, 19, 0, 0);
  assert.equal(D.ymd(tCross, IST), "2026-10-08");
  const schedCross = D.buildSchedule({ enabled: true, morning: "07:30", evening: "20:00" }, tCross, IST);
  assert.deepEqual(schedCross.map((s) => [s.slot, s.at]), [
    ["morning", Date.UTC(2026, 9, 8, 2, 0, 0)],
    ["evening", Date.UTC(2026, 9, 8, 14, 30, 0)]
  ]);

  // DST-free check: IST offset remains UTC+5:30 on US spring-forward (Mar 8) and fall-back (Nov 1).
  assert.equal(D.nextOccurrence("07:30", Date.UTC(2026, 2, 8, 1, 0, 0), IST), Date.UTC(2026, 2, 8, 2, 0, 0));
  assert.equal(D.nextOccurrence("20:00", Date.UTC(2026, 10, 1, 10, 0, 0), IST), Date.UTC(2026, 10, 1, 14, 30, 0));
});

test("digest scheduling: UTC, Tokyo (UTC+09:00), and US Eastern DST transitions", () => {
  // UTC (0)
  assert.equal(D.nextOccurrence("07:30", Date.UTC(2026, 5, 10, 7, 0, 0), 0), Date.UTC(2026, 5, 10, 7, 30, 0));
  // Tokyo (-540)
  assert.equal(D.nextOccurrence("07:30", Date.UTC(2026, 5, 9, 22, 0, 0), -540), Date.UTC(2026, 5, 9, 22, 30, 0));

  // US Eastern DST 2026:
  // Fall-back at 2026-11-01T06:00:00Z (02:00 EDT -> 01:00 EST, offset 240 -> 300).
  const usEastern = (ms) => {
    const startDst = Date.UTC(2026, 2, 8, 7, 0, 0);
    const endDst = Date.UTC(2026, 10, 1, 6, 0, 0);
    return (ms >= startDst && ms < endDst) ? 240 : 300;
  };
  // At 2026-10-31 23:00Z (= 19:00 EDT Oct 31):
  // Evening Oct 31 is 20:00 EDT = 2026-11-01T00:00:00Z (offset 240).
  // Morning Nov 1 is 07:30 EST = 2026-11-01T12:30:00Z (offset 300).
  const beforeFall = Date.UTC(2026, 9, 31, 23, 0, 0);
  const schedFall = D.buildSchedule({ enabled: true, morning: "07:30", evening: "20:00" }, beforeFall, usEastern);
  assert.deepEqual(schedFall.map((s) => [s.slot, s.at]), [
    ["evening", Date.UTC(2026, 10, 1, 0, 0, 0)],
    ["morning", Date.UTC(2026, 10, 1, 12, 30, 0)]
  ]);

  // Spring-forward at 2026-03-08T07:00:00Z (02:00 EST -> 03:00 EDT, offset 300 -> 240).
  // At 2026-03-08 05:00Z (= 00:00 EST Mar 8):
  // Morning Mar 8 is 07:30 EDT = 2026-03-08T11:30:00Z (offset 240).
  const beforeSpring = Date.UTC(2026, 2, 8, 5, 0, 0);
  assert.equal(D.nextOccurrence("07:30", beforeSpring, usEastern), Date.UTC(2026, 2, 8, 11, 30, 0));

  // Disabled returns empty schedule.
  assert.deepEqual(D.buildSchedule({ enabled: false, morning: "07:30", evening: "20:00" }, beforeSpring, 0), []);
});

test("digest data readers: ICU solo store counts patients and pending tasks without duplication", () => {
  const ls = makeStorage({
    stewardmd_icu_owner: "doc-1",
    "smd_icu_unit:doc-1": JSON.stringify({ unit: { cat: "icu", type: "ICU" } }),
    "stewardmd_icu_patients:doc-1": JSON.stringify([
      {
        id: "p1", name: "Ramesh Kulkarni", dx: "Septic shock", bed: "12A", mrn: "MRN-44120",
        state: {
          patient: { _id: "p1", name: "Ramesh Kulkarni", diagnosis: "Septic shock" },
          tasks: [{ id: "t1", status: "open" }, { id: "t2", status: "done" }],
          rounds: { airway: { done: false }, fluids: { done: true } }
        }
      },
      {
        id: "p2", name: "Anita Verma", dx: "DKA", bed: "4", mrn: "MRN-88910",
        state: {
          patient: { _id: "p2", name: "Anita Verma", diagnosis: "DKA" },
          rounds: {} // untouched rounds -> 0 tasks
        }
      }
    ]),
    // Live buffer matches p1 -> must NOT double-count p1
    "stewardmd_icu_state:doc-1": JSON.stringify({
      patient: { _id: "p1", name: "Ramesh Kulkarni", diagnosis: "Septic shock" },
      vitals: [{ ts: 1, hr: 112 }],
      labs: { recent: {} }
    })
  });
  assert.deepEqual(D.countIcuFromStorage(ls), { patients: 2, tasks: 2 });

  // Unsaved live buffer with a different _id adds +1 open patient and its tasks
  ls.setItem("stewardmd_icu_state:doc-1", JSON.stringify({
    patient: { _id: "cur", name: "Suresh Rao", diagnosis: "ARDS" },
    vitals: [{ ts: 2, spo2: 88 }],
    labs: { recent: {} },
    tasks: [{ id: "t3", status: "open" }]
  }));
  assert.deepEqual(D.countIcuFromStorage(ls), { patients: 3, tasks: 3 });
});

test("digest data readers: PrepNucleus due cards across timezones, FollowCare red-flags, Colleagues handovers", () => {
  const IST = -330;
  // 2026-10-07 02:00 UTC = 07:30 IST on 2026-10-07
  const nowMs = Date.UTC(2026, 9, 7, 2, 0, 0);
  const todayIst = D.dayNum(nowMs, IST);

  const ls = makeStorage({
    smd_prep_owner: "u-doc",
    smd_prep_v1: JSON.stringify({
      cards: {
        "p:medicine:c:c1": [5, 2, todayIst - 2, todayIst, 2, 0],     // flashcard due today
        "p:medicine:c:c2": [5, 2, todayIst - 3, todayIst - 1, 1, 0], // overdue flashcard
        "p:medicine:c:c3": [5, 8, todayIst, todayIst + 4, 3, 0],     // future flashcard
        "p:surgery:q99":   [4, 2, todayIst - 1, todayIst, 1, 0]      // due FSRS question
      }
    })
  });
  assert.deepEqual(D.countPrepFromStorage(ls, nowMs, IST, "u-doc"), {
    cardsDue: 2,
    questionsDue: 1,
    dueToday: 3
  });

  // FollowCare episodes: only non-recovered/non-closed count
  const fcCounts = D.countFollowCareEpisodes([
    { episodeId: "e1", status: "escalated", escalation: "red", needsReview: true },
    { episodeId: "e2", status: "escalated", escalation: "red", needsReview: false },
    { episodeId: "e3", status: "active", escalation: "orange", needsReview: true },
    { episodeId: "e4", status: "active", escalation: "green", needsReview: false },
    { episodeId: "e5", status: "recovered", escalation: "red", needsReview: true },
    { episodeId: "e6", status: "closed", escalation: "red", needsReview: true }
  ]);
  assert.deepEqual(fcCounts, { redFlags: 2, awaitingReview: 3 });

  // Colleagues handovers waiting: sent or seen handovers only (not acknowledged/withdrawn/referrals)
  const colCounts = D.countColleaguesHandovers([
    { id: "m1", kind: "handover", status: "sent", fromName: "Dr. Meera Iyer" },
    { id: "m2", kind: "handover", status: "seen", fromName: "Dr. Vikram Sen" },
    { id: "m3", kind: "handover", status: "acknowledged", fromName: "Dr. X" },
    { id: "m4", kind: "handover", status: "withdrawn", fromName: "Dr. Y" },
    { id: "m5", kind: "referral", status: "sent", fromName: "Dr. Z" }
  ]);
  assert.deepEqual(colCounts, { handoversWaiting: 2 });
});

test("digest builder: counts, section filtering, today's pearl, zero em/en-dashes, and strict PHI-free guarantee", () => {
  const IST = -330;
  const nowMs = Date.UTC(2026, 9, 7, 2, 0, 0);
  const phiStrings = [
    "Ramesh Kulkarni", "Anita Verma", "MRN-44120", "UHID9912", "9876543210",
    "Septic shock", "Diabetic ketoacidosis", "Bed 12A", "Dr. Meera Iyer"
  ];
  const data = {
    icu: { patients: 3, tasks: 4, patientName: "Ramesh Kulkarni", mrn: "MRN-44120", diagnosis: "Septic shock" },
    followcare: { redFlags: 2, awaitingReview: 2, patientName: "Anita Verma" },
    prep: { dueToday: 7, cardsDue: 5, questionsDue: 2 },
    colleagues: { handoversWaiting: 1, fromName: "Dr. Meera Iyer" }
  };

  const prefsAll = D.normalizePrefs({ enabled: true });
  const morning = D.buildDigestContent(data, "morning", prefsAll, nowMs, IST);
  assert.equal(morning.title, "Morning rounds digest");
  assert.equal(morning.id, 2147483201);
  assert.ok(morning.body.includes("ICU: 3 open patients, 4 pending tasks"));
  assert.ok(morning.body.includes("FollowCare: 2 red-flag replies awaiting review"));
  assert.ok(morning.body.includes("PrepNucleus: 7 cards due today"));
  assert.ok(morning.body.includes("Pearl: " + morning.pearl));
  assert.ok(morning.body.includes("Colleagues: 1 handover waiting"));
  assert.ok(!/[\u2013\u2014]/.test(morning.title + "\n" + morning.body), "no em-dash or en-dash");
  assert.equal(D.containsPotentialPhi(morning.title + "\n" + morning.body, phiStrings), false, "no PHI in notification text");

  // Evening slot + selective sections (only ICU + Colleagues enabled)
  const prefsPartial = D.normalizePrefs({
    enabled: true,
    sections: { icu: true, followcare: false, prep: false, colleagues: true }
  });
  const evening = D.buildDigestContent(data, "evening", prefsPartial, nowMs, IST);
  assert.equal(evening.title, "Night-duty digest");
  assert.equal(evening.id, 2147483202);
  assert.ok(evening.body.includes("ICU:"));
  assert.ok(evening.body.includes("Colleagues:"));
  assert.ok(!evening.body.includes("FollowCare:"));
  assert.ok(!evening.body.includes("PrepNucleus:"));
  assert.ok(!evening.body.includes("Pearl:"));

  // Pearl sanitizer rejects PHI-like pearls and falls back safely
  assert.equal(D.safePearlText("Call Mr. Ramesh Kulkarni MRN-12345"), D.PEARLS[0]);
  assert.equal(D.safePearlText("Check trends \u2014 not numbers"), "Check trends - not numbers");
  for (const p of D.PEARLS) {
    assert.ok(!/[\u2013\u2014]/.test(p), "built-in pearl has no dashes: " + p);
    assert.equal(D.containsPotentialPhi(p), false, "built-in pearl has no PHI: " + p);
  }
});

test("digest runtime: flag-off is complete no-op; flag-on schedules LocalNotifications on native", async () => {
  const scheduledCalls = [];
  const cancelCalls = [];
  let permRequests = 0;

  function bootSandbox(flagOn) {
    const ls = makeStorage(flagOn ? { smd_digest: "1" } : { smd_digest: "0" });
    const sandbox = {
      window: null,
      document: {
        visibilityState: "visible",
        addEventListener() {}
      },
      localStorage: ls,
      location: { search: "" },
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: {
          LocalNotifications: {
            checkPermissions: async () => ({ display: "prompt" }),
            requestPermissions: async () => { permRequests++; return { display: "granted" }; },
            schedule: async (arg) => { scheduledCalls.push(arg); },
            cancel: async (arg) => { cancelCalls.push(arg); }
          }
        }
      },
      ICU: { digestCounts: () => ({ mode: "group", patients: 2, tasks: 5, ready: true }) },
      FollowCare: {
        enabled: () => true,
        _api: { episodes: async () => ({ status: 200, body: { episodes: [{ status: "escalated", escalation: "red" }] } }) }
      },
      SMD_SHARE: {
        on: () => true,
        handoversWaiting: async () => ({ ok: true, count: 1 })
      },
      SMD_AUTH: { currentUser: { uid: "u-1" } },
      setTimeout: () => 0,
      clearTimeout: () => {},
      Date,
      JSON,
      Promise,
      Array,
      Object,
      Math,
      Number,
      String,
      RegExp,
      parseInt,
      isFinite
    };
    sandbox.window = sandbox;
    vm.runInNewContext(readFileSync(join(ROOT, "digest-flags.js"), "utf8"), sandbox);
    vm.runInNewContext(readFileSync(join(ROOT, "digest.js"), "utf8"), sandbox);
    return sandbox;
  }

  // Flag OFF -> complete no-op
  const offBox = bootSandbox(false);
  assert.equal(offBox.SMD_DIGEST.on(), false);
  const rOff = await offBox.SMD_DIGEST.setEnabled(true);
  assert.equal(rOff.ok, false);
  assert.equal(rOff.reason, "flag_off");
  assert.equal(permRequests, 0);
  assert.equal(scheduledCalls.length, 0);

  // Flag ON -> setEnabled(true) asks permission once and schedules 2 local notifications
  const onBox = bootSandbox(true);
  assert.equal(onBox.SMD_DIGEST.on(), true);
  // Adjust checkPermissions after grant so reschedule sees granted
  onBox.Capacitor.Plugins.LocalNotifications.checkPermissions = async () => ({ display: permRequests > 0 ? "granted" : "prompt" });
  const rOn = await onBox.SMD_DIGEST.setEnabled(true);
  assert.equal(rOn.ok, true);
  assert.equal(permRequests, 1);
  assert.equal(scheduledCalls.length, 1);
  const notifs = scheduledCalls[0].notifications;
  assert.equal(notifs.length, 2);
  assert.equal(notifs[0].extra.route, "digest");
  assert.equal(notifs[1].extra.route, "digest");
  assert.deepEqual([notifs[0].extra.slot, notifs[1].extra.slot].sort(), ["evening", "morning"]);
  const combined = notifs.map((n) => n.title + "\n" + n.body).join("\n");
  assert.ok(combined.includes("ICU: 2 open patients, 5 pending tasks"));
  assert.ok(combined.includes("FollowCare: 1 red-flag reply awaiting review"));
  assert.ok(combined.includes("Colleagues: 1 handover waiting"));

  // Turning off cancels both IDs
  const rOff2 = await onBox.SMD_DIGEST.setEnabled(false);
  assert.equal(rOff2.ok, true);
  assert.equal(rOff2.enabled, false);
  assert.ok(cancelCalls.some((c) => c.notifications.length === 2));

  // Flag OFF -> SMD_DIGEST_UI is a complete no-op
  vm.runInNewContext(readFileSync(join(ROOT, "digest-ui.js"), "utf8"), offBox);
  assert.equal(offBox.SMD_DIGEST_UI.on(), false);
  assert.equal(offBox.SMD_DIGEST_UI.settingsHTML(), "");
  assert.equal(offBox.SMD_DIGEST_UI.openSheet(), false);
});
