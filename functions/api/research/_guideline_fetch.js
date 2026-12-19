/* StewardMD - ResearchMD server-side journal guideline fetch helper.
 * SSRF-safe HTTPS fetch returning plain text + SHA-256 + honest HTTP status.
 * Never fabricates 200 on 403/JS walls; guides user straight to manual paste/upload.
 */

const BLOCKED_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1?\]?|172\.(1[6-9]|2\d|3[01])\.)/i;
const MAX_BYTES = 600 * 1024;

function isSafeHttpsUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = (u.hostname || "").toLowerCase();
  if (!host || host.endsWith(".local") || host.endsWith(".internal") || BLOCKED_HOST_RE.test(host)) {
    return null;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  return u;
}

export function stripHtmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractGuidelineLimits(text) {
  const t = String(text || "");
  const out = {
    maxAbstractWords: null,
    maxMainWords: null,
    maxReferences: null,
    maxTables: null,
    maxFigures: null,
    referenceStyle: "",
    foundFields: []
  };
  const pickNum = (patterns) => {
    for (const re of patterns) {
      const m = re.exec(t);
      if (m && m[1]) {
        const n = parseInt(String(m[1]).replace(/,/g, ""), 10);
        if (Number.isFinite(n) && n > 0 && n < 100000) return n;
      }
    }
    return null;
  };
  const abs = pickNum([
    /abstract[^.\n]{0,60}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{2,4})\s*words/i,
    /([\d,]{2,4})\s*(?:-|\s)?word\s+(?:structured\s+)?abstract/i,
    /abstract\s*[:\-]\s*([\d,]{2,4})\s*words/i
  ]);
  if (abs && abs >= 50 && abs <= 1500) { out.maxAbstractWords = abs; out.foundFields.push("maxAbstractWords"); }

  const main = pickNum([
    /(?:main\s+text|manuscript|body(?:\s+text)?|article\s+text|text(?:\s+count)?)[^.\n]{0,60}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{3,6})\s*words/i,
    /word\s+count[^.\n]{0,40}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{3,6})/i,
    /([\d,]{3,6})\s*words\s+(?:excluding|maximum|max\.?)/i
  ]);
  if (main && main >= 250 && main <= 80000) { out.maxMainWords = main; out.foundFields.push("maxMainWords"); }

  const refs = pickNum([
    /(?:references|citations)[^.\n]{0,50}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{1,4})/i,
    /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*([\d,]{1,4})\s*references/i
  ]);
  if (refs && refs >= 5 && refs <= 1000) { out.maxReferences = refs; out.foundFields.push("maxReferences"); }

  const tbl = pickNum([
    /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*(\d{1,2})\s*tables/i,
    /tables[^.\n]{0,30}?(?:limit|max(?:imum)?|up\s+to)\s*(\d{1,2})/i
  ]);
  if (tbl && tbl >= 1 && tbl <= 50) { out.maxTables = tbl; out.foundFields.push("maxTables"); }

  const fig = pickNum([
    /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*(\d{1,2})\s*figures/i,
    /tables\s+(?:and|or)\s+(\d{1,2})\s*figures/i,
    /figures[^.\n]{0,30}?(?:limit|max(?:imum)?|up\s+to)\s*(\d{1,2})/i
  ]);
  if (fig && fig >= 1 && fig <= 50) { out.maxFigures = fig; out.foundFields.push("maxFigures"); }

  if (/\bvancouver\b/i.test(t)) { out.referenceStyle = "vancouver"; out.foundFields.push("referenceStyle"); }
  else if (/\bama\s+style\b|\bama\s+manual\b|\bamerican medical association\b/i.test(t)) { out.referenceStyle = "ama"; out.foundFields.push("referenceStyle"); }
  else if (/\bharvard\b/i.test(t)) { out.referenceStyle = "harvard"; out.foundFields.push("referenceStyle"); }
  else if (/\bapa\s*(?:7|6|style)\b/i.test(t)) { out.referenceStyle = "apa"; out.foundFields.push("referenceStyle"); }

  return out;
}

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(String(str || ""));
  const dig = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function fetchGuidelineRoute(ctx, body) {
  const apiJson = (ctx && ctx.api && ctx.api.json) || ((obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { "content-type": "application/json" } }));
  const apiErr = (ctx && ctx.api && ctx.api.err) || ((status, code, msg) => apiJson({ error: { code, message: msg } }, status));
  const rawUrl = String((body && body.url) || "").trim();
  const safe = isSafeHttpsUrl(rawUrl);
  if (!safe) {
    return apiErr(400, "invalid_guideline_url", "Enter a valid public https:// journal or university guidelines link.");
  }
  const fetchedAt = new Date().toISOString();
  const fetchFn = (ctx && ctx.fetchImpl) || fetch;
  try {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    let res;
    try {
      res = await fetchFn(safe.toString(), {
        method: "GET",
        redirect: "follow",
        headers: {
          "Accept": "text/html,text/plain;q=0.9,*/*;q=0.5",
          "User-Agent": "StewardMD-ResearchMD-GuidelineChecker/1.0 (+https://stewardmd.in)"
        },
        signal: ctrl ? ctrl.signal : undefined
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const httpStatus = res.status;
    if (httpStatus === 403 || httpStatus === 401 || httpStatus === 429) {
      return apiJson({
        status: httpStatus === 403 ? "BLOCKED_BY_HTTP_403" : ("BLOCKED_BY_HTTP_" + httpStatus),
        httpStatus,
        sourceUrl: safe.toString(),
        finalDomain: safe.hostname,
        fetchedAt,
        sha256: "",
        plainTextExcerpt: "",
        extractedLimits: { maxAbstractWords: null, maxMainWords: null, maxReferences: null, maxTables: null, maxFigures: null, referenceStyle: "", foundFields: [] },
        note: "This publisher blocked automated reading (HTTP " + httpStatus + "). Open the link in your browser, save the page as PDF or copy the word/table limits paragraph, and paste/upload it below."
      }, 200);
    }
    if (!res.ok) {
      return apiJson({
        status: "FETCH_HTTP_" + httpStatus,
        httpStatus,
        sourceUrl: safe.toString(),
        finalDomain: safe.hostname,
        fetchedAt,
        sha256: "",
        plainTextExcerpt: "",
        extractedLimits: { maxAbstractWords: null, maxMainWords: null, maxReferences: null, maxTables: null, maxFigures: null, referenceStyle: "", foundFields: [] },
        note: "We could not load that page right now. Double-check the URL, or upload the PDF / paste the limits paragraph below."
      }, 200);
    }
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (ctype.includes("application/pdf")) {
      return apiJson({
        status: "PDF_DOWNLOAD_DIRECT",
        httpStatus,
        sourceUrl: safe.toString(),
        finalDomain: safe.hostname,
        fetchedAt,
        sha256: "",
        plainTextExcerpt: "",
        extractedLimits: { maxAbstractWords: null, maxMainWords: null, maxReferences: null, maxTables: null, maxFigures: null, referenceStyle: "", foundFields: [] },
        note: "This link points directly to a PDF. Download it on your phone and tap Upload PDF / HTML / TXT below so we can extract and bind its limits."
      }, 200);
    }
    const rawBuf = await res.arrayBuffer();
    const sliced = rawBuf.byteLength > MAX_BYTES ? rawBuf.slice(0, MAX_BYTES) : rawBuf;
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(sliced);
    const plain = ctype.includes("html") ? stripHtmlToText(decoded) : decoded.trim();
    const excerpt = plain.slice(0, 16000);
    const sha256 = await sha256Hex(excerpt);
    const extractedLimits = extractGuidelineLimits(excerpt);
    const looksLikeJsShell = plain.length < 180 && extractedLimits.foundFields.length === 0;
    return apiJson({
      status: looksLikeJsShell ? "JS_WALL_OR_EMPTY" : "CAPTURED_LIVE_200",
      httpStatus,
      sourceUrl: safe.toString(),
      finalDomain: safe.hostname,
      fetchedAt,
      sha256,
      plainTextExcerpt: excerpt.slice(0, 4000),
      charCount: excerpt.length,
      extractedLimits,
      note: looksLikeJsShell
        ? "This page returned very little readable text (likely requires JavaScript). Open it in your browser and paste or upload the limits paragraph below."
        : (extractedLimits.foundFields.length
          ? "Captured readable text and found " + extractedLimits.foundFields.length + " limit field(s). Check the numbers below, correct anything if needed, and confirm to bind."
          : "Captured readable text, but no numeric word limits were auto-detected. Check or enter the numbers below and confirm to bind.")
    }, 200);
  } catch {
    return apiJson({
      status: "FETCH_NETWORK_ERROR",
      httpStatus: 0,
      sourceUrl: safe.toString(),
      finalDomain: safe.hostname,
      fetchedAt,
      sha256: "",
      plainTextExcerpt: "",
      extractedLimits: { maxAbstractWords: null, maxMainWords: null, maxReferences: null, maxTables: null, maxFigures: null, referenceStyle: "", foundFields: [] },
      note: "Could not reach that journal site right now. Save the guidelines page as PDF or copy the limits paragraph and paste/upload it below."
    }, 200);
  }
}
