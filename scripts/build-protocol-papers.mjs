#!/usr/bin/env node
/* scripts/build-protocol-papers.mjs — pre-build per-protocol paper lists (Job Q point 3).
 *
 * For each clinical protocol: one PubMed search (title + aliases, guideline /
 * meta-analysis / systematic review / trial / review filter, last 10 years),
 * keep only papers whose TITLE names the condition, rank by type then year,
 * store up to 8 PMIDs with title/journal/year/pubtype — NO abstracts — in
 * kb/dist/protocol-papers.json. At answer time the cite2 check fetches those
 * abstracts by PMID in one call instead of searching (3-5 s) after writing began.
 *
 * Polite to NCBI: at most ~3 requests/second. Resumable: protocols already in
 * the output file are skipped; the file is rewritten after every protocol.
 * Usage: node scripts/build-protocol-papers.mjs [--limit N] [--force]
 */
import { readFile, writeFile, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { parsePubmedXml } from "../functions/_pubmed.js";
import { cleanPhrase, pubTypeTier, last10YearMinYear, usableNames, nameInText } from "../functions/_maik_evidence.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const UA = "StewardMD/1.0 (+https://stewardmd.in)";
const MIN_GAP_MS = 350; // <= 3 NCBI requests per second
const FILTER = '(Practice Guideline[ptyp] OR Guideline[ptyp] OR "Systematic Review"[ptyp] OR "Meta-Analysis"[ptyp] OR "Randomized Controlled Trial"[ptyp] OR Review[ptyp])';

const args = process.argv.slice(2);
let limit = Infinity;
let force = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--limit") limit = Math.max(0, parseInt(args[++i] || "0", 10) || 0);
  else if (args[i] === "--force") force = true;
}

const ROOT = new URL("../", import.meta.url);
const INDEX_PATH = new URL("kb/clinical-protocols/index.json", ROOT);
const OUT_PATH = new URL("kb/dist/protocol-papers.json", ROOT);
const cred = () => (process.env.NCBI_API_KEY ? "&api_key=" + encodeURIComponent(process.env.NCBI_API_KEY) : "") + "&tool=stewardmd&email=dev%40stewardmd.in";

let lastReqAt = 0;
async function throttle() {
  const wait = MIN_GAP_MS - (Date.now() - lastReqAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastReqAt = Date.now();
}

async function ncbiJson(url) {
  await throttle();
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error("esearch " + res.status);
  return res.json();
}
async function ncbiText(url) {
  await throttle();
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/xml" } });
  if (!res.ok) throw new Error("efetch " + res.status);
  return res.text();
}

function phrasesFor(proto) {
  const seen = new Set(), out = [];
  // "Malaria: uncomplicated and severe (India)" is never written like that in a title; "Malaria" is.
  [String(proto.title || "").split(/[:(]/)[0], proto.title].concat(Array.isArray(proto.aliases) ? proto.aliases : []).forEach((p) => {
    const c = cleanPhrase(p, 8);
    // Titles mostly use American spelling: hypoglycaemia is hypoglycemia, diarrhoea is diarrhea.
    [c, c.replace(/ae/g, "e").replace(/oe/g, "e")].forEach((v) => { if (v && !seen.has(v)) { seen.add(v); out.push(v); } });
  });
  return usableNames(out).slice(0, 6);
}

function primaryPubType(pubTypes) {
  const list = (pubTypes || []).map((x) => String(x || "").trim()).filter(Boolean);
  return list.find((x) => /practice guideline|guideline/i.test(x))
    || list.find((x) => /systematic review|meta-analysis/i.test(x))
    || list.find((x) => /\breview\b/i.test(x))
    || list.find((x) => /randomized controlled trial|clinical trial/i.test(x))
    || list[0] || "";
}

// An adult protocol must not cite a children's study. Protocols that cover children keep them.
const CHILD = /\b(?:neonat\w*|newborns?|infants?|infancy|p(?:a)?ediatrics?|child(?:ren|hood)?|adolescen\w*)\b/i;
function wrongAgeGroup(proto, title) {
  return CHILD.test(title) && !/\badults?\b/i.test(title) && !CHILD.test([proto.title, proto.population].join(" "));
}

async function papersForProtocol(proto) {
  const phrases = phrasesFor(proto);
  if (!phrases.length) return [];
  const fromYear = last10YearMinYear();
  const group = phrases.length > 1 ? "(" + phrases.map((p) => '"' + p + '"[tiab]').join(" OR ") + ")" : '"' + phrases[0] + '"[tiab]';
  const term = group + ' AND ' + FILTER + ' AND English[lang] AND ("' + fromYear + '"[dp] : "3000"[dp]) NOT ("Retracted Publication"[pt] OR "Published Erratum"[pt])';
  const ej = await ncbiJson(EUTILS + "esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=20&term=" + encodeURIComponent(term) + cred());
  const ids = ((ej && ej.esearchresult && ej.esearchresult.idlist) || []).map(String).filter(Boolean);
  if (!ids.length) return [];
  const xml = await ncbiText(EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + ids.join(",") + cred());
  const byId = new Map();
  (parsePubmedXml(xml) || []).forEach((r) => { if (r && r.pmid) byId.set(String(r.pmid), r); });
  const kept = [];
  ids.forEach((id, idx) => {
    const r = byId.get(id);
    if (!r || !r.title) return;
    const title = String(r.title).replace(/\s+/g, " ").replace(/\.$/, "").trim();
    // A paper counts only if the condition is in its title.
    if (!phrases.some((ph) => nameInText(ph, title))) return;
    if (wrongAgeGroup(proto, title)) return;
    const pubTypes = (r.pubTypes || []).map((x) => String(x || "").trim()).filter(Boolean);
    kept.push({
      pmid: String(id),
      title,
      journal: String(r.journal || ""),
      year: r.ts ? String(new Date(r.ts).getUTCFullYear()) : "",
      pubtype: primaryPubType(pubTypes),
      _tier: pubTypeTier(pubTypes),
      _yr: r.ts ? new Date(r.ts).getUTCFullYear() : 0,
      _idx: idx
    });
  });
  kept.sort((a, b) => (b._tier - a._tier) || (b._yr - a._yr) || (a._idx - b._idx));
  return kept.slice(0, 8).map((p) => ({ pmid: p.pmid, title: p.title, journal: p.journal, year: p.year, pubtype: p.pubtype }));
}

async function loadExisting() {
  if (!existsSync(OUT_PATH)) return { version: 1, protocols: {} };
  try {
    const parsed = JSON.parse(await readFile(OUT_PATH, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.protocols && typeof parsed.protocols === "object") return parsed;
  } catch (e) {}
  return { version: 1, protocols: {} };
}

async function save(out) {
  const tmp = new URL("kb/dist/protocol-papers.json.tmp", ROOT);
  await writeFile(tmp, JSON.stringify(out, null, 1) + "\n", "utf8");
  await rename(tmp, OUT_PATH);
}

const indexRaw = JSON.parse(await readFile(INDEX_PATH, "utf8"));
const protocols = Array.isArray(indexRaw) ? indexRaw : (Array.isArray(indexRaw.protocols) ? indexRaw.protocols : []);
const out = await loadExisting();
if (!out.protocols || typeof out.protocols !== "object") out.protocols = {};

let done = 0;
for (const proto of protocols) {
  if (!proto || !proto.id) continue;
  if (done >= limit) break;
  if (!force && Object.prototype.hasOwnProperty.call(out.protocols, proto.id)) continue;
  try {
    const papers = await papersForProtocol(proto);
    out.protocols[proto.id] = { title: String(proto.title || proto.id), papers };
    out.generatedAt = new Date().toISOString();
    await save(out);
    done++;
    process.stderr.write(proto.id + ": " + papers.length + " papers (" + done + ")\n");
  } catch (e) {
    process.stderr.write(proto.id + ": FAILED " + (e && e.message) + " (kept for next run)\n");
  }
}
process.stderr.write("done: " + done + " protocols this run, " + Object.keys(out.protocols).length + " total in file\n");
