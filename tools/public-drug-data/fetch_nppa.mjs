#!/usr/bin/env node
/**
 * Re-runnable NPPA DPCO 2013 Schedule I ceiling price fetcher & parser.
 *
 * Official sources (nppa.gov.in):
 *   - Primary: NPPA Compendium of Prices 2026 (IPDMS portal linked from nppa.gov.in/en/compendiumofprice)
 *   - Fallback (--pdf): NPPA Compendium of Prices 2022 PDF (nppa.gov.in/storage/uploads/pdf/Compendium-Prices-2022pdf-...)
 *
 * Usage:
 *   node tools/public-drug-data/fetch_nppa.mjs
 *   node tools/public-drug-data/fetch_nppa.mjs --pdf
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseNppaCompendiumText, parseNppaIpdmsRows } from "./parse_nppa.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, ".cache");
const OUT_DIR = path.join(__dirname, "out");

export const NPPA_PORTAL_URL = "https://nppa.gov.in/en/compendiumofprice";
export const NPPA_IPDMS_URL = "https://nppaipdms.gov.in/HISUtilities/dashboard/dashBoardACTION.cnt?groupId=ODM=&dashboardFor=TlBQQQ==&hospitalCode=998&seatId=10001&isGlobal=1&isPreview=0";
export const NPPA_PDF_2022_URL = "https://nppa.gov.in/storage/uploads/pdf/Compendium-Prices-2022pdf-464b22085495ff4e3f8700c0e00cf45d.pdf";

async function fetchIpdmsRows() {
  const pw = await import("playwright");
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(NPPA_IPDMS_URL, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
    await page.waitForFunction(() => {
      const t30 = document.querySelector("#TBLWIDGET_10_1_30_0");
      return t30 && window.jQuery && jQuery.fn.DataTable && jQuery.fn.DataTable.isDataTable(t30) && jQuery(t30).DataTable().rows().count() > 50;
    }, null, { timeout: 35000 });
    return await page.evaluate(() => {
      const get = (sel) => {
        const t = document.querySelector(sel);
        if (!t || !window.jQuery || !jQuery.fn.DataTable.isDataTable(t)) return [];
        return jQuery(t).DataTable().rows().data().toArray().map((r) =>
          Array.isArray(r) ? r.map((c) => String(c).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : []
        );
      };
      return {
        allDrugs: get("#TBLWIDGET_10_1_30_0"),
        special: get("#TBLWIDGET_10_1_244_0"),
      };
    });
  } finally {
    await browser.close();
  }
}

function fetchPdfText(url, cachePath) {
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  if (!fs.existsSync(cachePath)) {
    execFileSync("curl", ["-sL", "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36", "--max-time", "45", url, "-o", cachePath]);
  }
  const py = `
import pypdf, sys
r = pypdf.PdfReader(sys.argv[1])
print("\\n".join((p.extract_text() or "") for p in r.pages))
`;
  return execFileSync("python3", ["-c", py, cachePath], { maxBuffer: 32 * 1024 * 1024 }).toString("utf8");
}

async function main() {
  const args = new Set(process.argv.slice(2));
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fetched_at = new Date().toISOString();

  let records = [];
  let sourceUsed = NPPA_IPDMS_URL;

  if (args.has("--pdf")) {
    sourceUsed = NPPA_PDF_2022_URL;
    const text = fetchPdfText(NPPA_PDF_2022_URL, path.join(CACHE_DIR, "nppa_compendium_2022.pdf"));
    records = parseNppaCompendiumText(text, { source_url: NPPA_PDF_2022_URL, fetched_at });
  } else {
    const dumpPath = path.join(CACHE_DIR, "nppa_ipdms_tables.json");
    let raw;
    if (args.has("--cached") && fs.existsSync(dumpPath)) {
      raw = JSON.parse(fs.readFileSync(dumpPath, "utf8"));
    } else {
      raw = await fetchIpdmsRows();
      fs.writeFileSync(dumpPath, JSON.stringify({ fetched_at, source_url: NPPA_IPDMS_URL, ...raw }, null, 2));
    }
    const allRecs = parseNppaIpdmsRows(raw.allDrugs || [], { source_url: NPPA_IPDMS_URL, fetched_at });
    const specRecs = parseNppaIpdmsRows(raw.special || [], { source_url: NPPA_IPDMS_URL, fetched_at, nlem_version: "special" });
    records = allRecs.concat(specRecs);
  }

  const outFile = path.join(OUT_DIR, "nppa_ceiling.json");
  fs.writeFileSync(outFile, JSON.stringify({
    source_portal: NPPA_PORTAL_URL,
    source_url: sourceUsed,
    fetched_at,
    count: records.length,
    records,
  }, null, 2));
  console.log(`NPPA ceiling records parsed: ${records.length} -> ${outFile}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
