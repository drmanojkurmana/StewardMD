/* PrepNucleus Arena: pure helpers shared by the Pages route (functions/api/prep/arena/[[path]].js) and the battle
 * Worker (prep-arena-worker/). Plan: vault/plans/PrepNucleus-Arena.md.
 *
 * No Workers runtime here: identity (uid hash, display name), the exam marking schemes (same numbers as MOCKS in
 * prep.js), Elo, the IST event schedule, and the seeded draw from the screened bank. The bank loader takes any
 * object with an R2-style get(), so node tests pass a Map.
 */
import { sha256Hex, mulberry32, seedFrom } from "./_prep-core.js";
import ASSESS from "../prep-assess.js";

export const EXAMS = ["neet-pg", "neet-ss", "usmle", "fmge"];
const NEET_SS_SUBJECTS = ["ss-general-medicine", "ss-cardiology", "ss-neurology", "ss-nephrology", "ss-gastroenterology", "ss-hepatology", "ss-endocrinology", "ss-haematology", "ss-medical-oncology", "ss-rheumatology-immunology", "ss-pulmonology", "ss-infectious-diseases", "ss-critical-care", "ss-biostatistics", "ss-radiology"];
const USMLE_SUBJECTS = ["anatomy", "physiology", "biochemistry", "pathology", "pharmacology", "microbiology", "medicine", "surgery", "obstetrics-gynaecology", "paediatrics", "psychiatry"];
const PG_ONLY = ["forensic-medicine", "community-medicine", "ophthalmology", "ent", "orthopaedics", "dermatology", "anaesthesia", "radiology"];
// Subjects per exam, from prep/taxonomy.json (`ex` tags). Keep in step with the taxonomy.
export const SUBJECTS = { "neet-pg": USMLE_SUBJECTS.concat(PG_ONLY), "usmle": USMLE_SUBJECTS, "neet-ss": NEET_SS_SUBJECTS, "fmge": USMLE_SUBJECTS.concat(PG_ONLY) };

// Marking schemes, read from the versioned exam profiles (prep/assess/profiles via prep-assess.js schemes()), the same
// source as prep.js MOCKS: { "neet-pg": +4/-1, "ini-cet": +1/-1/3, "neet-ss": +4/-1, "usmle": +1/0 }. An event uses its
// exam's first pattern (INI-CET is a pattern of the neet-pg exam tab; its scheme is here for parity and tests).
export const SCHEMES = ASSESS.schemes();
export function schemeFor(exam) {
  if (SCHEMES[exam]) return SCHEMES[exam];
  const p = ASSESS.profile(exam);
  if (p && p.scoring) return { plus: p.scoring.correct, minus: -p.scoring.incorrect || 0 };
  return { plus: 1, minus: 0 };
}

/* ---------- identity ---------- */
export function uidHash(uid) { return sha256Hex(String(uid)).slice(0, 24); }
// Firebase `name` claim, control characters out, trimmed to 40; never the email. Escaped by the client on render.
export function displayName(claims, uidh) {
  const n = String((claims && claims.name) || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return n && n.indexOf("@") < 0 ? n : "Doctor " + String(uidh || "").slice(-4);
}

/* ---------- marking ---------- */
/* items: [{id, a}], ans: {itemId: optionIndex}. Unknown ids and non 0..3 values count as blank.
 * Same arithmetic as scoreMock in prep.js: marks rounded to 2 decimals. */
export function markEntry(items, ans, scheme) {
  const r = { right: 0, wrong: 0, blank: 0, score: 0 };
  const a = ans && typeof ans === "object" ? ans : {};
  for (const it of items) {
    const k = Object.prototype.hasOwnProperty.call(a, it.id) ? a[it.id] : -1;
    if (!Number.isInteger(k) || k < 0 || k > 3) r.blank++;
    else if (k === it.a) r.right++;
    else r.wrong++;
  }
  r.score = Math.round((r.right * scheme.plus - r.wrong * scheme.minus) * 100) / 100;
  return r;
}

/* ---------- Elo ---------- */
export const ELO_K = 24;
/* sa = 1 win, 0.5 draw, 0 loss for player A. Returns [newA, newB], integers, zero-sum up to rounding. */
export function elo(ra, rb, sa, k = ELO_K) {
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const d = Math.round(k * (sa - ea));
  return [ra + d, rb - d];
}

/* ---------- schedule (IST, UTC+5:30, no DST) ---------- */
const IST = 5.5 * 3600e3, DAY = 86400e3;
export const EVENT_GRACE_MS = 60e3;
const ymdOf = (t) => new Date(t + IST).toISOString().slice(0, 10).replace(/-/g, "");
const istAt = (ymd, h, m) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8), h, m) - IST;
export const EVENT_ID_RE = /^(daily|weekly)-(neet-pg|neet-ss|usmle|fmge)-(\d{8})$/;

