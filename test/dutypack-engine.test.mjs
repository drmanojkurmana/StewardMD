import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const ENGINE_PATH = new URL("../dutypack-engine.js", import.meta.url);
const CORE = require("../dutypack-core.js");
const ENGINE = require("../dutypack-engine.js");

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map
  };
}

function makeMockCaches(opts = {}) {
  const stores = new Map();
  function ensureStore(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }
  return {
    _stores: stores,
    open: async (name) => {
      const m = ensureStore(name);
      return {
        match: async (url) => {
          const r = m.get(String(url));
          return r ? r.clone() : null;
        },
        put: async (url, resp) => {
          if (opts.corruptOnPut && opts.corruptOnPut(String(url))) {
            m.set(String(url), new Response(new Uint8Array(0), { status: 200 }));
            return;
          }
          if (opts.dropOnPut && opts.dropOnPut(String(url))) {
            return;
          }
          const ab = await resp.arrayBuffer();
          m.set(String(url), new Response(ab, { status: 200, headers: resp.headers }));
        },
        keys: async () => Array.from(m.keys()),
        delete: async (url) => m.delete(String(url))
      };
    },
    match: async (url) => {
      for (const m of stores.values()) {
        if (m.has(String(url))) return m.get(String(url)).clone();
      }
      return null;
    },
    delete: async (name) => stores.delete(name),
    keys: async () => Array.from(stores.keys())
  };
}

