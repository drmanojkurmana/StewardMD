import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const FLAGS_PATH = new URL("../dutypack-flags.js", import.meta.url);
const CORE_PATH = new URL("../dutypack-core.js", import.meta.url);

function loadFlags(search = "", initialStorage = {}) {
  const store = new Map(Object.entries(initialStorage));
  const ctx = {
    location: { search },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); }
    },
    window: null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(FLAGS_PATH, "utf8"), ctx, { filename: "dutypack-flags.js" });
  return { api: ctx.SMD_DUTYPACK_FLAGS, store };
}

test("dutypack-flags: smd_duty_pack defaults ON and honors localStorage + ?dutypack= query", () => {
  const f0 = loadFlags();
  assert.equal(f0.api.on(), true);
  assert.equal(f0.api.get("smd_duty_pack"), true);
  assert.equal(f0.api.DEFS.smd_duty_pack.def, true);

  assert.equal(f0.api.set("smd_duty_pack", true), true);
  assert.equal(f0.api.on(), true);

  const fQueryOn = loadFlags("?dutypack=1", { smd_duty_pack: "0" });
  assert.equal(fQueryOn.api.on(), true);

  const fQueryOff = loadFlags("?dutypack=0", { smd_duty_pack: "1" });
  assert.equal(fQueryOff.api.on(), false);
});