/* The Daily (owner 2026-12-13): from DAILY_V2_FROM the daily is open to every signed-in student from 19:00 to 23:00
 * IST; each entry still has its own 20 min clock. Earlier ids keep the old 20:00-20:20 sprint, so stored rows and their
 * boards do not move. */
export const DAILY_V2_FROM = "20261214";
export const DAILY_OPEN_H = 19, DAILY_CLOSE_H = 23;
export const dailyV2 = (ymd) => String(ymd) >= DAILY_V2_FROM;

/* The event with this id, or null. Daily 20:00-20:20 IST (19:00-23:00 from DAILY_V2_FROM), 20 Q, 20 min; weekly Sunday 11:00-14:00 IST (longer window for FMGE),
 * matching exam format: NEET-SS 150 Q / 150 min in 3 locked sections (50 Q / 50 min), FMGE 300 Q / 300 min in 2 parts
 * x 3 sections (50 Q / 50 min), NEET-PG 100 Q / 120 min, USMLE 100 Q / 120 min. Deterministic: the same id always gives the same row. */
export function eventFromId(id) {
  const m = EVENT_ID_RE.exec(String(id || ""));
  if (!m) return null;
  const [, kind, exam, ymd] = m, start = kind === "daily" ? istAt(ymd, dailyV2(ymd) ? DAILY_OPEN_H : 20, 0) : istAt(ymd, 11, 0);
  if (!Number.isFinite(start) || ymdOf(start) !== ymd) return null;               // 20261332 and friends
  if (kind === "weekly" && new Date(start + IST).getUTCDay() !== 0) return null;   // Sundays only
  if (kind === "daily") {
    const end = dailyV2(ymd) ? istAt(ymd, DAILY_CLOSE_H, 0) : start + 20 * 60e3;
    return { id, kind, exam, starts_at: start, ends_at: end, n: 20, secs: 1200, seed: "v1:" + id };
  }
  if (exam === "neet-ss") {
    const sections = [
      { id: "A", label: "Section A", n: 50, sec: 3000, from: 0, to: 50 },
      { id: "B", label: "Section B", n: 50, sec: 3000, from: 50, to: 100 },
      { id: "C", label: "Section C", n: 50, sec: 3000, from: 100, to: 150 },
    ];
    return { id, kind, exam, starts_at: start, ends_at: start + Math.max(3 * 3600e3, 9000 * 1000 + 3600e3), n: 150, secs: 9000, seed: "v1:" + id, sections };
  }
  if (exam === "fmge") {
    const sections = [
      { id: "1A", label: "Part 1, section A", n: 50, sec: 3000, from: 0, to: 50, part: 1 },
      { id: "1B", label: "Part 1, section B", n: 50, sec: 3000, from: 50, to: 100, part: 1 },
      { id: "1C", label: "Part 1, section C", n: 50, sec: 3000, from: 100, to: 150, part: 1 },
      { id: "2A", label: "Part 2, section A", n: 50, sec: 3000, from: 150, to: 200, part: 2 },
      { id: "2B", label: "Part 2, section B", n: 50, sec: 3000, from: 200, to: 250, part: 2 },
      { id: "2C", label: "Part 2, section C", n: 50, sec: 3000, from: 250, to: 300, part: 2 },
    ];
    return { id, kind, exam, starts_at: start, ends_at: start + Math.max(3 * 3600e3, 18000 * 1000 + 3600e3), n: 300, secs: 18000, seed: "v1:" + id, sections };
  }
  return { id, kind, exam, starts_at: start, ends_at: start + 3 * 3600e3, n: 100, secs: 7200, seed: "v1:" + id };
}
/* Per kind: `current` = the latest event that has started (open or closed), `next` = the first not yet started. */
export function scheduleFor(exam, now) {
  const today = ymdOf(now), out = [];
  for (const kind of ["daily", "weekly"]) {
    const step = kind === "daily" ? 1 : 7;
    let d = istAt(today, 12, 0);
    if (kind === "weekly") d -= new Date(d + IST).getUTCDay() * DAY;   // this week's Sunday
    let cur = eventFromId(`${kind}-${exam}-${ymdOf(d)}`);
    if (cur.starts_at > now) { d -= step * DAY; cur = eventFromId(`${kind}-${exam}-${ymdOf(d)}`); }
    out.push({ role: "current", ...cur }, { role: "next", ...eventFromId(`${kind}-${exam}-${ymdOf(d + step * DAY)}`) });
  }
  return out;
}
/* The Daily's answers as stored: one pick per drawn item in draw order, -1 for blank. ans is { itemId: optionIndex }. */
export function picksOf(items, ans) {
  return items.map((it) => { const k = ans && Object.prototype.hasOwnProperty.call(ans, it.id) ? ans[it.id] : -1; return Number.isInteger(k) && k >= 0 && k < it.o.length ? k : -1; });
}
/* After the close: rows = [{ score, ms, picks: [..] | null }] of every submitted entry; mine = the caller's { score, ms }
 * or null. -> { takers, mean, me: { rank, pct } | null, missed: [{ i, right, of }] } where pct = the share of the other
 * takers the caller beat (ties to the faster entry), and missed = the 3 items fewest got right (blank counts as wrong). */
