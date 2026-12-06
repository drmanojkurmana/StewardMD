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
function boot({ flag, chunkDir }) {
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
  const ls = { getItem: (k) => (k === "smd_fastup_kb" ? flag : null), setItem() {} };
  const fetchStub = (url) => {
    fetched.push(url);
    const m = /\/kb\/dist\/enrich\/([^?]+)/.exec(url);
    const p = m && join(chunkDir, m[1]);
    if (!p || !existsSync(p)) return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(), text: () => Promise.reject() });
    const body = readFileSync(p, "utf8");
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(body)), text: () => Promise.resolve(body) });
  };
  const raf = (cb) => setTimeout(cb, 0);
  new Function("window", "document", "location", "requestAnimationFrame", "localStorage", "fetch", SRC)(win, doc, { hostname: "localhost", search: "" }, raf, ls, fetchStub);
  return { win, fetched };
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
  const { win, fetched } = boot({ flag: null, chunkDir: dir });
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
