import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { webcrypto } from "node:crypto";

const require = createRequire(import.meta.url);
const FLAGS = require("../cme-flags.js");
const MODEL = require("../cme-model.js");
const STORE_MOD = require("../cme-store.js");
const CRYPTO = require("../clinic-crypto.js");
const COUNCILS = JSON.parse(readFileSync(new URL("../data/cme/councils.json", import.meta.url), "utf8"));

test("cme-flags: smd_cme defaults OFF and honours query/localStorage", () => {
  assert.equal(FLAGS.DEFS.smd_cme.def, false);
  assert.equal(FLAGS.DEFS.smd_cme.query, "cme");
  assert.equal(FLAGS.bool("smd_cme"), false);
});

test("councils.json: every row has hours, cycle years, https sourceUrl, and ai_drafted review", () => {
  assert.ok(Array.isArray(COUNCILS.councils));
  assert.ok(COUNCILS.councils.length >= 25);
  const seenIds = new Set();
  for (const row of COUNCILS.councils) {
    assert.ok(row.id && !seenIds.has(row.id), `unique id for ${row.id}`);
    seenIds.add(row.id);
    assert.ok(row.name && row.state);
    assert.ok(typeof row.hoursRequired === "number" && row.hoursRequired > 0);
    assert.ok(typeof row.cycleYears === "number" && row.cycleYears > 0);
    assert.match(row.sourceUrl, /^https:\/\//);
    assert.equal(row.review, "ai_drafted");
    assert.equal(MODEL.isUnreviewed(row), true);
    assert.ok(!/[—–]/.test(JSON.stringify(row)), `no em-dash or en-dash in ${row.id}`);
  }
  assert.equal(MODEL.isUnreviewed({ ...COUNCILS.councils[0], review: "approved" }), false);
});

test("deadline maths: renewalDate, cycleStartDate, missing deadline, and leap year", () => {
  const active = MODEL.computeCycle({
    cycleYears: 5,
    renewalDate: "2028-03-31",
    today: "2026-12-09"
  });
  assert.equal(active.hasDeadline, true);
  assert.equal(active.startDate, "2023-04-01");
  assert.equal(active.endDate, "2028-03-31");
  assert.equal(active.isOverdue, false);
  assert.equal(active.isDueSoon, false);
  assert.equal(active.daysRemaining, MODEL.diffDaysIso("2026-12-09", "2028-03-31"));
  assert.ok(active.daysRemaining > 400);

  const dueSoon = MODEL.computeCycle({
    cycleYears: 5,
    renewalDate: "2027-01-15",
    today: "2026-12-09"
  });
  assert.equal(dueSoon.daysRemaining, 37);
  assert.equal(dueSoon.isDueSoon, true);
  assert.equal(dueSoon.isOverdue, false);

  const overdue = MODEL.computeCycle({
    cycleYears: 5,
    renewalDate: "2026-12-01",
    today: "2026-12-09"
  });
  assert.equal(overdue.daysRemaining, -8);
  assert.equal(overdue.isOverdue, true);
  assert.match(overdue.statusLabel, /overdue by 8 days/i);

  const fromStart = MODEL.computeCycle({
    cycleYears: 5,
    cycleStartDate: "2024-02-29",
    today: "2026-12-09"
  });
  assert.equal(fromStart.startDate, "2024-02-29");
  assert.equal(fromStart.endDate, "2029-02-27");

  const missing = MODEL.computeCycle({
    cycleYears: 5,
    today: "2026-12-09"
  });
  assert.equal(missing.hasDeadline, false);
  assert.equal(missing.daysRemaining, null);
  assert.equal(missing.startDate, "2021-12-10");
  assert.equal(missing.endDate, "2026-12-09");
});

test("hour totals per cycle: active cycle, boundary dates, and multi-cycle grouping", () => {
  const mmc = MODEL.findCouncil(COUNCILS, "mmc");
  assert.equal(mmc.hoursRequired, 30);

  const entries = [
    MODEL.normalizeEntry({
      id: "e1", title: "Cardiology Update", organiser: "CSI", date: "2023-04-01",
      hours: 6.5, category: "Conference / Workshop", accreditingCouncil: "MMC"
    }),
    MODEL.normalizeEntry({
      id: "e2", title: "ICU Symposium", organiser: "ISCCM", date: "2026-11-15",
      hours: 12.25, category: "Conference / Workshop", accreditingCouncil: "MMC"
    }),
    MODEL.normalizeEntry({
      id: "e3", title: "Ethics Webinar", organiser: "MMC", date: "2028-03-31",
      hours: 2.25, category: "Online / Journal CME", accreditingCouncil: "MMC"
    }),
    MODEL.normalizeEntry({
      id: "e_prev", title: "Prior Cycle Meet", organiser: "API", date: "2023-03-31",
      hours: 18, category: "Scientific Meeting / Seminar", accreditingCouncil: "MMC"
    }),
    MODEL.normalizeEntry({
      id: "e_next", title: "Next Cycle Meet", organiser: "IMA", date: "2028-04-01",
      hours: 4, category: "Teaching / Academic", accreditingCouncil: "MMC"
    })
  ];

  const cycleOpts = { renewalDate: "2028-03-31", today: "2026-12-09" };
  const active = MODEL.summarizeCycle(entries, mmc, cycleOpts);
  assert.equal(active.entryCount, 3);
  assert.equal(active.totalHours, 21);
  assert.equal(active.remainingHours, 9);
  assert.equal(active.pct, 70);
  assert.equal(active.met, false);
  assert.equal(active.byCategory["Conference / Workshop"], 18.75);
  assert.equal(active.byCategory["Online / Journal CME"], 2.25);

  const grouped = MODEL.summarizeByCycle(entries, mmc, cycleOpts);
  assert.equal(grouped.active.totalHours, 21);
  const prev = grouped.cycles.find((c) => c.offset === -1);
  const next = grouped.cycles.find((c) => c.offset === 1);
  assert.ok(prev && prev.totalHours === 18 && prev.startDate === "2018-04-01" && prev.endDate === "2023-03-31");
  assert.ok(next && next.totalHours === 4 && next.startDate === "2028-04-01" && next.endDate === "2033-03-31");

  const gmc = MODEL.findCouncil(COUNCILS, "gmc");
  const gmcSum = MODEL.summarizeCycle(entries, gmc, cycleOpts);
  assert.equal(gmcSum.requiredHours, 150);
  assert.equal(gmcSum.remainingHours, 129);
  assert.equal(gmcSum.pct, 14);
});

test("entry validation rejects missing fields, invalid dates, and bad hours", () => {
  const bad = MODEL.validateEntry({ title: "", organiser: "", date: "2026-02-30", hours: 0, category: "", accreditingCouncil: "" });
  assert.equal(bad.ok, false);
  assert.ok(bad.fieldErrors.title);
  assert.ok(bad.fieldErrors.organiser);
  assert.ok(bad.fieldErrors.date);
  assert.ok(bad.fieldErrors.hours);
  assert.ok(bad.fieldErrors.category);
  assert.ok(bad.fieldErrors.accreditingCouncil);

  const good = MODEL.validateEntry({
    title: "Sepsis CME", organiser: "AIIMS", date: "2026-10-12", hours: 4,
    category: "Scientific Meeting / Seminar", accreditingCouncil: "DMC"
  });
  assert.equal(good.ok, true);
});

test("summary HTML includes review note when unreviewed, escapes XSS, and avoids dashes", () => {
  const dmc = MODEL.findCouncil(COUNCILS, "dmc");
  const xssEntry = MODEL.normalizeEntry({
    id: "x1", title: "<img src=x onerror=alert(1)>CME", organiser: "Hospital & Co",
    date: "2026-10-12", hours: 5, category: "Conference / Workshop", accreditingCouncil: "DMC"
  });
  const sum = MODEL.summarizeCycle([xssEntry], dmc, { renewalDate: "2028-03-31", today: "2026-12-09" });
  const html = MODEL.buildSummaryHtml({
    summary: sum,
    doctor: { name: "Dr <b>Test</b>", regNo: "DMC-1001" },
    now: Date.UTC(2026, 11, 9)
  });
  assert.match(html, /Requirement to be confirmed/);
  assert.ok(!html.includes("<img src=x"), "raw HTML must be escaped");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;CME"));
  assert.ok(!/[—–]/.test(html), "no em-dash or en-dash in exported HTML");
});

test("encrypted store: fails closed without crypto and completes encrypted import/export round trip", async () => {
  const noCryptoStore = STORE_MOD.makeStore({
    kv: STORE_MOD._memKV(),
    fileStore: STORE_MOD._memFileStore(),
    crypto: null,
    webcrypto: null,
    uid: () => "doc1"
  });
  assert.equal(noCryptoStore.cryptoAvailable(), false);
  const refused = await noCryptoStore.saveEntry({
    title: "Test CME", organiser: "IMA", date: "2026-11-01", hours: 3,
    category: "Online / Journal CME", accreditingCouncil: "MMC"
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "no-crypto");

  const kv1 = STORE_MOD._memKV();
  const fs1 = STORE_MOD._memFileStore();
  const store1 = STORE_MOD.makeStore({
    kv: kv1,
    fileStore: fs1,
    crypto: CRYPTO,
    webcrypto,
    uid: () => "doc_alpha"
  });
  assert.equal(store1.cryptoAvailable(), true);

  await store1.setProfile({ stateCouncilId: "kmc", renewalDate: "2029-06-30" });
  const attRes = await store1.saveAttachment({
    name: "kmc-cert.pdf",
    mime: "application/pdf",
    dataUrl: "data:application/pdf;base64,JVBERi0xLjQK"
  });
  assert.equal(attRes.ok, true);
  assert.equal(attRes.meta.kind, "pdf");

  const saveRes = await store1.saveEntry({
    id: "cme_roundtrip_1",
    title: "Neonatal Resuscitation Workshop",
    organiser: "IAP Karnataka",
    date: "2026-11-20",
    hours: 8,
    category: "Conference / Workshop",
    accreditingCouncil: "KMC",
    attachment: attRes.meta
  });
  assert.equal(saveRes.ok, true);

  // Verify at-rest storage is ciphertext, never plaintext.
  const rawStored = kv1.get("smd_cme_data_doc_alpha");
  assert.ok(rawStored && rawStored.includes('"alg":"AES-GCM"'));
  assert.ok(!rawStored.includes("Neonatal Resuscitation"));

  // JSON export -> fresh store import round trip
  const exported = await store1.exportBundle({ includeAttachments: true });
  assert.equal(exported.ok, true);

  const kv2 = STORE_MOD._memKV();
  const fs2 = STORE_MOD._memFileStore();
  const store2 = STORE_MOD.makeStore({
    kv: kv2,
    fileStore: fs2,
    crypto: CRYPTO,
    webcrypto,
    uid: () => "doc_beta"
  });
  const imported = await store2.importBundle(exported.json, { mode: "replace" });
  assert.equal(imported.ok, true);
  assert.equal(imported.stats.added, 1);

  const loaded2 = await store2.loadState();
  assert.equal(loaded2.ok, true);
  assert.equal(loaded2.state.profile.stateCouncilId, "kmc");
  assert.equal(loaded2.state.profile.renewalDate, "2029-06-30");
  assert.equal(loaded2.state.entries.length, 1);
  assert.equal(loaded2.state.entries[0].hours, 8);
  const cert2 = await store2.loadAttachment(attRes.meta.id);
  assert.ok(cert2 && cert2.dataUrl === "data:application/pdf;base64,JVBERi0xLjQK");

  // Encrypted envelope export -> wrong password rejected -> right password restores
  const encEx = await store1.exportEncryptedEnvelope("correct-horse-battery");
  assert.equal(encEx.ok, true);
  const store3 = STORE_MOD.makeStore({
    kv: STORE_MOD._memKV(),
    fileStore: STORE_MOD._memFileStore(),
    crypto: CRYPTO,
    webcrypto,
    uid: () => "doc_gamma"
  });
  const wrongPw = await store3.importEncryptedEnvelope(encEx.envelope, "wrong-password");
  assert.equal(wrongPw.ok, false);
  assert.equal(wrongPw.reason, "decrypt-failed");

  const rightPw = await store3.importEncryptedEnvelope(encEx.envelope, "correct-horse-battery");
  assert.equal(rightPw.ok, true);
  const loaded3 = await store3.loadState();
  assert.equal(loaded3.state.entries.length, 1);
  assert.equal(loaded3.state.entries[0].title, "Neonatal Resuscitation Workshop");

  // Sign-out wipe clears doc_alpha without touching doc_beta
  await store1.wipe();
  const afterWipe = await store1.loadState();
  assert.equal(afterWipe.state.entries.length, 0);
  assert.equal(await store1.loadAttachment(attRes.meta.id), null);
});