export function dailyResult(rows, items, mine) {
  const takers = rows.length;
  const mean = takers ? Math.round(rows.reduce((a, r) => a + (Number(r.score) || 0), 0) / takers * 10) / 10 : 0;
  let me = null;
  if (mine) {
    let better = 0, worse = 0;
    for (const r of rows) {
      if (r.score > mine.score || (r.score === mine.score && r.ms < mine.ms)) better++;
      else if (r.score < mine.score || (r.score === mine.score && r.ms > mine.ms)) worse++;
    }
    me = { rank: better + 1, pct: takers > 1 ? Math.round(100 * worse / (takers - 1)) : 100 };
  }
  const right = items.map(() => 0); let counted = 0;
  for (const r of rows) {
    if (!Array.isArray(r.picks) || r.picks.length !== items.length) continue;
    counted++;
    r.picks.forEach((k, i) => { if (k === items[i].a) right[i]++; });
  }
  const missed = counted ? items.map((it, i) => ({ i, right: right[i], of: counted })).sort((a, b) => a.right - b.right || a.i - b.i).slice(0, 3) : [];
  return { takers, mean, me, missed };
}
// The last moment a submit counts: the entry's own clock or the window, whichever ends first, plus 60 s grace.
export function submitDeadline(ev, startedAt) { return Math.min(startedAt + ev.secs * 1000, ev.ends_at) + EVENT_GRACE_MS; }

/* ---------- the screened bank ---------- */
const _cache = new Map();
/* bank(r2) -> { index(subject), module(subject, file) } over R2 keys prep-bank/<ver>/...; files are immutable within a
 * version, so they are cached per isolate (bounded). Missing or broken files read as null.
 * Reads v5 by default (v16 for ss-radiology) with fallback to v1 for test harnesses and backward compatibility. */
