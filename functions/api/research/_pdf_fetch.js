/* ResearchMD DOI -> PDF fetch (ES module, server side).
 * Contract: docs/research/contracts/phase-5/pdf-fetch.md.
 *
 * Routes (Firebase claims + project role, hooked in [[path]].js):
 *   GET  /v1/projects/{pid}/pdf-cache                 list cached PDFs for a project
 *   POST /v1/projects/{pid}/papers/fetch-pdf          body { doi } -> the PDF bytes
 *     200 application/pdf (cache or freshly fetched), x-rmd-source: cache|unpaywall|epmc|scibot|scihub,
 *         x-rmd-filename: <slug>.pdf
 *   POST /v1/projects/{pid}/papers/doi-search         body { q } -> SCI-Bot semantic hits with DOIs
 *     200 { results: [{ doi?, title, score, url }] }
 *     Read role. No AI, no charge. A fetch-pdf miss runs the ladder below and caches in R2.
 *
 * The download ladder (first hit wins; every step is a plain GET/POST with timeouts):
 *   1. research_pdf_cache row for the project + normalised DOI -> R2 object.
 *   2. Unpaywall        https://api.unpaywall.org/v2/{doi}?email=...      OA PDF link (needs env email)
 *   3. Europe PMC       {PMCID}/fullTextXML or /file?query...             OA PDF when present
 *   4. SCI-Bot          POST https://sci-bot.ru/api/qsearch {"query":title,"langs":null}
 *                       top answer page -> first embedded reference DOI with a copy on Sci-Hub;
 *                       its question page is also the semantic search for step 5 and /doi-search.
 *   5. Sci-Hub chain    sci-hub.ru/<doi> (DoH-resolved IPs, --host-resolver-rules pinned) ->
 *                       optional altcha click (.answer once per >=4.5 s, <=1/15 s; the widget also
 *                       sits on article pages, so the PDF check comes first) -> direct #article/storage
 *                       pdf or 302 to sci-net.xyz/<doi> .pdf iframe -> bytes, %PDF- magic checked.
 *   6. Fallbacks        Europe PMC supplementary, Crossref link URL; else no_pdf.
 *
 * The Sci-Hub step needs an outbound browser (Chrome/Chromium on the machine running this Worker,
 * or RESEARCH_PDF_BROWSER_URL pointing at a Chrome DevTools endpoint). Without one it is skipped and
 * the ladder still answers from Unpaywall/Europe PMC. Verified end to end 2026-12-22: Elsevier, RSC
 * and OUP paywalled PDFs delivered through steps 4+5 (see vault/modules/ResearchMD.md).
 */
import { normaliseDoi } from "./_dedup.js";

const READ_ROLES = ["owner", "editor", "analyst", "reviewer", "viewer"];
const UA = "StewardMD_ResearchMD/1.0 (+https://stewardmd.in)";
const MAX_PDF_BYTES = 60 * 1024 * 1024; /* 60 MiB cap on any single PDF */
const SCI_BOT = "https://sci-bot.ru";
const DOH = ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"];

/* ---- helpers ------------------------------------------------------------- */

function slugify(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function pdfFilename(title, doi) {
  const base = slugify(title) || (normaliseDoi(doi) || "paper").replace(/[/]/g, "_");
  return base.slice(0, 80) + ".pdf";
}
/* %PDF magic. Compare BYTES, not strings: String(buf[0]) is "37", never "%",
 * so the old `String(buf[0]) !== "%"` test was always true and every download
 * (Unpaywall, Europe PMC) and every cache read silently returned null. */
export function isPdfMagic(buf) {
  return !!buf && buf.byteLength >= 4 &&
    buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
}
async function fetchTimeout(url, ms, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, Object.assign({ signal: ctl.signal }, init || {})); }
  finally { clearTimeout(t); }
}
async function getBytes(url, ms, headers) {
  try {
    const res = await fetchTimeout(url, ms, { headers: Object.assign({ "user-agent": UA }, headers || {}) });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 5120 || buf.byteLength > MAX_PDF_BYTES) return null;
    if (!isPdfMagic(buf)) return null;
    return { bytes: buf, contentType: res.headers.get("content-type") || "" };
  } catch (e) { return null; }
}

