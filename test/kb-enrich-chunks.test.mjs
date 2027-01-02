// test/kb-enrich-chunks.test.mjs - FASTUP 1.1: the enrichment loaded as JSON chunks (tools/kb-enrich-chunks.mjs +
// kb-loader.js, flag smd_fastup_kb) is the SAME object as the two scripts give: same ids, key order and values.
// A missing chunk falls back to the scripts with nothing half-applied; flag off never asks for the chunks; on by default.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { createRequire } from "node:module";

const ROOT = new URL("..", import.meta.url).pathname;
const DIST = join(ROOT, "kb/dist");
const SRC = readFileSync(join(ROOT, "kb-loader.js"), "utf8");
const HAVE = existsSync(join(DIST, "kb.enrichment.js")) && existsSync(join(DIST, "kb.enrichment.2.js"));
let dir, legacyJson;

function legacy() {
  const ctx = { window: {} }; vm.createContext(ctx);
  for (const f of ["kb.enrichment.js", "kb.enrichment.2.js"]) vm.runInContext(readFileSync(join(DIST, f), "utf8"), ctx);
  return ctx.window.KB_ENRICHMENT;
}

// Run kb-loader.js with a fake DOM. Scripts for the two enrichment files really run (into win); the rest just load.
function boot({ flag, chunkDir, split = "0", umbrella = null }) {
  const win = {}, fetched = [];
  const ctx = { window: win }; vm.createContext(ctx);
  const doc = {
    readyState: "complete",
    head: {
      appendChild(s) {
        setTimeout(() => {
          const m = /\/kb\/dist\/(kb\.enrichment(?:\.2)?\.js)/.exec(s._src || "");
          if (m) vm.runInContext(readFileSync(join(DIST, m[1]), "utf8"), ctx);
          if (s.onload) s.onload();
        }, 0);
      }
    },
    createElement() { return { onload: null, onerror: null, set src(v) { this._src = v; }, get src() { return this._src; }, set text(v) {} }; },
    getElementById() { return null }, body: { appendChild() {} }
  };
  const ls = { getItem: (k) => (k === "smd_fastup_kb" ? flag : k === "smd_fastup_kbsplit" ? split : k === "smd_fastup" ? umbrella : null), setItem() {} };
  const fetchStub = (url) => {
    fetched.push(url);
    const m = /\/kb\/dist\/enrich\/([^?]+)/.exec(url);
    const p = m && join(chunkDir, m[1]);
    if (!p || !existsSync(p)) return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(), text: () => Promise.reject() });
    const body = readFileSync(p, "utf8");
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(body)), text: () => Promise.resolve(body) });
  };
  const raf = (cb) => setTimeout(cb, 0);
  const ev = [];
  win.dispatchEvent = (e) => ev.push(e.type);
  ctx.Event = win.Event = function (t) { this.type = t; };
  new Function("window", "document", "location", "requestAnimationFrame", "localStorage", "fetch", "Event", SRC)(win, doc, { hostname: "localhost", search: "" }, raf, ls, fetchStub, win.Event);
  return { win, fetched, ev };
}