export function bankFrom(r2, defaultVer = "v5") {
  // One R2 object by its full key, parsed and cached for the isolate (versioned and overlay files never change in place).
  const readKey = async (key) => {
    if (_cache.has(key)) return _cache.get(key);
    let v = null;
    try { const o = r2 && (await r2.get(key)); v = o ? JSON.parse(await (o.text ? o.text() : new Response(o.body).text())) : null; } catch (e) { v = null; }
    if (v) { if (_cache.size > CACHE_MAX) _cache.clear(); _cache.set(key, v); }
    return v;
  };
  const read = async (subject, path) => {
    const prefVer = subject === "ss-radiology" ? "v16" : defaultVer;
    const cacheKey = `${prefVer}:${subject}/${path}`;
    if (_cache.has(cacheKey)) return _cache.get(cacheKey);
    let v = null;
    try {
      let o = r2 && (await r2.get(`prep-bank/${prefVer}/${subject}/${path}`));
      if (!o && prefVer !== "v1") {
        o = r2 && (await r2.get(`prep-bank/v1/${subject}/${path}`));
      }
      v = o ? JSON.parse(await (o.text ? o.text() : new Response(o.body).text())) : null;
    } catch (e) { v = null; }
    if (v) { if (_cache.size > CACHE_MAX) _cache.clear(); _cache.set(cacheKey, v); }
    return v;
  };
  // The exam's prebuilt arena pool (tools/prep-arena-pool.mjs): questions from the overlays too, for subjects whose
  // questions live only there. prep-bank/arena/pool-<exam>.json; null when it has not been built.
  const pool = async (exam) => {
    if (!/^[a-z0-9-]{2,20}$/.test(String(exam))) return null;
    const ck = "pool:" + exam;
    if (_cache.has(ck)) return _cache.get(ck);
    let v = null;
    try { const o = r2 && (await r2.get(`prep-bank/arena/pool-${exam}.json`)); v = o ? JSON.parse(await (o.text ? o.text() : new Response(o.body).text())) : null; } catch (e) { v = null; }
    if (v) { if (_cache.size > CACHE_MAX) _cache.clear(); _cache.set(ck, v); }
    return v;
  };
  // A QBank overlay file, the extra questions a module shows in the app (prep.js loadOverlay): prep-bank/overlay/<set>/<subject>/<module>.json.
  const overlay = (set, sid, mid) => (OV_SET_RE.test(String(set)) && OV_SID_RE.test(String(sid)) && OV_MID_RE.test(String(mid)) ? readKey(`prep-bank/overlay/${set}/${sid}/${mid}.json`) : Promise.resolve(null));
  /* The MaiK overlay manifest's counts ({ set: { subject: { module: n } } }), the waves published after the app's
   * overlay-counts.json was built (prep.js loadMaikManifest): pointer overlay/maik/index.json (re-read every 5 minutes,
   * its cache time) -> manifest-<hash>.json (immutable). {} when there is none. */
  const maikCounts = async () => {
    if (_maik && Date.now() - _maik.at < 300e3) return _maik.counts;
    let counts = {};
    try {
      const o = r2 && (await r2.get("prep-bank/overlay/maik/index.json"));
      const ptr = o ? JSON.parse(await (o.text ? o.text() : new Response(o.body).text())) : null;
      if (ptr && /^manifest-[0-9a-f]{8,16}\.json$/.test(String(ptr.manifest || ""))) {
        const m = await readKey("prep-bank/overlay/maik/" + ptr.manifest);
        if (m && m.counts && typeof m.counts === "object") counts = m.counts;
      } else if (ptr && ptr.counts && typeof ptr.counts === "object") counts = ptr.counts;
    } catch (e) { counts = (_maik && _maik.counts) || {}; }
    _maik = { at: Date.now(), counts };
    return counts;
  };
  return { index: (s) => read(s, "index.json"), module: (s, file) => (/^mcq\/[a-z0-9-]{2,80}\.json$/.test(file) ? read(s, file) : Promise.resolve(null)), pool, overlay, maikCounts };
}
// Module files can be large (a few hundred KB with explanations); a Durable Object keeps this cache for hours, so it stays small.
const CACHE_MAX = 240;
let _maik = null;
const OV_SET_RE = /^[a-z0-9]{2,24}$/, OV_SID_RE = /^[a-z0-9-]{2,60}$/, OV_MID_RE = /^[a-z0-9-]{2,80}$/;

/* ---------- the QBank (owner 2026-12-16: "Use qbank questions in 1vs1 battle") ----------
 * A QBank module in the app is its bank file plus the overlay files the subject lists (prep.js loadModuleSingle:
 * mergeOverlay, first id wins), with the owner's corrections on top (/api/prep/fix). qbankCounts merges the app's
 * overlay-counts.json "sets" with the MaiK manifest counts the same way the app does (a manifest set replaces the
 * file's copy of that set), so the battle reads exactly the files the QBank reads. */
export function qbankCounts(base, extra) {
  const out = {};
  for (const src of [base, extra]) if (src && typeof src === "object") for (const set of Object.keys(src)) if (src[set] && typeof src[set] === "object") out[set] = src[set];
  return out;
}
// ovSetsFor(ovc, sid, mid) -> [[set, n]] of the overlay sets that add questions to this module, in a stable order.
export function ovSetsFor(ovc, sid, mid) {
  const out = [];
  for (const set of Object.keys(ovc || {}).sort()) { const n = Number(ovc[set] && ovc[set][sid] && ovc[set][sid][mid]) || 0; if (n > 0) out.push([set, n]); }
  return out;
}
/* A correction from the Review Desk, on a copy (cached files are shared). Same rules as applyQuestionFix in
 * functions/_prepfix.js and applyFix in prep.js (kept in step by test/prep-arena-qbank.test.mjs). */
