/* StewardMD ResearchMD "Read Any Paper" (admin only): SCI-Bot proxy logic.
 *
 * Free SCI-Bot frontend search only (POST /api/qsearch, all languages) plus
 * topic browsing (GET /api/browse-topic). The official SCI-Bot paper API
 * (/api/mcp) needs a paid key and is deliberately NOT used or faked here.
 *
 * This module has no imports so it is unit-testable on its own; the route
 * file (read-any-paper.js) wires in the real owner check (ownerOK from
 * functions/_adminauth.js) and the shared rate limiter
 * (functions/_ratelimit.js). The server is the gate: a non-admin caller
 * gets no data, whatever the client shows.
 */

export const SCIBOT_TOPICS = ["neuro", "bio", "phys", "chem", "earth", "compsci", "eco", "math"];
export const SCIBOT_MAX_RESULTS = 30;
export const SCIBOT_PAGE_SIZE = 32;

const UPSTREAM_TIMEOUT_MS = 12000;
const UPSTREAM_HEADERS = {
  "Origin": "https://sci-bot.ru",
  "Referer": "https://sci-bot.ru/search/all/test",
  "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  "Accept": "application/json"
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  }
});
const fail = (status, code, message) => json({ ok: false, error: { code, message } }, status);
const unavailable = () => fail(502, "unavailable",
  "Paper search is unavailable right now. Check your connection and try again.");

/* Only SCI-Bot links leave this proxy: a relative path or an absolute
 * https://sci-bot.ru URL. Anything else is dropped, never passed through. */
export function scibotUrl(raw, handle) {
  const s = String(raw == null ? "" : raw).trim();
  if (s) {
    if (/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/?#[\]]*$/.test(s) && s.indexOf("//") !== 0) {
      return "https://sci-bot.ru" + s;
    }
    try {
      const u = new URL(s);
      if (u.protocol === "https:" && u.hostname === "sci-bot.ru") return u.toString();
    } catch (e) { /* fall through to handle */ }
    return "";
  }
  const h = String(handle == null ? "" : handle).trim();
  if (/^[A-Za-z0-9][A-Za-z0-9\-._~]*$/.test(h)) return "https://sci-bot.ru/" + h;
  return "";
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function clip(v, n) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
}

export function normalizeSearchResults(data) {
  const rows = data && Array.isArray(data.results) ? data.results : [];
  return rows.slice(0, SCIBOT_MAX_RESULTS).map((r) => ({
    id: clip(r && r.handle, 200),
    title: clip(r && r.question, 500),
    score: numOrNull(r && r.score),
    coverage: numOrNull(r && r.coverage),
    date: clip(r && r.at, 40),
    url: scibotUrl(r && r.url, r && r.handle)
  })).filter((r) => r.title && r.url);
}

export function normalizeBrowseResults(data) {
  const rows = data && (Array.isArray(data.results) ? data.results
    : Array.isArray(data.items) ? data.items : []);
  return rows.slice(0, SCIBOT_PAGE_SIZE).map((r) => ({
    id: clip(r && r.handle, 200),
    title: clip(r && r.question, 500),
    score: null,
    coverage: null,
    date: clip(r && (r.answeredAt || r.at), 40),
    topics: Array.isArray(r && r.topics)
      ? r.topics.map((t) => clip(t, 40)).filter(Boolean).slice(0, 6) : [],
    url: scibotUrl(r && r.url, r && r.handle)
  })).filter((r) => r.title && r.url);
}

/* -> { action, query } | { action, topic, offset } | { error: message } */
export function validateScibotInput(body) {
  if (!body || typeof body !== "object") return { error: "Type a paper topic to search." };
  const action = String(body.action || "search").trim().toLowerCase();
  if (action === "search") {
    const query = clip(body.query, 301);
    if (query.length < 2) return { error: "Type at least a few letters of a paper topic." };
    if (query.length > 300) return { error: "That search is too long. Shorten it and try again." };
    return { action, query };
  }
  if (action === "browse") {
    const topic = String(body.topic || "").trim().toLowerCase();
    if (SCIBOT_TOPICS.indexOf(topic) < 0) return { error: "Pick a topic to browse." };
    let offset = Math.floor(Number(body.offset) || 0);
    if (!Number.isFinite(offset) || offset < 0) offset = 0;
    if (offset > 10000) offset = 10000;
    return { action, topic, offset };
  }
  return { error: "Type a paper topic to search." };
}

async function fetchUpstream(fetchFn, url, init) {
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, UPSTREAM_TIMEOUT_MS) : null;
  try {
    const res = await fetchFn(url, Object.assign({}, init,
      ctrl ? { signal: ctrl.signal } : {}));
    if (!res || !res.ok) return null;
    const data = await res.json().catch(() => null);
    return data && typeof data === "object" ? data : null;
  } catch (e) {
    return null;
  } finally {
    if (tid) clearTimeout(tid);
  }
}

/* deps: { ownerOK(request, env) -> bool, hitLimit?, clientIp?, fetchFn? } */
export function makeScibotHandler(deps) {
  const ownerOK = deps.ownerOK;
  const fetchFn = deps.fetchFn || ((...a) => fetch(...a));
  return async function handleScibot({ request, env, waitUntil }) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    if (request.method !== "POST") {
      return fail(405, "method_not_allowed", "Paper search is unavailable right now. Try again.");
    }
    const isAdmin = await ownerOK(request, env).catch(() => false);
    if (!isAdmin) return fail(401, "admin_only", "This section is for admin only.");

    if (deps.hitLimit) {
      const store = env && (env.MAIK_KV || env.CASES_KV || env.GHIS_KV);
      const id = (deps.clientIp ? deps.clientIp(request) : "") || "admin";
      const rl = await deps.hitLimit(store, "read-any-paper", id, 20, 600, waitUntil)
        .catch(() => ({ ok: true }));
      if (rl && rl.ok === false) {
        return fail(429, "slow_down", "Too many searches just now. Wait a moment and try again.");
      }
    }

    let body = null;
    try { body = await request.json(); } catch (e) { body = null; }
    const input = validateScibotInput(body);
    if (input.error) return fail(400, "invalid_input", input.error);

    if (input.action === "search") {
      const data = await fetchUpstream(fetchFn, "https://sci-bot.ru/api/qsearch", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, UPSTREAM_HEADERS),
        body: JSON.stringify({ query: input.query, langs: null })
      });
      if (!data || data.ok === false) return unavailable();
      return json({ ok: true, action: "search", query: input.query,
        results: normalizeSearchResults(data) });
    }

    const url = "https://sci-bot.ru/api/browse-topic?topic=" +
      encodeURIComponent(input.topic) + "&offset=" + input.offset +
      "&limit=" + SCIBOT_PAGE_SIZE;
    const data = await fetchUpstream(fetchFn, url, {
      method: "GET", headers: Object.assign({}, UPSTREAM_HEADERS)
    });
    if (!data || data.ok === false) return unavailable();
    const results = normalizeBrowseResults(data);
    return json({ ok: true, action: "browse", topic: input.topic,
      offset: input.offset, nextOffset: input.offset + results.length, results });
  };
}