function makeMockIndexedDB() {
  const dbs = new Map();
  return {
    _dbs: dbs,
    open: (name, _ver) => {
      const req = {
        result: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null
      };
      queueMicrotask(() => {
        let db = dbs.get(name);
        let needsUpgrade = false;
        if (!db) {
          const stores = new Map();
          db = {
            _stores: stores,
            objectStoreNames: { contains: (s) => stores.has(s) },
            createObjectStore: (s) => { stores.set(s, new Map()); },
            transaction: (storeName, _mode) => {
              const sMap = stores.get(storeName) || new Map();
              const tx = { oncomplete: null, onerror: null };
              return {
                set oncomplete(fn) { tx.oncomplete = fn; },
                get oncomplete() { return tx.oncomplete; },
                set onerror(fn) { tx.onerror = fn; },
                get onerror() { return tx.onerror; },
                objectStore: () => ({
                  get: (k) => {
                    const gReq = { result: sMap.has(k) ? structuredClone(sMap.get(k)) : undefined, onsuccess: null };
                    queueMicrotask(() => {
                      if (gReq.onsuccess) gReq.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return gReq;
                  },
                  put: (val, k) => {
                    sMap.set(k, structuredClone(val));
                    queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                    return {};
                  }
                })
              };
            }
          };
          dbs.set(name, db);
          needsUpgrade = true;
        }
        req.result = db;
        if (needsUpgrade && req.onupgradeneeded) req.onupgradeneeded({ target: req });
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

function makeHappyFixtures() {
  const gzDose = zlib.gzipSync(Buffer.from(JSON.stringify({ drugs: [{ n: "Amoxicillin" }] })));
  const gzClin = zlib.gzipSync(Buffer.from(JSON.stringify({ v: 1, struct: { amoxicillin: {} }, mono: {} })));
  const gzSup = zlib.gzipSync(Buffer.from(JSON.stringify({ struct: {} })));

  const routes = new Map([
    ["/dose-rules.json.gz?v=dr4", { body: gzDose, ct: "application/gzip" }],
    ["/clinical-index.js?v=idx18", { body: "window.CLIN_IDX={};", ct: "application/javascript" }],
    ["/offline-clinical.json.gz?v=gold241", { body: gzClin, ct: "application/gzip" }],
    ["/clinical-supplement.json.gz?v=sup5", { body: gzSup, ct: "application/gzip" }],
    ["/kb/antibiogram/antibiogram.json?v=cf3668260f3d", { body: JSON.stringify({ version: 3, sources: [], rows: [] }), ct: "application/json" }],
    ["/kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d", { body: JSON.stringify({ sources: {} }), ct: "application/json" }],
    ["/calculators.js", { body: "window.MEDCALC={};", ct: "application/javascript" }],
    ["/calculators-how.js", { body: "window.MEDCALC_HOW={};", ct: "application/javascript" }],
    ["/calculators-ext.js?v=ext2", { body: "window.MEDCALC_EXT=1;", ct: "application/javascript" }],
    ["/icd/icd10.min.json", { body: JSON.stringify([["A00", "Cholera"]]), ct: "application/json" }],
    ["/kb/dist/kb.core.js?v=gold364-dsh1", { body: "window.KB={};", ct: "application/javascript" }],
    ["/kb/dist/kb.clinical.js?v=gold364-dsh1", { body: "window.KB_CLIN=1;", ct: "application/javascript" }],
    ["/kb/dist/kb.othernames.js?v=oth1", { body: "window.SMD_KB_OTHER={byId:{}};", ct: "application/javascript" }],
    ["/kb/dist/kb.expanded.js?v=gold364-dsh1", { body: "window.KB_EXP=1;", ct: "application/javascript" }],
    ["/kb/dist/kb.rag.js?v=gold118-dsh1-dose1", { body: "window.KB_RAG=1;", ct: "application/javascript" }],
    ["/kb/dist/enrich/manifest.json?v=gold413-dsh1-s1", { body: JSON.stringify({ meta: { version: 1 }, files: ["c00.json"] }), ct: "application/json" }],
    ["/kb/dist/enrich/c00.json", { body: JSON.stringify({ sepsis: { name: "Sepsis" } }), ct: "application/json" }],
    ["/kb/clinical-protocols/index.json?v=bd81955dcc91", { body: JSON.stringify({ protocols: [{ id: "sepsis-adult", title: "Sepsis" }] }), ct: "application/json" }],
    ["/kb/clinical-protocols/sepsis-adult.json?v=bd81955dcc91", { body: JSON.stringify({ id: "sepsis-adult", steps: [] }), ct: "application/json" }],
    ["/prep/taxonomy.json", {
      body: JSON.stringify({
        branches: [{ id: "mbbs", subjects: [{ id: "anatomy", sections: [{ modules: [{ id: "ana-upper-limb" }] }] }] }]
      }),
      ct: "application/json"
    }],
    ["/prep/taxonomy/crosslist.json", { body: JSON.stringify({ groups: [] }), ct: "application/json" }],
    ["/prep/bank/v5/manifest.json", { body: JSON.stringify({ subjects: [] }), ct: "application/json" }],
    ["/prep/cards/v1/index.json", { body: JSON.stringify({ v: 1, modules: {} }), ct: "application/json" }],
    ["/prep/bank/v5/anatomy/index.json", { body: JSON.stringify({ id: "anatomy", topics: [] }), ct: "application/json" }],
    ["/prep/cards/v1/sur-breast-cancer.json", { body: JSON.stringify({ v: 1, module: "sur-breast-cancer", cards: [{ id: "c1" }] }), ct: "application/json" }]
  ]);

  for (let b = 0; b < 64; b++) {
    const pad = (b < 10 ? "0" : "") + b;
    routes.set(`/kb/dist/v2/b${pad}.json?v=kbv25-dose1-asth1-stroke26-refw1-gap2`, { body: JSON.stringify({}), ct: "application/json" });
    routes.set(`/kb/dist/handouts/b${pad}.json?v=kbh1`, { body: JSON.stringify({}), ct: "application/json" });
  }
  return routes;
}

function makeMockFetch(routes, overrides = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    const u = String(url);
    calls.push(u);
    if (opts.signal && opts.signal.aborted) {
      const e = new Error("Aborted");
      e.name = "AbortError";
      throw e;
    }
    if (overrides[u]) {
      const ov = typeof overrides[u] === "function" ? await overrides[u](u, opts) : overrides[u];
      if (ov instanceof Error) throw ov;
      return ov;
    }
    const hit = routes.get(u);
    if (!hit) return new Response("Not found", { status: 404 });
    return new Response(hit.body, { status: 200, headers: { "Content-Type": hit.ct } });
  };
  fn.calls = calls;
  return fn;
}

test("ES5 and copy hygiene on dutypack-engine.js", () => {
  const src = readFileSync(ENGINE_PATH, "utf8");
  assert.equal(/\u2014|\u2013/.test(src), false, "no em-dash or en-dash");
  assert.equal(/\b(let|const|class)\s+/.test(src), false, "no ES6 declarations");
  assert.equal(/=>/.test(src), false, "no arrow functions");
  assert.equal(/`/.test(src), false, "no template literals");
});

test("start + verifyAll: downloads all packs, reads back from CacheStorage + IDB, never auto-downloads MaiK model", async () => {
  const routes = makeHappyFixtures();
  const fetchFn = makeMockFetch(routes);
  const caches = makeMockCaches();
  const indexedDB = makeMockIndexedDB();
  const ls = makeMemoryStorage({
    smd_prep_v1: JSON.stringify({
      cards: {
        "p:ana-upper-limb:q1": [1, 2, 100, 100, 1],
        "p:sur-breast-cancer:c:c1": [1, 2, 100, 100, 1]
      }
    })
  });

  let modelEnsureCalled = 0;
  const maikModels = {
    activePack: () => "maik-lite",
    packIds: () => ["maik-lite"],
    pack: () => ({ id: "maik-lite", label: "MaiK Lite" }),
    totalBytes: () => 2490000000,
    installedCached: () => false,
    installed: async () => false,
    ensure: () => { modelEnsureCalled++; return Promise.reject(new Error("must not be called")); },
    ensureMlx: () => { modelEnsureCalled++; return Promise.reject(new Error("must not be called")); }
  };

  const bankCalls = [];
  const prepBankClient = {
    fetchBankJSON: async (url) => {
      bankCalls.push(url);
      if (url.includes("/mcq/ana-upper-limb.json")) {
        return { items: [{ id: "q1", q: "Question 1" }] };
      }
      const err = new Error("HTTP 404");
      err.status = 404;
      throw err;
    }
  };

  const progressEvents = [];
  const engine = ENGINE.createEngine({
    core: CORE,
    caches,
    fetch: fetchFn,
    indexedDB,
    localStorage: ls,
    maikModels,
    prepBankClient,
    concurrency: 4
  });

  const snap = await engine.start({ onProgress: (s) => progressEvents.push(s) });
  assert.equal(modelEnsureCalled, 0, "MaiK model downloader never called");
  assert.equal(snap.readiness.overall, "ready");
  assert.equal(snap.readiness.pillLabel, "Ready offline");
  assert.equal(snap.readiness.maikModelInstalled, false);
  assert.equal(snap.failureReport.ok, true);
  assert.ok(snap.bytesCached > 0);
  assert.ok(progressEvents.length > 0);

  // PrepNucleus is not in the pack (owner 2026-12-23): due cards in smd_prep_v1 fetch nothing
  assert.equal(bankCalls.length, 0, "no PrepNucleus bank calls");
  assert.ok(!fetchFn.calls.some((u) => /^\/(api\/)?prep\//.test(u)), "no PrepNucleus file fetched");
  assert.equal(indexedDB._dbs.has("prep-bank"), false, "PrepNucleus IndexedDB never opened by the pack");
  assert.equal(snap.readiness.packs.some((p) => p.id === "prep"), false);

  // Second run (resume/start) must skip all already-verified items (zero redundant fetches)
  const beforeCalls = fetchFn.calls.length;
  const snap2 = await engine.verifyAll();
  assert.equal(snap2.readiness.overall, "ready");
  assert.equal(fetchFn.calls.length, beforeCalls, "verifyAll never hits network");

  const bankBefore = bankCalls.length;
  const snap3 = await engine.resume();
  assert.equal(snap3.readiness.overall, "ready");
  assert.equal(fetchFn.calls.length, beforeCalls, "resume skips already-verified CacheStorage assets");
  assert.equal(bankCalls.length, bankBefore, "resume makes no PrepNucleus calls");

  // Evicting one file from CacheStorage drops readiness on verifyAll()
  caches._stores.get(ENGINE.CACHE_NAME).delete("/icd/icd10.min.json");
  const snapEvicted = await engine.verifyAll();
  assert.equal(snapEvicted.readiness.overall, "partial");
  assert.equal(snapEvicted.readiness.pillLabel, "Partly ready");
  assert.equal(snapEvicted.readiness.packs.find((p) => p.id === "icd").state, "not_ready");
});

test("old PrepNucleus leftovers: failed items and Duty Pack cache copies are cleared once, PrepNucleus stores untouched", async () => {
  const routes = makeHappyFixtures();
  const fetchFn = makeMockFetch(routes);
  const caches = makeMockCaches();
  const indexedDB = makeMockIndexedDB();
  // What an older build left on the phone: PrepNucleus files in the Duty Pack cache + 2 failed PrepNucleus items.
  const dp = await caches.open(ENGINE.CACHE_NAME);
  await dp.put("/prep/taxonomy.json", new Response("{}", { status: 200 }));
  await dp.put("https://localhost/prep/bank/v5/manifest.json", new Response("{}", { status: 200 }));
  await dp.put("/icd/icd10.min.json", new Response(JSON.stringify([["A00", "Cholera"]]), { status: 200 }));
  // PrepNucleus's own cache (not the Duty Pack's) must stay.
  const own = await caches.open("smd-app-shell");
  await own.put("/prep/taxonomy.json", new Response("{}", { status: 200 }));
  const ls = makeMemoryStorage({
    smd_dutypack_state_v1: JSON.stringify({
      lastVerifiedAt: 1, lastRunAt: 1, paused: false,
      itemErrors: {
        "/prep/taxonomy/crosslist.json": "Load failed",
        "/api/prep/bank/v5/oncology/mcq/son-aml.json": "Cross-origin requests from foreign origins are not allowed",
        "/icd/icd10.min.json": "HTTP 500"
      },
      manifestErrors: { prep: "x" }
    })
  });
  const engine = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, indexedDB, localStorage: ls });

  const snap = await engine.verifyAll();
  assert.equal(snap.readiness.packs.some((p) => p.id === "prep"), false);
  assert.ok(!snap.failureReport.items.some((it) => /PrepNucleus|prep/i.test(JSON.stringify(it))), "no PrepNucleus failure listed");
  const saved = JSON.parse(ls.getItem("smd_dutypack_state_v1"));
  assert.deepEqual(Object.keys(saved.itemErrors).filter((k) => /prep/.test(k)), [], "old PrepNucleus errors dropped");
  assert.equal(saved.manifestErrors.prep, undefined);
  const dpKeys = Array.from(caches._stores.get(ENGINE.CACHE_NAME).keys());
  assert.deepEqual(dpKeys, ["/icd/icd10.min.json"], "only PrepNucleus copies removed from the Duty Pack cache");
  assert.ok(caches._stores.get("smd-app-shell").has("/prep/taxonomy.json"), "PrepNucleus's own cache untouched");
  assert.equal(indexedDB._dbs.has("prep-bank"), false, "PrepNucleus IndexedDB not opened");
  assert.equal(ls.getItem("smd_dutypack_prep_purged_v1"), "1");
  assert.ok(!fetchFn.calls.some((u) => /^\/(api\/)?prep\//.test(u)));

  // Runs once: a later PrepNucleus copy in the Duty Pack cache is not hunted again on every verify.
  const engine2 = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, indexedDB, localStorage: ls });
  await dp.put("/prep/x.json", new Response("{}", { status: 200 }));
  await engine2.verifyAll();
  assert.ok(caches._stores.get(ENGINE.CACHE_NAME).has("/prep/x.json"));
});

test("isPrepUrl matches PrepNucleus files only", () => {
  const f = ENGINE._internals.isPrepUrl;
  assert.equal(f("/prep/taxonomy.json"), true);
  assert.equal(f("/api/prep/bank/v5/a/mcq/b.json"), true);
  assert.equal(f("https://localhost/prep/cards/v1/index.json"), true);
  assert.equal(f("capacitor://localhost/api/prep/x"), true);
  assert.equal(f("/icd/icd10.min.json"), false);
  assert.equal(f("/kb/prep/x.json"), false);
  assert.equal(f("/prep-bank-client.js"), false);
});

test("strict readback: catches 0-byte put corruption, HTML script fallback, and corrupt gzip", async () => {
  const routes = makeHappyFixtures();
  const fetchFn = makeMockFetch(routes, {
    // Server returns HTML SPA fallback for calculators-how.js
    "/calculators-how.js": new Response("<!DOCTYPE html><html><body>404</body></html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    // Corrupt gzip bytes for dose-rules
    "/dose-rules.json.gz?v=dr4": new Response(new Uint8Array([0x1f, 0x8b, 0x08, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { status: 200 })
  });
  const caches = makeMockCaches({
    // Simulate silent 0-byte truncation on CacheStorage put for antibiogram
    corruptOnPut: (url) => url.includes("antibiogram-detail.json")
  });
  const ls = makeMemoryStorage();
  const engine = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, localStorage: ls });

  const snap = await engine.start();
  assert.equal(snap.readiness.overall, "partial");
  assert.equal(snap.readiness.pillLabel, "Partly ready");
  assert.equal(snap.failureReport.ok, false);

  const failedUrls = snap.failureReport.items.map((x) => x.url);
  assert.ok(failedUrls.includes("/calculators-how.js"), "HTML fallback script flagged");
  assert.ok(failedUrls.includes("/dose-rules.json.gz?v=dr4"), "corrupt gzip flagged");
  assert.ok(failedUrls.includes("/kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d"), "0-byte cache readback flagged");
});

test("partial failure reporting and resumable retry of only failed items", async () => {
  const routes = makeHappyFixtures();
  let failIcd = true;
  let failProto = true;
  const fetchFn = makeMockFetch(routes, {
    "/icd/icd10.min.json": () => failIcd ? new Response("Unavailable", { status: 503 }) : new Response(routes.get("/icd/icd10.min.json").body, { status: 200 }),
    "/kb/clinical-protocols/sepsis-adult.json?v=bd81955dcc91": () => failProto ? new Error("Offline timeout") : new Response(routes.get("/kb/clinical-protocols/sepsis-adult.json?v=bd81955dcc91").body, { status: 200 })
  });
  const caches = makeMockCaches();
  const ls = makeMemoryStorage();
  const engine = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, localStorage: ls, concurrency: 2 });

  const s1 = await engine.start();
  assert.equal(s1.readiness.overall, "partial");
  assert.equal(s1.failureReport.count, 2);
  assert.ok(s1.failureReport.items.some((x) => x.packId === "icd" && x.error === "HTTP 503"));
  assert.ok(s1.failureReport.items.some((x) => x.packId === "protocols" && x.error === "Offline timeout"));

  // Recover network and retryFailed -> should ONLY fetch the 2 failed items
  failIcd = false;
  failProto = false;
  const callsBeforeRetry = fetchFn.calls.length;
  const s2 = await engine.retryFailed();
  assert.equal(s2.readiness.overall, "ready");
  assert.equal(s2.failureReport.ok, true);

  const retryUrls = fetchFn.calls.slice(callsBeforeRetry);
  assert.deepEqual(
    retryUrls.sort(),
    ["/icd/icd10.min.json", "/kb/clinical-protocols/sepsis-adult.json?v=bd81955dcc91"].sort()
  );
});

test("pause mid-download keeps verified items and resumes remaining items", async () => {
  const routes = makeHappyFixtures();
  const fetchFn = makeMockFetch(routes);
  const caches = makeMockCaches();
  const ls = makeMemoryStorage();
  const engine = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, localStorage: ls, concurrency: 1 });

  let pausedTriggered = false;
  const s1 = await engine.start({
    onProgress: (snap) => {
      if (!pausedTriggered && snap.running && snap.doneItems >= 5) {
        pausedTriggered = true;
        engine.pause();
      }
    }
  });
  assert.equal(pausedTriggered, true);
  assert.equal(s1.paused, true);
  assert.equal(s1.readiness.overall, "partial");
  assert.ok(s1.doneItems >= 5 && s1.doneItems < s1.totalItems);

  const s2 = await engine.resume();
  assert.equal(s2.paused, false);
  assert.equal(s2.readiness.overall, "ready");
});

test("verifyAll recognizes assets already in sw.js cache and clearCache removes Duty Pack cache", async () => {
  const routes = makeHappyFixtures();
  const fetchFn = makeMockFetch(routes);
  const caches = makeMockCaches();
  // Pre-seed one asset in sw.js's stewardmd-* cache
  const swCache = await caches.open("stewardmd-dutypack2");
  await swCache.put("/icd/icd10.min.json", new Response(routes.get("/icd/icd10.min.json").body, { status: 200 }));

  const ls = makeMemoryStorage();
  const engine = ENGINE.createEngine({ core: CORE, caches, fetch: fetchFn, localStorage: ls });

  const s0 = await engine.verifyAll();
  assert.equal(s0.readiness.packs.find((p) => p.id === "icd").state, "ready");

  const s1 = await engine.start();
  assert.equal(s1.readiness.overall, "ready");
  assert.equal(fetchFn.calls.includes("/icd/icd10.min.json"), false, "already-cached SW asset not re-fetched");

  const s2 = await engine.clearCache();
  assert.equal(caches._stores.has(ENGINE.CACHE_NAME), false);
  // sw.js cache still holds icd, while Duty Pack cache is cleared
  assert.equal(s2.readiness.packs.find((p) => p.id === "antibiogram").state, "not_ready");
});

test("cacheKey: iOS capacitor origin keys app paths on https, others untouched", () => {
  const { cacheKey } = ENGINE._internals;
  assert.equal(cacheKey("/kb/a.json?v=1", "capacitor:"), "https://localhost/kb/a.json?v=1");
  assert.equal(cacheKey("/kb/a.json", "https:"), "/kb/a.json");
  assert.equal(cacheKey("/kb/a.json", "http:"), "/kb/a.json");
  assert.equal(cacheKey("https://stewardmd.in/api/x", "capacitor:"), "https://stewardmd.in/api/x");
  assert.equal(cacheKey("//cdn.example/x", "capacitor:"), "//cdn.example/x");
});
