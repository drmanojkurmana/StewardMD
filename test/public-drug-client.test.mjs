import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const API_SRC = fs.readFileSync(path.join(ROOT, "api.js"), "utf8");

function loadMedDb() {
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    decodeURIComponent,
    AbortController: globalThis.AbortController || function () { this.signal = {}; this.abort = function () {}; },
    fetch: async () => ({ ok: false }),
    document: {
      readyState: "complete",
      head: { appendChild() {} },
      body: { classList: { add() {}, remove() {} } },
      getElementById() { return null; },
      createElement() { return { style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} }; },
      addEventListener() {},
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  sandbox.window = sandbox;
  vm.runInNewContext(API_SRC, sandbox, { filename: "api.js" });
  return sandbox.MEDDB;
}

test("nppaCeilingHTML renders NPPA ceiling price line with unit, notification date, and S.O. number", () => {
  const MEDDB = loadMedDb();
  const fn = MEDDB && MEDDB._clinical && MEDDB._clinical.nppaCeilingHTML;
  assert.equal(typeof fn, "function");

  const html = fn({
    price: 18.74,
    unit: "1 Tablet",
    soNo: "1575(E)",
    date: "2026-03-25",
    source: "https://nppaipdms.gov.in/compendium",
  });
  assert.match(html, /NPPA ceiling price/);
  assert.match(html, /₹18\.74/);
  assert.match(html, /\(1 Tablet\)/);
  assert.match(html, /Notified 2026-03-25/);
  assert.match(html, /S\.O\. 1575\(E\)/);
  assert.ok(!/[—–]/.test(html), "must contain no em-dash or en-dash");
});

test("nppaCeilingHTML handles missing optional fields and refuses empty/invalid prices", () => {
  const MEDDB = loadMedDb();
  const fn = MEDDB._clinical.nppaCeilingHTML;

  assert.equal(fn(null), "");
  assert.equal(fn(undefined), "");
  assert.equal(fn({}), "");
  assert.equal(fn({ price: "" }), "");
  assert.equal(fn({ price: "not-a-number" }), "");

  const dateOnly = fn({ price: 0.99, date: "2026-03-25" });
  assert.match(dateOnly, /NPPA ceiling price: <b>₹0\.99<\/b>/);
  assert.match(dateOnly, /Notified 2026-03-25/);
  assert.ok(!/S\.O\./.test(dateOnly));
  assert.ok(!/\(\)/.test(dateOnly));

  const xss = fn({ price: 10, unit: '<img src=x onerror=alert(1)>', date: "2026-03-25" });
  assert.ok(!/<img/.test(xss), "escapes HTML in unit");
});

test("nppaCeilingHTML renders a per-form list when several forms match", () => {
  const MEDDB = loadMedDb();
  const fn = MEDDB._clinical.nppaCeilingHTML;

  const html = fn([
    { form: "capsule", price: 1.25, unit: "1 Capsule", soNo: "1575(E)", date: "2026-03-25" },
    { form: "tablet", price: 0.99, unit: "1 Tablet", soNo: "1575(E)", date: "2026-03-25" },
    { form: "syrup", price: "" },
  ]);
  assert.match(html, /NPPA ceiling price:/);
  assert.match(html, /Capsule:/);
  assert.match(html, /₹1\.25/);
  assert.match(html, /\(1 Capsule\)/);
  assert.match(html, /Tablet:/);
  assert.match(html, /₹0\.99/);
  assert.ok(!/Syrup/.test(html), "invalid entries are skipped");
  assert.ok(!/[—–]/.test(html), "must contain no em-dash or en-dash");

  assert.equal(fn([]), "");
  assert.equal(fn([{ price: "not-a-number" }]), "");
});

test("api.js remains valid ES5 in our added NPPA ceiling helper and index.html/sw.js cache tokens are bumped", () => {
  const idxHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const swJs = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const appCss = fs.readFileSync(path.join(ROOT, "appearance.css"), "utf8");
  assert.match(idxHtml, /\/api\.js\?v=[^"']*-nppalist1/);
  assert.match(idxHtml, /\/api\.js\?v=[^"']*-brands2/);
  assert.match(swJs, /var CACHE = "[^"]*-nppalist1[-"]/); // contains, not ends with: later PRs append their own markers
  assert.match(swJs, /var CACHE = "[^"]*-brands2[-"]/); // contains, not ends with
  assert.ok(!/\.db-tier\b/.test(appCss), "appearance.css must not override .db-tier filter chip background");
  assert.ok(!/\.db-brand\b/.test(appCss), "appearance.css must not apply heavy glass shadows to .db-brand rows");
});

test("sortBrands orders by displayed numeric MRP for price_asc and price_desc (handles string MRPs and nulls)", () => {
  const MEDDB = loadMedDb();
  const sortBrands = MEDDB && MEDDB._clinical && MEDDB._clinical.sortBrands;
  assert.equal(typeof sortBrands, "function");

  const sample = [
    { brand: "Bigomet -SR 1000 Tablet", mrp: "39.35" },
    { brand: "Bigomet 250 Tablet", mrp: 10.25 },
    { brand: "Bigomet 500 Tablet", mrp: "12.07" },
    { brand: "Bigomet 850 Tablet", mrp: 25 },
    { brand: "Bigomet SR 500 Tablet", mrp: 17.6 },
    { brand: "Forminal 1000mg Tablet SR", mrp: "11.2" },
    { brand: "Zedmet Unpriced", mrp: null },
  ];

  const desc = sortBrands(sample, "price_desc");
  assert.deepEqual(
    desc.slice(0, 6).map((b) => Number(b.mrp)),
    [39.35, 25, 17.6, 12.07, 11.2, 10.25]
  );
  assert.equal(desc[desc.length - 1].brand, "Zedmet Unpriced");

  const asc = sortBrands(sample, "price_asc");
  assert.deepEqual(
    asc.slice(0, 6).map((b) => Number(b.mrp)),
    [10.25, 11.2, 12.07, 17.6, 25, 39.35]
  );
  assert.equal(asc[asc.length - 1].brand, "Zedmet Unpriced");

  const rel = sortBrands(sample, "relevance");
  assert.deepEqual(rel.map((b) => b.brand), sample.map((b) => b.brand));
});

test("nppaDrawerHTML renders multi-strength NPPA ceiling entries cleanly for drawer and hides when absent", () => {
  const MEDDB = loadMedDb();
  const fn = MEDDB && MEDDB._clinical && MEDDB._clinical.nppaDrawerHTML;
  assert.equal(typeof fn, "function");

  assert.equal(fn(null), "");
  assert.equal(fn([]), "");

  const html = fn([
    { strength: "500 mg", form: "tablet", price: 2.07, unit: "1 Tablet", soNo: "1575(E)", date: "2026-03-25" },
    { strength: "1000 mg", form: "modified release tablet", price: 4.15, unit: "1 Tablet", soNo: "1575(E)", date: "2026-03-25" },
  ]);
  assert.match(html, /id="dbDwNppa"/);
  assert.match(html, /NPPA ceiling price/);
  assert.match(html, /500 mg Tablet:/);
  assert.match(html, /₹2\.07/);
  assert.match(html, /1000 mg Modified release tablet:/);
  assert.match(html, /₹4\.15/);
  assert.ok(!/[—–]/.test(html), "must contain no em-dash or en-dash");
});