test("ES5 and copy hygiene on dutypack-flags.js and dutypack-core.js", () => {
  for (const url of [FLAGS_PATH, CORE_PATH]) {
    const src = readFileSync(url, "utf8");
    assert.equal(/\u2014|\u2013/.test(src), false, `no em-dash or en-dash in ${url.pathname}`);
    assert.equal(/\b(let|const|class)\s+/.test(src), false, `no ES6 declarations in ${url.pathname}`);
    assert.equal(/=>/.test(src), false, `no arrow functions in ${url.pathname}`);
    assert.equal(/`/.test(src), false, `no template literals in ${url.pathname}`);
  }
});

const CORE = require("../dutypack-core.js");

test("buildManifest: builds all 7 packs (no PrepNucleus) with real loader URLs and manual MaiK model gate", () => {
  const man = CORE.buildManifest({ calcQuery: "v=gold1051-how3" });
  assert.equal(man.version, 1);
  assert.deepEqual(
    man.packs.map((p) => p.id),
    ["drugs", "antibiogram", "calculators", "icd", "kb", "protocols", "maik_model"]
  );

  const byId = Object.fromEntries(man.packs.map((p) => [p.id, p]));

  // Drugs & dose rules
  const drugUrls = byId.drugs.items.map((x) => x.url);
  assert.ok(drugUrls.includes("/dose-rules.json.gz?v=dr4"));
  assert.ok(drugUrls.includes("/clinical-index.js?v=idx18"));
  assert.ok(drugUrls.includes("/offline-clinical.json.gz?v=gold241"));
  assert.ok(drugUrls.includes("/clinical-supplement.json.gz?v=sup5"));
  const doseItem = byId.drugs.items.find((x) => x.url.startsWith("/dose-rules.json.gz"));
  assert.deepEqual(doseItem.altUrls, ["/dose-rules.json?v=dr4"]);

  // Antibiogram
  assert.deepEqual(
    byId.antibiogram.items.map((x) => x.url),
    ["/kb/antibiogram/antibiogram.json?v=cf3668260f3d", "/kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d"]
  );

  // Calculators + calculators-how.js share the calculators.js query token
  assert.ok(byId.calculators.items.some((x) => x.url === "/calculators.js?v=gold1051-how3"));
  assert.ok(byId.calculators.items.some((x) => x.url === "/calculators-how.js?v=gold1051-how3"));

  // ICD local index
  assert.deepEqual(byId.icd.items.map((x) => x.url), ["/icd/icd10.min.json"]);

  // KB / Knowledge Library
  const kbUrls = byId.kb.items.map((x) => x.url);
  assert.ok(kbUrls.includes("/kb/dist/kb.core.js?v=gold364-dsh1"));
  assert.ok(kbUrls.includes("/kb/dist/kb.clinical.js?v=gold364-dsh1"));
  assert.ok(kbUrls.includes("/kb/dist/kb.enrichment.js?v=gold413-dsh1"));
  assert.ok(kbUrls.includes("/kb/dist/kb.enrichment.2.js?v=gold413-dsh1"));
  assert.ok(kbUrls.some((u) => /^\/kb\/dist\/kb\.othernames\.js\?v=/.test(u)), "other names are in the offline pack");
  assert.ok(kbUrls.includes("/kb/dist/kb.expanded.js?v=gold364-dsh1"));
  assert.ok(kbUrls.includes("/kb/dist/kb.rag.js?v=gold118-dsh1-dose1"));
  assert.ok(kbUrls.includes("/kb/dist/v2/b00.json?v=kbv25-dose1-asth1-stroke26-refw1-gap2"));
  assert.ok(kbUrls.includes("/kb/dist/v2/b63.json?v=kbv25-dose1-asth1-stroke26-refw1-gap2"));
  assert.ok(kbUrls.includes("/kb/dist/handouts/b00.json?v=kbh1"));
  assert.ok(kbUrls.includes("/kb/dist/handouts/b63.json?v=kbh1"));

  // Clinical Protocols
  assert.deepEqual(
    byId.protocols.items.map((x) => x.url),
    ["/kb/clinical-protocols/index.json?v=bd81955dcc91"]
  );

  // PrepNucleus is not part of the Offline duty pack (owner 2026-12-23)
  assert.equal(byId.prep, undefined);
  const allUrls = man.packs.flatMap((p) => p.items.map((x) => x.url));
  assert.ok(!allUrls.some((u) => /^\/(api\/)?prep\//.test(u)), "no PrepNucleus file in any pack");

  // MaiK model pack never auto-downloads and carries Wi-Fi warning
  assert.equal(byId.maik_model.autoFetch, false);
  assert.equal(byId.maik_model.kind, "manual");
  assert.equal(byId.maik_model.wifiWarning, true);
  assert.equal(byId.maik_model.actionRoute, "maik-models");
});

test("buildManifest: expands KB enrich chunks, encrypted KB, and clinical protocol items", () => {
  const man = CORE.buildManifest({
    kbV2Buckets: 2,
    kbEnrichManifest: {
      meta: { version: 1 },
      ddx: "g0.abc.json",
      lite: ["l0.def.json"],
      files: ["c00.111.json", "c01.222.json"]
    },
    protocolIndex: {
      protocols: [
        { id: "sepsis-adult", title: "Sepsis in adults" },
        { id: "dengue-fever", title: "Dengue" }
      ]
    }
  });
  const byId = Object.fromEntries(man.packs.map((p) => [p.id, p]));
  const kbUrls = byId.kb.items.map((x) => x.url);
  assert.ok(kbUrls.includes("/kb/dist/enrich/manifest.json?v=gold413-dsh1-s1"));
  assert.ok(kbUrls.includes("/kb/dist/enrich/g0.abc.json"));
  assert.ok(kbUrls.includes("/kb/dist/enrich/l0.def.json"));
  assert.ok(kbUrls.includes("/kb/dist/enrich/c00.111.json"));
  assert.ok(kbUrls.includes("/kb/dist/enrich/c01.222.json"));
  assert.equal(kbUrls.includes("/kb/dist/kb.enrichment.js?v=gold413-dsh1"), false);

  assert.deepEqual(byId.protocols.items.map((x) => x.url), [
    "/kb/clinical-protocols/index.json?v=bd81955dcc91",
    "/kb/clinical-protocols/sepsis-adult.json?v=bd81955dcc91",
    "/kb/clinical-protocols/dengue-fever.json?v=bd81955dcc91"
  ]);

  const encMan = CORE.buildManifest({ kbEncrypted: true, kbV2Buckets: 0 });
  const encKbUrls = encMan.packs.find((p) => p.id === "kb").items.map((x) => x.url);
  assert.ok(encKbUrls.includes("/kb/dist/kb.core.js.enc?v=gold364-dsh1"));
});

test("extractPrepDue still reads due cards, but buildManifest no longer adds PrepNucleus", () => {
  const today = 20700;
  const store = {
    cards: {
      "p:ana-upper-limb:q1": [1, 2, 20695, 20700, 1], // due today
      "p:ana-upper-limb:q2": [1, 2, 20695, 20698, 1], // overdue
      "p:ana-upper-limb:q3": [1, 2, 20695, 20705, 1], // future (not due)
      "p:med-acs:q9": [1, 2, 20690, 20700, 2],        // due today
      "p:sur-breast-cancer:c:c1": [1, 2, 20699, 20700, 1] // flashcard due today
    }
  };
  const due = CORE.extractPrepDue(store, today);
  assert.equal(due.mcqDueCount, 3);
  assert.equal(due.cardDueCount, 1);
  assert.equal(due.totalDueCards, 4);
  assert.deepEqual(due.mcqModules, [
    { moduleId: "ana-upper-limb", dueCount: 2 },
    { moduleId: "med-acs", dueCount: 1 }
  ]);
  assert.deepEqual(due.cardModules, [
    { moduleId: "sur-breast-cancer", dueCount: 1 }
  ]);

  const taxonomy = {
    branches: [{
      id: "mbbs",
      subjects: [
        { id: "anatomy", sections: [{ modules: [{ id: "ana-upper-limb" }] }] },
        { id: "medicine", bv: "v6", sections: [{ modules: [{ id: "med-acs" }] }] }
      ]
    }]
  };

  // A full PrepNucleus store with due cards still adds no PrepNucleus pack or file (owner 2026-12-23).
  assert.equal(CORE.buildPrepModuleSubjectMap(taxonomy)["med-acs"].bankVer, "v6");
  const man = CORE.buildManifest({ prepStore: store, prepToday: today, prepTaxonomy: taxonomy, kbV2Buckets: 0 });
  assert.equal(man.packs.find((p) => p.id === "prep"), undefined);
  const allUrls = man.packs.flatMap((p) => p.items.map((x) => x.url));
  assert.ok(!allUrls.some((u) => /^\/(api\/)?prep\//.test(u)), "due cards do not pull PrepNucleus files into the pack");
});

test("computeReadiness: Not ready / Partly ready / Ready offline + strict verification + partial-failure reporting", () => {
  const man = CORE.buildManifest({ kbV2Buckets: 1 });

  // 1. Empty -> Not ready
  const r0 = CORE.computeReadiness(man.packs, {});
  assert.equal(r0.overall, "none");
  assert.equal(r0.pillLabel, "Not ready");
  assert.equal(r0.verifiedItems, 0);
  assert.equal(CORE.formatFailureReport(r0).ok, true);

  // 2. verified: true with bytes: 0 MUST NOT count as verified or ready
  const zeroBytesStatus = {};
  for (const pk of man.packs) {
    if (pk.autoFetch === false) continue;
    zeroBytesStatus[pk.id] = { items: {} };
    for (const it of pk.items) {
      zeroBytesStatus[pk.id].items[it.url] = { verified: true, bytes: 0 };
    }
  }
  const rZero = CORE.computeReadiness(man.packs, zeroBytesStatus);
  assert.equal(rZero.overall, "none");
  assert.equal(rZero.pillLabel, "Not ready");
  assert.equal(rZero.verifiedItems, 0);

  // 3. Partial: only icd + antibiogram verified
  const partialStatus = {
    icd: { items: { "/icd/icd10.min.json": { verified: true, bytes: 656000 } } },
    antibiogram: {
      items: {
        "/kb/antibiogram/antibiogram.json?v=cf3668260f3d": { verified: true, bytes: 2900000 },
        "/kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d": { error: "HTTP 503" }
      }
    }
  };
  const rPart = CORE.computeReadiness(man.packs, partialStatus);
  assert.equal(rPart.overall, "partial");
  assert.equal(rPart.pillLabel, "Partly ready");
  assert.equal(rPart.packs.find((p) => p.id === "icd").state, "ready");
  assert.equal(rPart.packs.find((p) => p.id === "antibiogram").state, "partial");
  const repPart = CORE.formatFailureReport(rPart);
  assert.equal(repPart.ok, false);
  assert.equal(repPart.count, 1);
  assert.equal(repPart.items[0].packId, "antibiogram");
  assert.equal(repPart.items[0].url, "/kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d");
  assert.equal(repPart.items[0].error, "HTTP 503");

  // 4. All required items verified with bytes > 0 -> Ready offline (even when MaiK model is not installed)
  const fullStatus = {};
  for (const pk of man.packs) {
    if (pk.autoFetch === false) continue;
    fullStatus[pk.id] = { items: {} };
    for (const it of pk.items) {
      if (it.optional) continue;
      fullStatus[pk.id].items[it.url] = { verified: true, bytes: 1234 };
    }
  }
  const rFull = CORE.computeReadiness(man.packs, fullStatus);
  assert.equal(rFull.overall, "ready");
  assert.equal(rFull.pillLabel, "Ready offline");
  assert.equal(rFull.readyPacks, rFull.totalCorePacks);
  assert.equal(rFull.maikModelInstalled, false);
  assert.equal(rFull.packs.find((p) => p.id === "maik_model").state, "not_installed");

  // 5. Dynamic manifest failure prevents claiming Ready offline
  fullStatus.protocols.manifestError = "manifest 502";
  const rManErr = CORE.computeReadiness(man.packs, fullStatus);
  assert.equal(rManErr.overall, "partial");
  assert.equal(rManErr.pillLabel, "Partly ready");
  assert.equal(rManErr.packs.find((p) => p.id === "protocols").state, "partial");
  assert.ok(CORE.formatFailureReport(rManErr).items.some((x) => x.packId === "protocols" && x.error === "manifest 502"));

  // 6. MaiK model installed flips maikModelInstalled = true
  delete fullStatus.protocols.manifestError;
  fullStatus.maik_model = { installed: true, bytes: 2490000000 };
  const rAllWithModel = CORE.computeReadiness(man.packs, fullStatus);
  assert.equal(rAllWithModel.overall, "ready");
  assert.equal(rAllWithModel.maikModelInstalled, true);
  assert.equal(rAllWithModel.packs.find((p) => p.id === "maik_model").state, "ready");
});