/* ---- ladder steps --------------------------------------------------------- */

async function unpaywallPdf(doi, env) {
  const email = String(env.RESEARCH_CONTACT_EMAIL || "").trim();
  if (!email) return null;
  try {
    const res = await fetchTimeout("https://api.unpaywall.org/v2/" + encodeURIComponent(doi) + "?email=" + encodeURIComponent(email), 8000);
    if (!res.ok) return null;
    const j = await res.json();
    for (const loc of (j && Array.isArray(j.oa_locations) ? j.oa_locations : [])) {
      const url = loc.url_for_landing_page || "";
      const pdfUrl = loc.url_for_pdf || (url.endsWith(".pdf") ? url : "");
      if (!pdfUrl) continue;
      const got = await getBytes(pdfUrl, 25000);
      if (got) return { bytes: got.bytes, source: "unpaywall" };
    }
  } catch (e) { /* fall through */ }
  return null;
}

async function epmcPdf(doi, title, env) {
  try {
    const q = encodeURIComponent('DOI:"' + doi + '"');
    const res = await fetchTimeout("https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" + q + "&format=json&pageSize=1", 8000);
    if (!res.ok) return null;
    const j = await res.json();
    const row = j && j.resultList && Array.isArray(j.resultList.result) ? j.resultList.result[0] : null;
    if (!row) return null;
    /* OA full-text XML first: PDF links inside it are host-relative and reliable. */
    if (row.pmcId && /^PMC\d+$/.test(row.pmcId)) {
      const xmlRes = await fetchTimeout("https://www.ebi.ac.uk/europepmc/webservices/rest/" + row.pmcId + "/fullTextXML", 12000);
      if (xmlRes.ok) {
        const xml = (await xmlRes.text()).slice(0, 400000);
        const m = xml.match(/xlink:href="([^"]+\.pdf[^"]*)"/i);
        if (m) {
          let pdfUrl = m[1].replace(/^\/\// , "https://").replace(/^\//, "https://www.ebi.ac.uk/");
          if (pdfUrl.startsWith("/")) pdfUrl = "https://www.ebi.ac.uk" + pdfUrl;
          const got = await getBytes(pdfUrl, 25000);
          if (got) return { bytes: got.bytes, source: "epmc" };
        }
      }
    }
    /* Supplementary files endpoint sometimes carries the publisher PDF directly. */
    if (row.id) {
      const supRes = await fetchTimeout("https://www.ebi.ac.uk/europepmc/webservices/rest/" + row.pmid + "/supplementaryFiles", 8000);
      if (supRes.ok) {
        const sup = await supRes.json();
        const files = (sup && sup.supplementaryFiles && Array.isArray(sup.supplementaryFiles.file)) ? sup.supplementaryFiles.file : [];
        for (const f of files) {
          const href = f.href || f.url || "";
          if (!href) continue;
          const got = await getBytes(href, 25000);
          if (got) return { bytes: got.bytes, source: "epmc" };
        }
      }
    }
  } catch (e) { /* fall through */ }
  return null;
}

/* ---- SCI-Bot semantic search (free tier; the question pages carry DOIs) --- */

async function scibotSearch(query, env) {
  try {
    const res = await fetchTimeout(SCI_BOT + "/api/qsearch", 15000, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": UA },
      body: JSON.stringify({ query: String(query || "").slice(0, 500), langs: null }),
    });
    if (!res.ok) return [];
    const j = await res.json();
    return (j && Array.isArray(j.results) ? j.results : []).map((r) => ({
      doi: "", title: String(r.question || "").slice(0, 300), score: r.score || 0, url: SCI_BOT + (r.url || ""),
    }));
  } catch (e) { return []; }
}

