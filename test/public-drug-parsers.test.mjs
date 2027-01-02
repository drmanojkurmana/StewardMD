import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseNppaIpdmsHtml,
  parseNppaCompendiumText,
  splitDosageAndStrength,
  parsePriceAndUnit,
} from "../tools/public-drug-data/parse_nppa.mjs";
import {
  parseCdscoListHtml,
  extractIframePdfUrl,
  parseCdscoLayoutPages,
} from "../tools/public-drug-data/parse_cdsco.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(__dirname, "..", "tools", "public-drug-data", "fixtures");

test("NPPA helpers split multi-word dosage forms and price/unit strings", () => {
  assert.deepEqual(
    splitDosageAndStrength("EFFERVESCENT/ DISPERSIBLE/ ENTERIC COATED TABLET 150 MG"),
    { dosage_form: "EFFERVESCENT/ DISPERSIBLE/ ENTERIC COATED TABLET", strength: "150 MG" }
  );
  assert.deepEqual(
    splitDosageAndStrength("POWDER FOR INJECTION 0.5 G"),
    { dosage_form: "POWDER FOR INJECTION", strength: "0.5 G" }
  );
  assert.deepEqual(
    splitDosageAndStrength("INJECTION --"),
    { dosage_form: "INJECTION", strength: "" }
  );
  assert.deepEqual(
    parsePriceAndUnit("₹ 23.89(Each Pack (0.5ml))"),
    { ceiling_price: 23.89, unit: "Each Pack (0.5ml)" }
  );
});

test("parseNppaIpdmsHtml parses saved NPPA 2026 HTML table extract (7-col + 6-col special)", () => {
  const html = fs.readFileSync(path.join(FIX, "nppa-ipdms-sample.html"), "utf8");
  const meta = {
    source_url: "https://nppaipdms.gov.in/HISUtilities/dashboard/dashBoardACTION.cnt",
    fetched_at: "2026-12-12T11:44:11Z",
  };
  const recs = parseNppaIpdmsHtml(html, meta);
  assert.ok(recs.length >= 9, `expected >= 9 parsed rows, got ${recs.length}`);

  const amoxClav = recs.find((r) => /CLAVULANIC/i.test(r.generic_name) && /500/i.test(r.strength));
  assert.ok(amoxClav, "finds Amoxicillin + Clavulanic acid 500 + 125 mg");
  assert.equal(amoxClav.norm_generic, "amoxycillin + clavulanic acid");
  assert.equal(amoxClav.norm_strength, "500mg + 125mg");
  assert.equal(amoxClav.norm_form, "tablet");
  assert.equal(amoxClav.norm_key, "amoxycillin + clavulanic acid|500mg + 125mg|tablet");
  assert.equal(amoxClav.unit, "1 Tablet");
  assert.equal(amoxClav.so_number, "1575(E)");
  assert.equal(amoxClav.notification_date, "2026-03-25");
  assert.equal(amoxClav.source_url, meta.source_url);
  assert.equal(amoxClav.fetched_at, meta.fetched_at);

  const rl = recs.find((r) => /Ringer Lactate/i.test(r.generic_name));
  assert.ok(rl, "finds 6-col special feature Ringer Lactate row");
  assert.equal(rl.norm_form, "injection");
  assert.equal(rl.so_number, "1584(E)");
  assert.ok(rl.ceiling_price > 0);
});

test("parseNppaCompendiumText parses saved NPPA Compendium 2022 PDF text extract", () => {
  const text = fs.readFileSync(path.join(FIX, "nppa-compendium-2022-sample.txt"), "utf8");
  const recs = parseNppaCompendiumText(text, {
    source_url: "https://nppa.gov.in/storage/uploads/pdf/Compendium-Prices-2022.pdf",
    fetched_at: "2026-12-12T11:44:11Z",
  });
  assert.ok(recs.length >= 25, `expected >= 25 PDF rows, got ${recs.length}`);

  const propofol = recs.find((r) => /Propofol/i.test(r.generic_name));
  assert.ok(propofol, "parses Propofol row");
  assert.equal(propofol.ceiling_price, 8.02);
  assert.equal(propofol.so_number, "1499(E)");
  assert.equal(propofol.notification_date, "2022-03-30");
  assert.equal(propofol.norm_key, "propofol|10mg/1ml|injection".replace("10mg/1ml", "10mg/ml"));

  const thiopentone = recs.find((r) => /Thiopentone/i.test(r.generic_name) && /0\.5\s*g/i.test(r.strength));
  assert.ok(thiopentone, "parses Thiopentone 0.5g Powder for Injection");
  assert.equal(thiopentone.norm_strength, "500mg");
  assert.equal(thiopentone.norm_form, "powder for injection");
  assert.equal(thiopentone.ceiling_price, 45.23);

  const lidoAdr = recs.find((r) => /Lignocaine/i.test(r.generic_name) && /Adrenaline/i.test(r.generic_name));
  assert.ok(lidoAdr, "parses multi-line Lignocaine + Adrenaline combo");
  assert.equal(lidoAdr.norm_generic, "epinephrine + lidocaine");
});

