#!/usr/bin/env node
/**
 * Re-runnable CDSCO Approved New Drugs & FDC fetcher & parser.
 *
 * Official sources (cdsco.gov.in):
 *   - https://cdsco.gov.in/opencms/opencms/en/Approval_new/Approved-New-Drugs/
 *   - https://cdsco.gov.in/opencms/opencms/en/Approval_new/FDC-New-Drugs-Marketing/
 *
 * Usage:
 *   node tools/public-drug-data/fetch_cdsco.mjs
 *   node tools/public-drug-data/fetch_cdsco.mjs --limit 6   # test subset
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractIframePdfUrl, parseCdscoLayoutPages, parseCdscoListHtml } from "./parse_cdsco.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, ".cache", "cdsco");
const OUT_DIR = path.join(__dirname, "out");
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export const CDSCO_LIST_URLS = [
  "https://cdsco.gov.in/opencms/opencms/en/Approval_new/Approved-New-Drugs/",
  "https://cdsco.gov.in/opencms/opencms/en/Approval_new/FDC-New-Drugs-Marketing/",
];

function curlText(url) {
  return execFileSync("curl", ["-sL", "-A", UA, "--max-time", "30", url], { maxBuffer: 16 * 1024 * 1024 }).toString("utf8");
}

function curlFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 500) return;
  execFileSync("curl", ["-sL", "-A", UA, "--max-time", "60", url, "-o", dest]);
}

function extractLayoutPages(pdfPath) {
  const py = `
import json, pypdf, sys
r = pypdf.PdfReader(sys.argv[1])
pages = [(p.extract_text(extraction_mode="layout") or "") for p in r.pages]
print(json.dumps(pages))
`;
  const raw = execFileSync("python3", ["-c", py, pdfPath], { maxBuffer: 64 * 1024 * 1024 }).toString("utf8");
  return JSON.parse(raw);
}

async function main() {
  const args = process.argv.slice(2);
  const limitIdx = args.indexOf("--limit");
  const limit = limitIdx >= 0 ? parseInt(args[limitIdx + 1] || "0", 10) : 0;

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fetched_at = new Date().toISOString();

  const docs = [];
  const seenUrl = new Set();
  for (const listUrl of CDSCO_LIST_URLS) {
    const html = curlText(listUrl);
    for (const d of parseCdscoListHtml(html)) {
      if (!seenUrl.has(d.downloadUrl)) {
        seenUrl.add(d.downloadUrl);
        docs.push(d);
      }
    }
  }

  const targetDocs = limit > 0 ? docs.slice(0, limit) : docs;
  const allRecords = [];
  const sources = [];

  for (let i = 0; i < targetDocs.length; i++) {
    const doc = targetDocs[i];
    const idMatch = doc.downloadUrl.match(/num_id=([^&]+)/);
    const idSlug = (idMatch ? idMatch[1] : String(i)).replace(/[^a-zA-Z0-9_-]/g, "_");
    const iframeHtml = curlText(doc.downloadUrl);
    const pdfUrl = extractIframePdfUrl(iframeHtml) || doc.downloadUrl;
    const pdfPath = path.join(CACHE_DIR, `${idSlug}.pdf`);
    try {
      curlFile(pdfUrl, pdfPath);
      const pages = extractLayoutPages(pdfPath);
      const recs = parseCdscoLayoutPages(pages, {
        approval_type: doc.approval_type,
        fallbackYear: doc.fallbackYear,
        source_url: pdfUrl,
        source_title: doc.title,
        fetched_at,
      });
      allRecords.push(...recs);
      sources.push({ title: doc.title, approval_type: doc.approval_type, source_url: pdfUrl, records: recs.length });
      console.log(`[${i + 1}/${targetDocs.length}] ${doc.title.slice(0, 60)} -> ${recs.length} rows`);
    } catch (err) {
      sources.push({ title: doc.title, approval_type: doc.approval_type, source_url: pdfUrl, error: err.message });
      console.warn(`[${i + 1}/${targetDocs.length}] SKIP ${doc.title.slice(0, 50)}: ${err.message}`);
    }
  }

  const outFile = path.join(OUT_DIR, "cdsco_approvals.json");
  fs.writeFileSync(outFile, JSON.stringify({
    source_pages: CDSCO_LIST_URLS,
    fetched_at,
    doc_count: sources.length,
    count: allRecords.length,
    sources,
    records: allRecords,
  }, null, 2));
  console.log(`CDSCO approval records parsed: ${allRecords.length} from ${sources.length} documents -> ${outFile}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