export function withFix(it, fx) {
  if (!it || !fx) return it;
  const c = { ...it };
  if (fx.q != null) c.q = fx.q;
  if (fx.o) { c.o = fx.o.slice(); c.a = fx.a; c.r = null; c.x = null; }
  else if (fx.a != null) { c.a = fx.a; c.r = null; c.x = null; }
  if (fx.exp != null) { c.exp = fx.exp; c.r = null; c.x = null; }
  if (fx.kp != null) c.kp = fx.kp;
  if (fx.img) { c.img = fx.img.slice(); c.imgPlace = fx.imgPlace === "exp" ? "exp" : "stem"; }
  c._fx = fx.ts || 1;
  return c;
}
// A battle shows the stem and options only, so a question that carries a picture (stem or explanation) is left out.
const textOnly = (it) => !ASSESS.hasImage(it) && !(it.x && it.x.img);
// needsImage: a stem pointing at a picture the item does not carry can never be answered (owner 2026-11-19); the app
// flags these img-missing on load, but bank and pool items reach the server unflagged.
const usable = (it) => !!it && !(it.flags && it.flags.length) && Array.isArray(it.o) && it.o.length === 4 && Number.isInteger(it.a) && it.a >= 0 && it.a < 4 && typeof it.id === "string" && !ASSESS.needsImage(it);
// prep.js poolFor: flagged items out; for USMLE, vignettes when a module has at least 5.
function poolFor(items, exam) {
  const ok = (items || []).filter(usable);
  if (exam === "usmle") { const v = ok.filter((it) => it.ex && it.ex.indexOf("usmle") >= 0); if (v.length >= 5) return v; }
  return ok;
}
const countFor = (t, exam) => (exam === "usmle" && t.usmle >= 5 ? t.usmle : t.count || 0);
function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }

/* Topic-diverse selection (owner 2026-10-13): server-side port of the prep.js rule (that file is ES5 browser code,
 * not importable here). Concept key: answer head + 2-3 rarest stem words (same stopwords as the client);
 * deterministic from the passed rnd. Kept in step with prep.js DIV_STOP/conceptKeyOf by test/prep-arena-server.test.mjs. */
const DIV_STOP = new Set(("a an the and or of to in on for with without from into by at as is are was were be been has have had can may should would could not all any each such more most one two also than then that this these those which what when where who how why but its his her their they them she you your patient patients following among between during after before over under common commonly cause causes caused due associated present presents presented presentation diagnosis diagnosed treatment management clinical acute chronic disease condition syndrome seen shows shown used use given year years old day days case question best").split(" "));
function divNorm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/ +/g, " ").replace(/^ | $/g, ""); }
function divTokensOf(it) {
  const o = it && it.o;
  let ans = "";
  if (o && Number.isInteger(it.a) && it.a >= 0 && it.a < o.length) {
    const head = [];
    for (const w of divNorm(o[it.a]).split(" ")) {
      if (head.length >= 2) break;
      if ((w.length >= 3 && !DIV_STOP.has(w) && /[a-z]/.test(w)) || (/^[0-9]+$/.test(w) && w.length >= 2)) head.push(w);
    }
    ans = head.join(" ");
  }
  const words = [];
  for (const w of divNorm(it && it.q).split(" ")) {
    if (w.length >= 3 && !DIV_STOP.has(w) && /[a-z]/.test(w) && !/^[0-9]+$/.test(w) && words.indexOf(w) < 0) words.push(w);
  }
  return { ans, words };
}
function divKeys(items) {
  const df = new Map();
  const toks = items.map((it) => { const t = divTokensOf(it); for (const w of t.words) df.set(w, (df.get(w) || 0) + 1); return t; });
  return toks.map((t) => "t:" + (t.ans || "?") + "|" + t.words.slice().sort((a, b) => (df.get(a) - df.get(b)) || (a < b ? -1 : 1)).slice(0, 3).join("+"));
}
// diverseOrder(items, rnd): same items, consecutive items rarely sharing a concept (greedy largest-non-last + rnd).
function diverseOrder(items, rnd) {
  if (items.length < 3) return items.slice();
  const ks = divKeys(items), groups = new Map();
  items.forEach((it, i) => { if (!groups.has(ks[i])) groups.set(ks[i], { k: ks[i], q: [], r: rnd() }); groups.get(ks[i]).q.push(it); });
  const order = [...groups.values()];
  for (const g of order) shuffle(g.q, rnd);
  const out = [];
  let last = null;
  while (out.length < items.length) {
    let best = null;
    for (const g of order) {
      if (!g.q.length || g.k === last) continue;
      if (!best || g.q.length > best.q.length || (g.q.length === best.q.length && g.r < best.r)) best = g;
    }
    if (!best) for (const g of order) if (g.q.length) { best = g; break; }
    if (!best) break;
    out.push(best.q.pop()); last = best.k;
  }
  return out;
}

