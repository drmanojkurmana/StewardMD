import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildUsPriceRows, usPriceSeedSql, baseName } from "../tools/public-drug-data/us_prices.mjs";

mock.module("../worker/src/auth.js", { namedExports: {
  verifyFirebaseToken: async () => ({ uid: "t" }), requirePro: async () => ({ uid: "t" }), requireAppAuth: async () => ({ uid: "t" }),
} });
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const { default: worker } = await import("../worker/src/index.js?us-price");
const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

const rec = (o) => ({ brand: "", form: "TABLET", category: "ANDA", units: 1000, paid: 100, rx: 200, ...o });
const ing = (...a) => a.map(([name, strength]) => ({ name, strength }));
const RECORDS = [
  rec({ ingredients: ing(["METFORMIN HYDROCHLORIDE", "500 mg/1"]), units: 3000, paid: 300 }),
  rec({ ingredients: ing(["METFORMIN HYDROCHLORIDE", "500 mg/1"]), form: "TABLET, FILM COATED", units: 1000, paid: 300 }),
  rec({ ingredients: ing(["METFORMIN HYDROCHLORIDE", "500 mg/1"]), form: "TABLET, EXTENDED RELEASE", paid: 900 }),
  rec({ ingredients: ing(["METFORMIN HYDROCHLORIDE", "1000 mg/1"]), paid: 200 }),
  rec({ ingredients: ing(["APIXABAN", "5 mg/1"]), brand: "ELIQUIS", category: "NDA", paid: 9753 }),
  rec({ ingredients: ing(["OMEPRAZOLE", "20 mg/1"]), brand: "Good Sense Omeprazole", category: "NDA", form: "TABLET, DELAYED RELEASE" }),
  rec({ ingredients: ing(["TELMISARTAN", "40 mg/1"], ["AMLODIPINE BESYLATE", "5 mg/1"]) }),
  rec({ ingredients: ing(["LEVOTHYROXINE SODIUM", ".05 mg/1"]) }),
  rec({ ingredients: ing(["CEFTRIAXONE SODIUM", "1 g/50mL"]) }),
  rec({ ingredients: ing(["RARE DRUG", "1 mg/1"]), rx: 20 }),
  rec({ ingredients: ing(["OLD DRUG", "1 mg/1"]), category: "UNAPPROVED DRUG OTHER" }),
];
const rows = buildUsPriceRows(RECORDS, 2025);
const find = (g, s, f = "tablet") => rows.filter((r) => r.norm_generic === g && r.norm_strength === s && r.norm_form === f);

test("prices are volume weighted per exact strength and form", () => {
  assert.equal(find("metformin", "500mg")[0].price, 0.15); // 600 / 4000, not the mean of 0.10 and 0.30
  assert.equal(find("metformin", "500mg", "extended release tablet")[0].price, 0.9);
  assert.equal(find("metformin", "1000mg")[0].price, 0.2);
  assert.equal(find("levothyroxine", "0.05mg").length, 1);
});
test("brand and generic are told apart, store brands count as generic", () => {
  assert.equal(find("apixaban", "5mg")[0].brand, "ELIQUIS");
  assert.equal(find("omeprazole", "20mg", "delayed release tablet")[0].kind, "generic");
});
test("injections, rare and unapproved products are left out", () => {
  assert.ok(!rows.some((r) => /ceftriaxone|rare|old/.test(r.norm_generic)));
});
test("two salts of one drug are never averaged together", () => {
  const two = buildUsPriceRows([
    rec({ ingredients: ing(["METOPROLOL TARTRATE", "50 mg/1"]), paid: 100 }),
    rec({ ingredients: ing(["METOPROLOL SUCCINATE", "50 mg/1"]), paid: 500 }),
  ], 2025);
  assert.deepEqual(two.map((r) => [r.salt_name, r.price]), [["metoprolol succinate", 0.5], ["metoprolol tartrate", 0.1]]);
  assert.equal(baseName("Dapagliflozin Propanediol"), "dapagliflozin");
});

function env(seed = true) {
  const db = new DatabaseSync(":memory:");
  db.exec(read("worker/schema.sql"));
  if (seed) { db.exec(read("worker/migrations/0002_us_price.sql")); db.exec(usPriceSeedSql(rows)); }
  const add = db.prepare("INSERT INTO drugs (brand, composition, class, form, pack, mrp) VALUES (?, ?, 'x', ?, ?, 10)");
  add.run("G500", "Metformin (500mg)", "Tablet", "20 Tablets"); add.run("G650", "Metformin (650mg)", "Tablet", "20 Tablets");
  add.run("G", "Metformin", "Tablet", "20 Tablets"); add.run("T", "Telmisartan (40 mg) + Amlodipine (5 mg)", "10 tablets", "");
  add.run("S", "Metformin (1000mg)", "Capsule", "10 Capsules");
  return { DB: { prepare(sql) { const s = db.prepare(sql); let p = []; const b = { bind: (...a) => (p = a, b), all: async () => ({ results: s.all(...p) }), first: async () => s.get(...p) || null }; return b; } } };
}
async function comp(name, e = env()) {
  const r = await worker.fetch(new Request("https://api.stewardmd.in/composition?name=" + encodeURIComponent(name)), e, { waitUntil() {} });
  assert.equal(r.status, 200); return r.json();
}
test("API returns only the exact strength and form", async () => {
  const up = (await comp("Metformin (500mg)")).usPrice;
  assert.equal(up.year, 2025);
  assert.deepEqual(up.rows.map((r) => [r.strength, r.form, r.price]), [["500mg", "tablet", 0.15]]);
  assert.equal((await comp("Metformin (650mg)")).usPrice, undefined);
  assert.equal((await comp("Metformin (1000mg)")).usPrice, undefined, "capsule brand must not take a tablet price");
});
test("a bare molecule lists every US strength, and a combination matches in any order", async () => {
  assert.equal((await comp("Metformin")).usPrice.rows.length, 3);
  assert.equal((await comp("Telmisartan (40 mg) + Amlodipine (5 mg)")).usPrice.rows[0].strength, "5mg + 40mg");
});
test("API still answers before the table exists", async () => {
  const b = await comp("Metformin (500mg)", env(false));
  assert.equal(b.brands.length, 1); assert.equal(b.usPrice, undefined);
});
test("cache tokens are bumped", () => {
  assert.match(read("index.html"), /\/api\.js\?v=[^"]*-usprice1/); assert.match(read("sw.js"), /var CACHE = "[^"]*-usprice1/);
});
