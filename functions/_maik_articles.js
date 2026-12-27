/* One real PubMed article per disease page (owner, 2026-12-27: "All disease anything asked should have a pubmed
 * or whatever article reference"). Each record was searched in PubMed, chosen by agy because a line of its
 * abstract supports a fact on our page, and that copied line was checked against the abstract by code.
 * Data: kb/dist/articles/bNN.json, written by scripts/build-maik-articles.mjs. */
import { bucketOf } from "./_maik_kb_tables.js";
import { evidenceStrength } from "./_maik_cite.js";

const _buckets = new Map();
async function loadBucket(env, b) {
  const name = "b" + String(b).padStart(2, "0") + ".json", src = (env && env.ASSETS) || null, hit = _buckets.get(b);
  if (hit && hit.src === src) return hit.value;
  let value = null;
  try {
    if (src && typeof src.fetch === "function") {
      const r = await src.fetch(new Request("https://stewardmd.in/kb/dist/articles/" + name));
      if (r && r.ok) value = await r.json();
    } else {
      const fs = await import("node:fs/promises");
      value = JSON.parse(await fs.readFile(new URL("../kb/dist/articles/" + name, import.meta.url), "utf8"));
    }
  } catch (e) {}
  if (value) _buckets.set(b, { src, value });   // a failed read is tried again next time
  return value || {};
}

const urlOf = (pmid) => "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/";

/* The articles for the first two diseases the question matched. */
export async function articlesFor(env, pkg) {
  const ids = [];
  (pkg && Array.isArray(pkg.grounding) ? pkg.grounding : []).forEach((g) => { const id = g && String(g.diseaseId || ""); if (id && ids.indexOf(id) < 0) ids.push(id); });
  const out = [];
  for (const id of ids.slice(0, 2)) {
    const bucket = await loadBucket(env, bucketOf(id)), a = Object.prototype.hasOwnProperty.call(bucket, id) ? bucket[id] : null;
    if (a && /^\d+$/.test(String(a.pmid)) && !out.some((o) => o.pmid === a.pmid)) out.push({ pmid: String(a.pmid), title: a.title, site: a.journal || "PubMed", year: a.year || "", pubTypes: a.types || [], line: a.line || "" });
  }
  return out;
}

/* A page with no stored article (or a question with no page): the best paper the live PubMed search just returned. */
export function articleFromPapers(papers) {
  const p = (Array.isArray(papers) ? papers : []).find((x) => x && /^\d+$/.test(String(x.pmid || "")) && x.title);
  if (!p) return [];
  const text = String(p.text || p.abstract || "").replace(/\s+/g, " ").trim(), cut = text.slice(0, 260), end = cut.lastIndexOf(". ");
  return [{ pmid: String(p.pmid), title: p.title, site: p.site || p.journal || "PubMed", year: p.year || "", pubTypes: p.pubTypes || [], line: text.length <= 260 ? text : end > 60 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + " ..." }];
}

/* Add the articles as reference cards after the numbered ones. Numbering of cited sources never changes. */
export function withArticleCards(sources, articles) {
  const out = (Array.isArray(sources) ? sources : []).slice();
  (articles || []).forEach((a) => {
    if (out.some((s) => s && String(s.pmid || "") === a.pmid)) return;
    const st = evidenceStrength({ title: a.title, kind: "paper", pubTypes: a.pubTypes, text: "" });
    out.push({ id: out.reduce((m, s) => Math.max(m, Number(s && s.id) || 0), 0) + 1, title: a.title, url: urlOf(a.pmid), pmid: a.pmid, site: a.site, year: a.year, strength: (st && st.label) || "", refs: [], passages: a.line ? [{ text: a.line }] : [] });
  });
  return out;
}

/* The same articles as plain lines, for the list shown when the citation check fails. */
export function articleLines(articles) {
  return (articles || []).map((a) => String(a.title).replace(/\.\s*$/, "") + ". " + a.site + (a.year ? ", " + a.year : "") + ". PubMed " + a.pmid);
}