/* expOf(it) -> the item's stored explanation, trimmed for a battle room ({ exp, x, r, kp }, only the fields it has), or
 * undefined. Sent only in the round's "r" message (after the round closes), so Revenge shows it under the answer
 * instead of "No explanation is stored". Capped so a room's storage stays small (7 items). */
const cut = (v, n) => String(v == null ? "" : v).slice(0, n);
export function expOf(it) {
  if (!it) return undefined;
  const e = {};
  if (it.exp && String(it.exp).trim()) e.exp = cut(it.exp, 4000);
  if (it.x && typeof it.x === "object" && typeof it.x.key === "string" && it.x.key.trim()) {
    const x = { key: cut(it.x.key, 1500) };
    if (it.x.notes) x.notes = cut(it.x.notes, 4000);
    if (it.x.pearl) x.pearl = cut(it.x.pearl, 600);
    if (it.x.others && typeof it.x.others === "object") { x.others = {}; for (const k of Object.keys(it.x.others).slice(0, 6)) x.others[k] = cut(it.x.others[k], 800); }
    e.x = x;
  }
  if (Array.isArray(it.r) && it.r.length === (it.o || []).length) e.r = it.r.map((v) => cut(v, 800));
  if (it.kp && String(it.kp).trim()) e.kp = cut(it.kp, 600);
  return Object.keys(e).length ? e : undefined;
}

/* drawItems(bank, exam, n, seed) -> [{id, q, o, a, s, m}], at most n, deterministic for a seed and bank version.
 * Spread like MOCKS: every subject with questions gets one (subjects in seeded order, so a short draw does not always
 * favour the same subjects), the rest in proportion to question counts; inside a subject, up to half as many modules
 * as slots, items round-robin across them, each module pool concept-ordered and the final set interleaved so Arena
 * sets cover the topic map. Flagged (disputed key) items never appear.
 * opts { qbank: true, ovc, fixes }: draw from the QBank as the app shows it (Arena battles, owner 2026-12-16): modules
 * count and read their overlay files too (ovc from qbankCounts), fixes(moduleId) -> { q: { itemId: fix } } applies the
 * owner's corrections, and questions that carry a picture stay out. Without opts the draw is the bank files alone
 * (daily sprints and grand tests, unchanged). */
