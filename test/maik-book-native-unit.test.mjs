// NativeBook on a tiny synthetic book (always runs, no Rust needed): .mbd round-trip, request shape, cite() from fetched rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAG = require(path.join(ROOT, "kb/ai/maik-lite-rag.js"));
const NB = require(path.join(ROOT, "kb/ai/maik-book-native.js"));

const ROWS = [
  { i: 0, text: "Hypertension treatment: start an ACE inhibitor or a calcium channel blocker. ".repeat(5), headings: ["Hypertension", "Treatment"], pages: [10, 11] },
  { i: 1, text: "Tuberculosis diagnosis uses sputum CBNAAT and chest x-ray. ".repeat(6), headings: ["Tuberculosis", "Diagnosis"], pages: [20] },
  { i: 2, text: "Further reading list.", headings: ["References"], pages: [] },
];

test("dictionary round-trip and request match the JS book's vocabulary", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nb-")), book = path.join(dir, "b.jsonl");
  fs.writeFileSync(book, ROWS.map((r) => JSON.stringify(r)).join("\n") + "\n");
  execFileSync(process.execPath, [path.join(ROOT, "scripts/build-maik-book-native.mjs"), book, path.join(dir, "b")]);
  const js = new RAG.Book(ROWS, RAG.buildIndex(ROWS));
  let seen = null;
  const be = { search: (req) => { seen = req; return Promise.resolve([[9, 0]]); }, rows: (ids) => Promise.resolve(ids.map((i) => JSON.stringify(ROWS[i]))) };
  const nb = new NB.NativeBook(NB.parseDict(new Uint8Array(fs.readFileSync(path.join(dir, "b.mbd"))).buffer), be, RAG);
  for (const w of ["hypertension", "inhibitor", "sputum", "nosuchword"]) assert.equal(nb.idfOf(w), js.idfOf(w));
  assert.equal(nb.idfOf("ace_inhibitor"), undefined, "word pairs live only in the native index");
  assert.equal(nb.us("hypertensoin".replace("oin", "ion")), js.us("hypertension"));
  return nb.searchP("treatment of hypertension", 3).then((hits) => {
    assert.deepEqual(hits, [[9, 0]]);
    assert.ok(seen.qt.includes("hypertension") && seen.wantMask & 1, "treatment intent bit set");
    assert.equal(seen.pageCap, RAG.PAGE_CAP);
    return nb.loadRows([0, 1]).then(() => {
      assert.deepEqual(nb.cite(0), js.cite(0));
      assert.deepEqual(nb.cite(1), js.cite(1));
      assert.equal(nb.rowOk(2), false); assert.equal(nb.rowOk(0), true);
    });
  });
});