before(() => {
  if (!HAVE) return;
  dir = mkdtempSync(join(tmpdir(), "kbchunks-"));
  execFileSync(process.execPath, [join(ROOT, "tools/kb-enrich-chunks.mjs"), dir, DIST], { stdio: "pipe" });
  legacyJson = JSON.stringify(legacy());
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

test("chunker writes a manifest and ~1 MB hashed chunks", { skip: !HAVE }, () => {
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  assert.ok(m.files.length >= 10);
  for (const f of m.files) {
    assert.match(f, /^c\d+\.[0-9a-f]{10}\.json$/);
    assert.ok(readFileSync(join(dir, f)).length < 1.6 * 1024 * 1024, f + " too large");
  }
  assert.equal(m.ids, Object.keys(JSON.parse(legacyJson).byId).length);
});

test("default (nothing set) is ON since 2026-12-06: chunks are used", { skip: !HAVE }, async () => {
  const { win, fetched } = boot({ flag: null, chunkDir: dir, split: null });
  assert.equal(await win.SMD_KB_READY, true);
  assert.ok(fetched.length > 0);
});

test("flag ON: chunks give the identical KB_ENRICHMENT (ids, order, values, meta)", { skip: !HAVE }, async () => {
  const { win, fetched } = boot({ flag: "1", chunkDir: dir });
  assert.equal(await win.SMD_KB_READY, true);
  assert.ok(win.SMD_KB_FAST && win.SMD_KB_FAST.chunks > 0, "chunk path was used");
  assert.ok(!fetched.some((u) => /kb\.enrichment\.2?\.?js/.test(u)));
  assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
});

test("flag ON + a missing chunk: falls back to the two scripts, same object, nothing half-applied", { skip: !HAVE }, async () => {
  const d2 = mkdtempSync(join(tmpdir(), "kbchunks-miss-"));
  try {
    execFileSync(process.execPath, [join(ROOT, "tools/kb-enrich-chunks.mjs"), d2, DIST], { stdio: "pipe" });
    const m = JSON.parse(readFileSync(join(d2, "manifest.json"), "utf8"));
    unlinkSync(join(d2, m.files[m.files.length - 1]));
    const { win } = boot({ flag: "1", chunkDir: d2 });
    assert.equal(await win.SMD_KB_READY, true);
    assert.equal(win.SMD_KB_FAST, undefined);
    assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
  } finally { rmSync(d2, { recursive: true, force: true }); }
});

test("flag OFF (smd_fastup_kb=0): the chunks are never requested", { skip: !HAVE }, async () => {
  const { win, fetched } = boot({ flag: "0", chunkDir: dir });
  assert.equal(await win.SMD_KB_READY, true);
  assert.equal(fetched.length, 0);
  assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
});

test("the chunker clears its own old files and nothing else", { skip: !HAVE }, () => {
  const before = readdirSync(dir).length;
  execFileSync(process.execPath, [join(ROOT, "tools/kb-enrich-chunks.mjs"), dir, DIST], { stdio: "pipe" });
  assert.equal(readdirSync(dir).length, before);
});

// ---- FASTUP 1.1b (smd_fastup_kbsplit): lite at launch, full entries per bucket or all at once ----
const LITE = ["name", "system", "class", "source", "pages", "aliases", "referenceOnly", "chapter", "infectionMimics", "nonInfectiousMimics", "crossLinks"];

test("1.1b default ON: launch loads only the lite parts, every id in order, lite fields only", { skip: !HAVE }, async () => {
  const { win, fetched } = boot({ flag: null, split: null, chunkDir: dir });
  assert.equal(await win.SMD_KB_READY, true);
  const L = JSON.parse(legacyJson), K = win.SMD_KBDATA;
  assert.equal(K.lite, true);
  assert.ok(!fetched.some((u) => /\/(c\d+|d\d+)\./.test(u)), "no full chunk or bucket at launch");
  assert.deepEqual(Object.keys(win.KB_ENRICHMENT.byId), Object.keys(L.byId));
  for (const k of Object.keys(L)) if (k !== "byId") assert.deepEqual(win.KB_ENRICHMENT[k], L[k]);
  for (const id of Object.keys(L.byId)) {
    const exp = {}; for (const k of Object.keys(L.byId[id])) if (LITE.includes(k)) exp[k] = L.byId[id][k];
    assert.equal(JSON.stringify(win.KB_ENRICHMENT.byId[id]), JSON.stringify(exp), id);
    assert.equal(K.isFull(id), false);
  }
  assert.equal(K.isFull("NOT_A_DISEASE"), true, "an unknown id has nothing to wait for");
});

test("1.1b get(id) loads that disease's bucket: identical full entry, in place", { skip: !HAVE }, async () => {
  const { win, fetched } = boot({ flag: null, split: null, chunkDir: dir });
  await win.SMD_KB_READY;
  const L = JSON.parse(legacyJson), K = win.SMD_KBDATA, by = win.KB_ENRICHMENT.byId;
  const e = await K.get("ACUTE_BRONCHITIS");
  assert.equal(JSON.stringify(e), JSON.stringify(L.byId.ACUTE_BRONCHITIS));
  assert.equal(by.ACUTE_BRONCHITIS, e);
  assert.equal(K.isFull("ACUTE_BRONCHITIS"), true);
  assert.equal(fetched.filter((u) => /\/d\d+\./.test(u)).length, 1, "one bucket");
  assert.deepEqual(Object.keys(by), Object.keys(L.byId), "order unchanged");
  let ran = false; assert.equal(K.when(["ACUTE_BRONCHITIS"], () => { ran = true; }), true); assert.equal(ran, true, "when() runs now once full");
  const other = Object.keys(L.byId).find((id) => !K.isFull(id));
  const p = new Promise((r) => assert.equal(K.when([other], r), false));
  await p; assert.equal(K.isFull(other), true);
});

test("1.1b full(): every bucket, the whole object byte-identical to the scripts; smd-kb-full once", { skip: !HAVE }, async () => {
  const { win, ev } = boot({ flag: null, split: null, chunkDir: dir });
  await win.SMD_KB_READY;
  await win.SMD_KBDATA.get("ACUTE_BRONCHITIS");
  const p1 = win.SMD_KBDATA.full(), p2 = win.SMD_KBDATA.full();
  assert.equal(p1, p2, "one load");
  assert.equal(await p1, true);
  assert.equal(win.SMD_KBDATA.lite, false);
  assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
  assert.equal(ev.filter((t) => t === "smd-kb-full").length, 1);
});

test("1.1b the build-time differential graph equals the one kb-search.js builds from the full data", { skip: !HAVE }, () => {
  const KS = createRequire(import.meta.url)("../kb-search.js");
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const L = JSON.parse(legacyJson);
  const g = KS.ddxGraph(KS.buildIndex(L.byId, {}), L.byId);
  assert.equal(readFileSync(join(dir, m.ddx), "utf8"), JSON.stringify(g));
});

test("1.1b bucket arithmetic: the loader and the build tool agree for every id", { skip: !HAVE }, async () => {
  const { win } = boot({ flag: null, split: null, chunkDir: dir });
  await win.SMD_KB_READY;
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const where = {};
  m.buckets.forEach((f, b) => { for (const id of Object.keys(JSON.parse(readFileSync(join(dir, f), "utf8")))) where[id] = b; });
  for (const id of Object.keys(JSON.parse(legacyJson).byId)) assert.equal(win.SMD_KBL._bucketOf(id), where[id], id);
});

test("1.1b kill switches: smd_fastup_kbsplit=0 or smd_fastup=0 load the whole KB at launch", { skip: !HAVE }, async () => {
  for (const o of [{ split: "0" }, { split: null, umbrella: "0" }]) {
    const { win } = boot({ flag: null, chunkDir: dir, ...o });
    await win.SMD_KB_READY;
    assert.equal(win.SMD_KBDATA.lite, false);
    assert.equal(win.SMD_KBDATA.isFull("ACUTE_BRONCHITIS"), true);
    assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
  }
});

test("1.1b no lite files (an older build): falls back to the 1.1a chunks, same object", { skip: !HAVE }, async () => {
  const d2 = mkdtempSync(join(tmpdir(), "kbchunks-nolite-"));
  try {
    execFileSync(process.execPath, [join(ROOT, "tools/kb-enrich-chunks.mjs"), d2, DIST], { stdio: "pipe" });
    const m = JSON.parse(readFileSync(join(d2, "manifest.json"), "utf8"));
    unlinkSync(join(d2, m.lite[1]));
    const { win } = boot({ flag: null, split: null, chunkDir: d2 });
    await win.SMD_KB_READY;
    assert.equal(win.SMD_KBDATA.lite, false);
    assert.equal(JSON.stringify(win.KB_ENRICHMENT), legacyJson);
  } finally { rmSync(d2, { recursive: true, force: true }); }
});