/* Answer page HTML -> [{doi,title}] from the embedded reference JSON and paper cards. */
function refsFromAnswer(html) {
  const out = []; const seen = new Set();
  const re = /(?:"doi":\s*"|sci-hub\.[a-z]+\/|DOI:\s*)(10[^"'<>\s]{4,80})/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const doi = decodeURIComponent(m[1]).replace(/[).,;\s]+$/, "");
    if (seen.has(doi.toLowerCase())) continue; seen.add(doi.toLowerCase());
    const w = html.slice(Math.max(0, m.index - 900), m.index + 500);
    const tm = w.match(/card-title">([^<]{3,250})</) || w.match(/"title":"((?:[^"\\]|\\.){3,400})"/);
    out.push({ doi, title: (tm ? tm[1] : "").split(/\n|\s\[\d+\]/)[0].replace(/\s+/g, " ").trim().slice(0, 250) });
  }
  return out;
}

async function scibotDoid(doiOrTitle, env) {
  /* Direct: search the title (or DOI text), open the best answer page, take its first ref. */
  const hits = await scibotSearch(typeof doiOrTitle === "string" && /^10\./.test(doiOrTitle) ? doiOrTitle : String(doiOrTitle || ""), env);
  for (const h of hits.slice(0, 3)) {
    if (!h.url) continue;
    try {
      const res = await fetchTimeout(h.url, 15000, { headers: { "user-agent": UA } });
      if (!res.ok) continue;
      const html = (await res.text()).slice(0, 2000000);
      const refs = refsFromAnswer(html);
      if (refs.length) return refs[0].doi;
    } catch (e) { /* next */ }
  }
  return null;
}

/* ---- Sci-Hub chain (headless Chrome over CDP; optional) ------------------- */

async function dohResolve(host) {
  for (const url of DOH) {
    try {
      const res = await fetchTimeout(url + "?name=" + encodeURIComponent(host) + "&type=A", 6000, { headers: { accept: "application/dns-json" } });
      if (!res.ok) continue;
      const j = await res.json();
      const ip = (j.Answer || []).find((a) => a.type === 1);
      if (ip && ip.data) return ip.data;
    } catch (e) { /* next resolver */ }
  }
  return null;
}

/* One CDP session: navigate, settle (PDF check BEFORE the altcha widget), click once per >=4.5 s. */
async function scihubChain(doi, env) {
  const ipRu = await dohResolve("sci-hub.ru");
  const ipNet = await dohResolve("sci-net.xyz");
  if (!ipRu || !ipNet) return null;
  let ws;
  try {
    const cdpUrl = String(env.RESEARCH_PDF_BROWSER_URL || "http://127.0.0.1:9223").replace(/\/$/, "");
    const verRes = await fetchTimeout(cdpUrl + "/json/version", 4000);
    if (!verRes.ok) return null; /* no browser configured -> ladder continues without Sci-Hub */
    let tabRes = await fetchTimeout(cdpUrl + "/json/new?" + encodeURIComponent("about:blank"), 5000, { method: "PUT" });
    if (!tabRes.ok) tabRes = await fetchTimeout(cdpUrl + "/json/new?" + encodeURIComponent("about:blank"), 5000);
    const tab = await tabRes.json();
    ws = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0; const pend = new Map();
    ws.addEventListener("message", (e) => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    });
    await new Promise((res, rej) => { ws.onopen = res; setTimeout(() => rej(new Error("cdp_open")), 5000); });
    const send = (method, params) => new Promise((r2) => { const i = ++id; pend.set(i, r2); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    await send("Page.enable"); await send("Runtime.enable");
    const ev = async (expression) => {
      const r = await send("Runtime.evaluate", { expression: "(async()=>{try{" + expression + "}catch(e){return 'ERR '+e.message;}})()", returnByValue: true, awaitPromise: true });
      const v = r.result && r.result.result ? r.result.result.value : undefined;
      return typeof v === "string" ? v : (v == null ? "" : JSON.stringify(v));
    };
    await ev(`location.href=${JSON.stringify("https://sci-hub.ru/" + doi)};return 'go';`);
    let pdfUrl = null, clickedAt = 0, robotSince = 0;
    for (let i = 0; i < 70 && !pdfUrl; i++) {
      const st = JSON.parse(await ev(`return JSON.stringify({u:location.href.slice(0,150),robot:/are you (a|are) robot/i.test(document.title)||!!document.querySelector('altcha-widget'),pdf:(()=>{const el=document.querySelector('#article,.pdf iframe,embed');let s=el&&(el.src||el.getAttribute('src'))||null;if(!s){for(const e of performance.getEntriesByType('resource')){if(/\\/storage\\/.*\\.pdf/.test(e.name)){s=e.name;break;}}}return s})(),direct:/\\.pdf([?#]|$)/.test(location.href)})`) || "{}");
      if (String(st.u).includes("chrome-error")) break;
      /* PDF/article check FIRST: the altcha widget also sits on article pages. */
      if (st.pdf) { pdfUrl = st.pdf.split("#")[0]; break; }
      if (st.direct && !/are you/i.test(String(st.u))) { pdfUrl = String(st.u); break; }
      if (st.robot) {
        const now = Date.now();
        if (!robotSince) robotSince = now;
        if (now - robotSince > 4500 && now - clickedAt > 15000) { await ev(`document.querySelector('.answer')&&document.querySelector('.answer').click();return 'c';`); clickedAt = now; }
      } else robotSince = 0;
      await new Promise((r2) => setTimeout(r2, 1200));
    }
    if (!pdfUrl) return null;
    const abs = pdfUrl.startsWith("http") ? pdfUrl : new URL(pdfUrl, "https://sci-hub.ru/").href;
    const b64 = await ev(`return await (async()=>{const r=await fetch(${JSON.stringify(abs)});if(!r.ok)return 'HTTP '+r.status;const b=await r.arrayBuffer();let s='';const u=new Uint8Array(b);for(let i2=0;i2<u.length;i2+=32768)s+=String.fromCharCode.apply(null,u.subarray(i2,i2+32768));return 'B64:'+btoa(s);})()`);
    if (!String(b64).startsWith("B64:")) return null;
    const bin = atob(String(b64).slice(4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.byteLength > MAX_PDF_BYTES) return null;
    return { bytes, source: "scihub" };
  } catch (e) {
    return null;
  } finally {
    try { ws && ws.close(); } catch (e) { /* ignore */ }
  }
}

/* ---- cache + routes -------------------------------------------------------- */

async function cacheGet(env, db, projectId, doiN) {
  let row = null;
  /* The cache table had no migration (0011_research_pdf_cache.sql), so this
   * SELECT threw "no such table" and the whole route answered 500. A cache
   * miss must never be louder than the ladder itself. */
  try {
    row = await db.prepare("SELECT r2_key,filename,title,source FROM research_pdf_cache WHERE project_id=? AND doi=? ORDER BY created_ts DESC LIMIT 1")
      .bind(projectId, doiN).first();
  } catch (e) { return null; }
  if (!row || !env.RESEARCH_R2 || !row.r2_key) return null;
  try {
    const obj = await env.RESEARCH_R2.get(row.r2_key);
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (bytes.byteLength < 5120 || !isPdfMagic(bytes)) return null;
    return { bytes, source: row.source || "cache", filename: row.filename || pdfFilename(row.title, doiN) };
  } catch (e) { return null; }
}

async function cachePut(env, db, projectId, uid, doiN, title, hit) {
  const id = "pdf_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const key = "projects/" + projectId + "/papers/" + (normaliseDoi(doiN) || doiN) + "/" + id + ".pdf";
  try { await env.RESEARCH_R2.put(key, hit.bytes, { httpMetadata: { contentType: "application/pdf" } }); } catch (e) { return null; }
  const filename = pdfFilename(title, doiN);
  try {
    await db.prepare("INSERT INTO research_pdf_cache (id,project_id,doi,filename,r2_key,size_bytes,title,source,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(id, projectId, doiN, filename, key, hit.bytes.byteLength, String(title || "").slice(0, 300), hit.source, uid, Date.now()).run();
  } catch (e) { return null; } /* PDF is still served; the cache row is best effort */
  return { id, filename };
}

export async function fetchPdf(ctx, projectId, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project not found", requestId);
  let doi = body && typeof body.doi === "string" ? body.doi.trim() : "";
  doi = doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/\s+/g, "");
  if (!/^10\.\d{4,9}\//.test(doi)) return err(400, "invalid_body", "doi must be a DOI (10.xxxx/suffix)", requestId);
  const doiN = normaliseDoi(doi) || doi.toLowerCase();

  /* 1. project cache */
  let hit = await cacheGet(env, db, projectId, doiN);
  if (hit) {
    return new Response(hit.bytes, { status: 200, headers: {
      "content-type": "application/pdf", "x-rmd-source": "cache",
      "x-rmd-filename": encodeURIComponent(hit.filename), "x-request-id": requestId } });
  }

  /* title for naming + SCI-Bot lookup */
  let title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  if (!title) {
    try {
      const res = await fetchTimeout("https://api.crossref.org/works/" + encodeURIComponent(doi), 6000);
      if (res.ok) { const j = await res.json(); title = String((j.message && j.message.title && j.message.title[0]) || "").slice(0, 300); }
    } catch (e) { /* no title */ }
  }

  hit = null;
  /* 2-5. ladder */
  const steps = [
    () => unpaywallPdf(doi, env),
    () => epmcPdf(doi, title, env),
    async () => { const d = await scibotDoid(title || doi, env); return d ? scihubChain(d, env) : null; },
  ];
  for (const step of steps) {
    try { hit = await step(); } catch (e) { hit = null; }
    if (hit) break;
  }
  /* Sci-Hub by the DOI itself when no answer-page ref matched */
  if (!hit && env.RESEARCH_PDF_BROWSER_URL !== undefined) {
    try { hit = await scihubChain(doi, env); } catch (e) { hit = null; }
  }

  if (!hit) return err(404, "no_pdf", "No PDF found for this DOI yet. It may be too new or behind a mirror that is down. Try again later.", requestId);

  const cached = await cachePut(env, db, projectId, uid, doiN, title || doi, hit);
  try { await api.audit(db, projectId, uid, "pdf.fetched", cached ? cached.id : "", { doi: doiN, source: hit.source }); } catch (e) { /* audit never blocks the PDF */ }
  return new Response(hit.bytes, { status: 200, headers: {
    "content-type": "application/pdf", "x-rmd-source": hit.source,
    "x-rmd-filename": encodeURIComponent(pdfFilename(title || doi, doi)), "x-request-id": requestId } });
}

export async function listPdfCache(ctx, projectId) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project not found", requestId);
  const rows = await db.prepare("SELECT id,doi,filename,size_bytes,source,created_ts FROM research_pdf_cache WHERE project_id=? ORDER BY created_ts DESC LIMIT 100")
    .bind(projectId).all();
  return json({ pdfs: (rows.results || []).map((r) => ({ id: r.id, doi: r.doi, filename: r.filename, sizeBytes: r.size_bytes, source: r.source, createdTs: r.created_ts })) }, 200, { "x-request-id": requestId });
}

export async function scibotDoiSearch(ctx, projectId, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project not found", requestId);
  const q = body && typeof body.q === "string" ? body.q.trim() : "";
  if (!q || q.length > 4000) return err(400, "invalid_body", "q must be 1-4000 characters", requestId);
  const hits = await scibotSearch(q, env);
  /* Attach DOIs: open the top answer pages (at most 3) and pull their first reference each. */
  for (const h of hits.slice(0, 3)) {
    try {
      const res = await fetchTimeout(h.url, 15000, { headers: { "user-agent": UA } });
      if (!res.ok) continue;
      const refs = refsFromAnswer((await res.text()).slice(0, 2000000));
      if (refs.length) h.doi = refs[0].doi;
    } catch (e) { /* stay doi-less */ }
  }
  return json({ results: hits.slice(0, 30) }, 200, { "x-request-id": requestId });
}
