/**
 * The DOI -> PDF ladder: %PDF magic, and a cache table that is not there yet.
 *
 * Two bugs fixed together (2026-12-26):
 *  1. `String(buf[0]) !== "%"` is `"37" !== "%"`, always true, so getBytes()
 *     and cacheGet() returned null for every real PDF: Unpaywall and Europe
 *     PMC were dead code and no cache hit could ever be served.
 *  2. research_pdf_cache had no migration, so cacheGet's SELECT threw
 *     "no such table" out of the route: HTTP 500 for every DOI.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { fetchPdf, isPdfMagic } from "../functions/api/research/_pdf_fetch.js";

const PDF_BYTES = (() => {
  const b = new Uint8Array(9000);
  b.set([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); /* %PDF-1.4 */
  return b;
})();

function magicBuf(str) {
  return new Uint8Array(Array.from(str).map((c) => c.charCodeAt(0)));
}

test("isPdfMagic accepts a %PDF header and rejects anything else", () => {
  assert.equal(isPdfMagic(magicBuf("%PDF-1.4")), true);
  assert.equal(isPdfMagic(magicBuf("<html>")), false);
  assert.equal(isPdfMagic(magicBuf("%PD")), false);
  assert.equal(isPdfMagic(new Uint8Array(0)), false);
  assert.equal(isPdfMagic(null), false);
});

/* A D1 stand-in that only knows the tables the route actually needs. */
function fakeDb({ pdfCacheTable = false, throwOn = "" } = {}) {
  const tables = new Set(["research_projects", "research_members", "research_audit_events"]);
  if (pdfCacheTable) tables.add("research_pdf_cache");
  let inserts = 0;
  const tableOf = (sql) => (sql.match(/(?:FROM|INTO|UPDATE)\s+([a-z_][a-z0-9_]*)/i) || [])[1] || "";
  const guard = (sql) => {
    const t = tableOf(sql);
    if (t && !tables.has(t)) throw new Error("no such table: " + t);
    if (throwOn && sql.includes(throwOn)) throw new Error("boom: " + throwOn);
  };
  return {
    get inserts() { return inserts; },
    prepare(sql) {
      const stmt = {
        bind() { return stmt; },
        async first() { guard(sql); return null; },
        async all() { guard(sql); return { results: [] }; },
        async run() { guard(sql); inserts += 1; return { success: true }; },
      };
      return stmt;
    },
  };
}

function ctxFor(db) {
  return {
    env: {
      RESEARCH_CONTACT_EMAIL: "support@stewardmd.in",
      RESEARCH_R2: { async get() { return null; }, async put() { return {}; } },
    },
    db,
    uid: "u_test",
    requestId: "req_test",
    api: {
      json: (body, status = 200) => ({ status, body }),
      err: (status, code, message) => ({ status, code, message }),
      projectGate: async () => ({}),
      gateErr: (gate) => gate,
      audit: async () => {},
    },
  };
}

/* Upstream stub: CrossRef title, Unpaywall location, and the PDF itself. */
function stubFetch() {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("api.crossref.org")) {
      return new Response(JSON.stringify({ message: { title: ["Semaglutide in Obesity"] } }), { status: 200 });
    }
    if (u.includes("api.unpaywall.org")) {
      return new Response(JSON.stringify({ is_oa: true, oa_locations: [
        { url_for_pdf: null, url_for_landing_page: "https://repo.test/landing" },
        { url_for_pdf: "https://repo.test/paper.pdf", url_for_landing_page: "https://repo.test/landing" },
      ] }), { status: 200 });
    }
    if (u === "https://repo.test/paper.pdf") {
      return new Response(PDF_BYTES, { status: 200, headers: { "content-type": "application/pdf" } });
    }
    return new Response("not found", { status: 404 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test("a cache table that does not exist yet answers 404 no_pdf, not a 500", async () => {
  const stub = stubFetch();
  try {
    /* No research_pdf_cache, so every upstream also returns nothing useful:
     * make Unpaywall fail and Europe PMC/SCI-Bot empty. */
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response("no", { status: 404 });
    const res = await fetchPdf(ctxFor(fakeDb({ pdfCacheTable: false })), "proj_test", { doi: "10.1056/NEJMoa2307563" });
    assert.equal(res.status, 404);
    assert.equal(res.code, "no_pdf");
    globalThis.fetch = realFetch;
  } finally { stub.restore(); }
});

test("Unpaywall PDF is found and served, and cached when the table exists", async () => {
  const stub = stubFetch();
  try {
    const db = fakeDb({ pdfCacheTable: true });
    const res = await fetchPdf(ctxFor(db), "proj_test", { doi: "10.1056/NEJMoa2307563" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-rmd-source"), "unpaywall");
    const body = new Uint8Array(await res.arrayBuffer());
    assert.equal(body.byteLength, PDF_BYTES.byteLength);
    assert.equal(isPdfMagic(body), true);
    assert.equal(db.inserts, 1, "the cache row is written once");
    assert.ok(stub.calls.some((u) => u.includes("api.unpaywall.org")));
  } finally { stub.restore(); }
});

test("a PDF is still delivered when the cache row cannot be written", async () => {
  const stub = stubFetch();
  try {
    const db = fakeDb({ pdfCacheTable: true, throwOn: "INSERT INTO research_pdf_cache" });
    const res = await fetchPdf(ctxFor(db), "proj_test", { doi: "10.1056/NEJMoa2307563" });
    assert.equal(res.status, 200);
    const body = new Uint8Array(await res.arrayBuffer());
    assert.equal(body.byteLength, PDF_BYTES.byteLength);
  } finally { stub.restore(); }
});