export async function drawItems(bank, exam, n, seed, opts) {
  const qb = !!(opts && opts.qbank), ovc = (qb && opts.ovc) || {}, fixes = (qb && opts.fixes) || null;
  const rnd = mulberry32(seedFrom(String(seed)));
  const subs = [];
  for (const s of SUBJECTS[exam] || []) {
    const ix = await bank.index(s);
    let mods;
    if (!qb) mods = ((ix && ix.topics) || []).filter((t) => countFor(t, exam) > 0 && t.file).map((t) => ({ id: t.id, file: t.file, ov: [], n: countFor(t, exam) }));
    else {
      // QBank: every module row the subject shows, counted as the app counts it (bank questions plus overlay questions).
      mods = [];
      for (const t of (ix && ix.topics) || []) {
        if (!t || !OV_MID_RE.test(String(t.id || ""))) continue;
        const bn = t.file ? countFor(t, exam) : 0, ov = ovSetsFor(ovc, s, t.id), on = ov.reduce((a, x) => a + x[1], 0);
        if (bn + on > 0) mods.push({ id: t.id, file: bn > 0 ? t.file : null, ov: ov.map((x) => x[0]), n: bn + on });
      }
    }
    const total = mods.reduce((a, t) => a + t.n, 0);
    if (total) subs.push({ s, mods, total });
  }
  shuffle(subs, rnd);
  const all = subs.reduce((a, x) => a + x.total, 0);
  let left = n;
  subs.forEach((x) => { x.k = left > 0 ? 1 : 0; left -= x.k; });
  const spare = left;
  subs.forEach((x) => { const add = Math.min(Math.floor(spare * x.total / all), left); x.k += add; left -= add; });
  for (let i = 0; left > 0 && subs.length; i = (i + 1) % subs.length) { subs[i].k++; left--; }   // rounding leftovers
  const out = [], seen = new Set();
  for (const x of subs) {
    if (!x.k) continue;
    const mods = shuffle(x.mods.slice(), rnd).slice(0, Math.max(1, Math.ceil(x.k / 2)));
    const pools = [];
    for (const t of mods) { const p = diverseOrder(await moduleItems(bank, x.s, t, exam, qb, fixes), rnd); if (p.length) pools.push({ m: t.id, p }); }
    for (let got = 0, j = 0, dry = 0; got < x.k && pools.length && dry < pools.length; j = (j + 1) % pools.length) {
      const pl = pools[j], it = pl.p.shift();
      if (!it) { dry++; continue; }
      dry = 0;
      if (seen.has(it.id)) continue;
      seen.add(it.id); got++;
      out.push({ id: it.id, q: String(it.q || ""), o: it.o.map(String), a: it.a, s: x.s, m: pl.m, e: expOf(it) });
    }
  }
  return diverseOrder(out, rnd);
}

/* moduleItems -> the module's usable questions. Bank draw: its bank file. QBank draw: the bank file and its overlay files
 * merged like the app (first id wins), the owner's corrections applied, text-only questions kept. */
async function moduleItems(bank, sid, t, exam, qb, fixes) {
  if (!qb) { const f = await bank.module(sid, t.file); return poolFor(f && f.items, exam); }
  const lists = [];
  if (t.file) { const f = await bank.module(sid, t.file); lists.push((f && f.items) || []); }
  for (const set of t.ov) { const f = bank.overlay ? await bank.overlay(set, sid, t.id) : null; lists.push((f && f.items) || []); }
  const seen = new Set();
  let items = [];
  for (const l of lists) for (const it of l) if (it && typeof it.id === "string" && !seen.has(it.id)) { seen.add(it.id); items.push(it); }
  let fx = null;
  if (fixes) { try { fx = await fixes(t.id); } catch (e) { fx = null; } }
  if (fx && fx.q) items = items.map((it) => (fx.q[it.id] ? withFix(it, fx.q[it.id]) : it));
  return poolFor(items, exam).filter(textOnly);
}

/* drawFromPool(bank, exam, n, seed) -> n questions from the exam's prebuilt pool, spread across its subjects, in a
 * seeded order; [] when there is no pool or it holds fewer than n usable questions. Items are { id, q, o, a, s, m }. */
export async function drawFromPool(bank, exam, n, seed) {
  const pool = bank && bank.pool ? await bank.pool(exam) : null;
  const items = pool && Array.isArray(pool.items) ? pool.items.filter((it) => it && it.q && Array.isArray(it.o) && it.o.length === 4 && Number.isInteger(it.a) && it.a >= 0 && it.a < 4 && !ASSESS.needsImage(it)) : [];
  if (items.length < n) return [];
  const rnd = mulberry32(seedFrom("pool:" + String(seed)));
  const bySubject = new Map();
  for (const it of items) { if (!bySubject.has(it.s)) bySubject.set(it.s, []); bySubject.get(it.s).push(it); }
  const subjects = shuffle([...bySubject.keys()], rnd);
  for (const k of subjects) shuffle(bySubject.get(k), rnd);
  const out = [], seen = new Set();
  for (let round = 0; out.length < n && round < n * 4; round++) {
    const k = subjects[round % subjects.length], q = bySubject.get(k);
    while (q.length) { const it = q.shift(); if (!seen.has(it.id)) { seen.add(it.id); out.push({ id: it.id, q: String(it.q), o: it.o.map(String), a: it.a, s: it.s, m: it.m, e: expOf(it) }); break; } }
    if (subjects.every((x) => !bySubject.get(x).length)) break;
  }
  return out.length >= n ? out.slice(0, n) : [];
}