test("parseCdscoListHtml filters approval lists and extractIframePdfUrl encodes spaces", () => {
  const html = fs.readFileSync(path.join(FIX, "cdsco-list-sample.html"), "utf8");
  const docs = parseCdscoListHtml(html);
  assert.equal(docs.length, 3, "keeps only the 3 approval lists and skips procedure/draft docs");
  assert.deepEqual(
    docs.map((d) => d.approval_type),
    ["new_drug", "fdc", "snd"]
  );
  const pdfUrl = extractIframePdfUrl("<iframe src='/opencms/resources/UploadCDSCOWeb/2018/List of New Drugs 2024.pdf' width='100%'></iframe>");
  assert.equal(pdfUrl, "https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/List%20of%20New%20Drugs%202024.pdf");
});

test("parseCdscoLayoutPages parses saved CDSCO New Drugs 2025/2026 PDF extracts without bleeding rows", () => {
  const sample = JSON.parse(fs.readFileSync(path.join(FIX, "cdsco-newdrugs-sample.json"), "utf8"));

  const recs2026 = parseCdscoLayoutPages(sample.pages_2026, {
    approval_type: "new_drug",
    source_url: "https://cdsco.gov.in/2026.pdf",
    fetched_at: "2026-12-12T11:45:00Z",
  });
  const brex = recs2026.filter((r) => r.norm_generic === "brexpiprazole" && r.norm_form === "tablet");
  assert.equal(brex.length, 6, "expands Brexpiprazole 0.25/0.5/1/2/3/4 mg into 6 strengths");
  assert.equal(brex[0].approval_year, 2026);
  assert.equal(brex[0].approval_date, "2026-02-16");

  const sotorasib = recs2026.find((r) => r.norm_generic === "sotorasib");
  assert.ok(sotorasib, "parses Sotorasib 240mg Film Coated Tablets");
  assert.equal(sotorasib.norm_strength, "240mg");
  assert.equal(sotorasib.norm_form, "tablet");
  assert.equal(sotorasib.approval_date, "2026-03-10");

  const recs2025 = parseCdscoLayoutPages(sample.pages_2025, {
    approval_type: "new_drug",
    source_url: "https://cdsco.gov.in/2025.pdf",
    fetched_at: "2026-12-12T11:45:00Z",
  });
  const tafamidis = recs2025.find((r) => /tafamidis/i.test(r.generic_name));
  assert.ok(tafamidis, "parses Tafamidis row");
  assert.equal(tafamidis.norm_generic, "tafamidis", "Tafamidis does not bleed into Letermovir");
  assert.equal(tafamidis.approval_date, "2025-01-16");

  const leter240 = recs2025.find((r) => r.norm_generic === "letermovir" && r.norm_strength === "240mg");
  assert.ok(leter240, "parses Letermovir 240mg Tablet");
  assert.equal(leter240.norm_form, "tablet");
  assert.equal(leter240.approval_year, 2025);
});

test("parseCdscoLayoutPages parses saved CDSCO FDC PDF extract", () => {
  const sample = JSON.parse(fs.readFileSync(path.join(FIX, "cdsco-fdc-sample.json"), "utf8"));
  const recs = parseCdscoLayoutPages(sample.pages, {
    approval_type: "fdc",
    source_url: sample.source_url,
    fetched_at: "2026-12-12T11:45:00Z",
  });
  assert.ok(recs.length >= 3, `expected >= 3 FDC records, got ${recs.length}`);

  const linaDapa = recs.find((r) => /linagliptin/i.test(r.norm_generic) && /dapagliflozin/i.test(r.norm_generic));
  assert.ok(linaDapa, "parses Linagliptin + Dapagliflozin FDC");
  assert.equal(linaDapa.norm_generic, "dapagliflozin + linagliptin");
  assert.equal(linaDapa.norm_strength, "5mg + 2.5mg");
  assert.equal(linaDapa.norm_form, "tablet");
  assert.equal(linaDapa.approval_date, "2024-11-25");
  assert.equal(linaDapa.approval_year, 2024);

  const triple = recs.filter((r) => /gliclazide/i.test(r.norm_generic) && /metformin/i.test(r.norm_generic));
  assert.equal(triple.length, 2, "expands dual-strength triple FDC into 2 strength rows");
});
