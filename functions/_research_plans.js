/* ResearchMD plans (owner 2026-12-28). Behind RMD_PLANS_ON=1; off = ResearchMD behaves as before.
 *
 * Who gets ResearchMD:
 *   - Resident Pro (tier pro), Clinician Pro (physicianpro) and ultimate: included.
 *   - Everyone else buys a ResearchMD plan: Starter / Researcher / Publisher (monthly) or the Thesis pass
 *     (once, 12 months). Clinician (physician) is NOT included.
 *
 * Paper credits: a short paper (case report, case series, letter, clinical image) costs 1 credit, an
 * original study 2, a thesis uses the thesis unit. A credit is spent at the FIRST successful AI draft of a
 * project, never at project creation. After that the paper's identity is locked (study design, research
 * question, datasets); words stay editable. Changing the design or question, or swapping a dataset, makes
 * it a new paper. An uploaded thesis is fingerprinted (title words + numbers): a revised version of the
 * same document is free, a different document is a new paper. A paper stays open 12 months. Unused monthly
 * credits carry one month, so a month holds at most 2x the plan's credits.
 *
 * Fixed AI per plan: each plan period adds its MaiK Token allowance to the user's MaiK wallet once
 * (ensurePlanGrant). Every ResearchMD spend path already draws from that wallet, so nothing else changes
 * and nobody is charged for tokens on top of the plan.
 * shortcut: granted tokens sit in the shared MaiK wallet (also spendable in MaiK chat, and unused tokens
 * stay). Move to a research-only pool if the allowance is seen spent outside ResearchMD.
 *
 * State lives in KV `rmd:state:<uid>` (credits used per period, paper locks, preview flag); the plan
 * itself lives on the entitlement record (rmdPlan / rmdPlanExp / rmdPlanStart, rmdThesisExp / rmdThesisStart). */

import { cfgFlag, warmBillingCfg } from "./_billingcfg.js";

const DAY = 24 * 3600 * 1000;
const PERIOD = 30 * DAY;
export const PAPER_OPEN_MS = 365 * DAY;
export const PREVIEW_WORDS = 140;

/* Live overrides from /admin (KV billing:cfg flags, warmed per request; blank = the default here). */
function num(name, d) {
  const v = cfgFlag(null, name);
  const n = +v;
  return v != null && v !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n) : d;
}
export async function warmRmdCfg(env) { try { await warmBillingCfg(kvOf(env)); } catch (e) {} }

/* Prices in paise via the billing price helper P(key, default), so /admin can override like every plan.
 * Paper credits and MaiK Tokens per period: flags RMD_CREDITS_<PLAN> / RMD_MT_<PLAN>. */
export function researchPlanTable(P) {
  P = P || ((k, d) => d);
  return {
    starter: { amount: P("RMD_STARTER_MONTHLY", 39900), months: 1, credits: num("RMD_CREDITS_STARTER", 2), shortOnly: true, mt: num("RMD_MT_STARTER", 150000), label: "Starter" },
    researcher: { amount: P("RMD_RESEARCHER_MONTHLY", 49900), months: 1, credits: num("RMD_CREDITS_RESEARCHER", 2), mt: num("RMD_MT_RESEARCHER", 250000), label: "Researcher" },
    publisher: { amount: P("RMD_PUBLISHER_MONTHLY", 87900), months: 1, credits: num("RMD_CREDITS_PUBLISHER", 10), mt: num("RMD_MT_PUBLISHER", 600000), label: "Publisher" },
    thesis: { amount: P("RMD_THESIS_ONCE", 299900), months: 12, credits: 0, thesis: 1, mt: num("RMD_MT_THESIS", 1000000), once: true, label: "Thesis pass" },
  };
}
/* What Pro tiers include (flags RMD_CREDITS_<TIER> / RMD_MT_<TIER>, tier upper-cased). */
export function includedTable() {
  return {
    pro: { credits: num("RMD_CREDITS_PRO", 2), thesis: 1, mt: num("RMD_MT_PRO", 300000), label: "Resident Pro" },
    physicianpro: { credits: num("RMD_CREDITS_PHYSICIANPRO", 6), thesis: 0, mt: num("RMD_MT_PHYSICIANPRO", 600000), label: "Clinician Pro" },
    ultimate: { credits: num("RMD_CREDITS_ULTIMATE", 6), thesis: 1, mt: num("RMD_MT_ULTIMATE", 600000), label: "Ultimate" },
  };
}
export const INCLUDED = includedTable();   // the defaults; live code reads includedTable()
export const RMD_PRODUCT_RE = /^in\.stewardmd\.rmd\.(starter|researcher|publisher|thesis)$/;
export function rmdPlanFromKey(planKey) {
  const m = /^rmd:([a-z]+)$/.exec(String(planKey || "").trim().toLowerCase());
  return m && researchPlanTable()[m[1]] ? m[1] : null;
}
export function rmdPlanKeyForProduct(productId) {
  const m = RMD_PRODUCT_RE.exec(String(productId || "").toLowerCase());
  return m ? "rmd:" + m[1] : null;
}
/* On/off: the /admin flag RMD_PLANS_ON wins over the env value ("1" = on). Warm first (warmRmdCfg). */
export function rmdPlansOn(env) { return String(cfgFlag(env, "RMD_PLANS_ON") || "") === "1"; }

/* Pure: entitlement patch for a ResearchMD purchase (null when planKey is not one). Extends, never shortens. */
export function rmdPurchasePatch(record, planKey, opts, now) {
  const plan = rmdPlanFromKey(planKey);
  if (!plan) return null;
  now = now || Date.now();
  opts = opts || {};
  const t = researchPlanTable()[plan];
  const days = opts.days != null && +opts.days > 0 ? +opts.days : (t.months || 1) * 30;
  const r = record || {};
  if (plan === "thesis") {
    const exp = +r.rmdThesisExp || 0;
    const live = exp > now;
    return { rmdThesisExp: Math.max(exp, now) + days * DAY, rmdThesisStart: live ? +(r.rmdThesisStart || now) : now };
  }
  const exp = +r.rmdPlanExp || 0;
  const same = exp > now && r.rmdPlan === plan;
  return { rmdPlan: plan, rmdPlanExp: Math.max(same ? exp : 0, now) + days * DAY, rmdPlanStart: same ? +(r.rmdPlanStart || now) : now };
}

const TIERS = ["free", "trainee", "coresident", "pro", "physician", "physicianpro", "ultimate"];
/* Local live-tier read (tests mock _entitlements.js partially, as in _aibudget.js). */
export function liveTier(record, now) {
  const t = String((record && record.tier) || "").toLowerCase();
  if (TIERS.indexOf(t) < 0 || t === "free") return "free";
  const exp = record.tierExp;
  if (exp != null && +exp <= (now || Date.now())) return "free";
  return t;
}

function istMonth(ms) { const d = new Date(ms + 5.5 * 3600 * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
function fmtMonth(n) { return Math.floor(n / 12) + "-" + String((n % 12) + 1).padStart(2, "0"); }

/* Pure: what this account holds right now. claimsPro covers Pro bought before tiers existed (no tier
 * on the record): treated as Resident Pro. */
export function rmdSources(record, now, claimsPro) {
  now = now || Date.now();
  const out = [];
  const table = researchPlanTable();
  const r = record || {};
  if (r.rmdPlan && table[r.rmdPlan] && +r.rmdPlanExp > now) {
    const t = table[r.rmdPlan];
    const start = +r.rmdPlanStart || now;
    const idx = Math.max(0, Math.floor((now - start) / PERIOD));
    const base = "p:" + r.rmdPlan + ":" + start + ":";
    out.push({ id: "plan", plan: r.rmdPlan, label: t.label, credits: t.credits, shortOnly: !!t.shortOnly, thesis: 0, mt: t.mt,
      period: base + idx, prevPeriod: idx > 0 ? base + (idx - 1) : null,
      periodEnd: Math.min(+r.rmdPlanExp, start + (idx + 1) * PERIOD) });
  }
  if (+r.rmdThesisExp > now) {
    const start = +r.rmdThesisStart || now;
    out.push({ id: "thesis", plan: "thesis", label: table.thesis.label, credits: 0, shortOnly: false, thesis: 1, mt: table.thesis.mt,
      period: "t:" + start, prevPeriod: null, periodEnd: +r.rmdThesisExp });
  }
  let tier = liveTier(r, now);
  if (tier === "free" && !r.tier && claimsPro) tier = "pro";
  const included = includedTable();
  if (included[tier]) {
    const inc = included[tier];
    const ym = istMonth(now);
    out.push({ id: "tier", plan: tier, label: inc.label, credits: inc.credits, shortOnly: false, thesis: inc.thesis, mt: inc.mt,
      period: "m:" + tier + ":" + fmtMonth(ym), prevPeriod: "m:" + tier + ":" + fmtMonth(ym - 1),
      thesisPeriod: "tt:" + tier,   // an included tier's thesis unit lasts as long as the tier, not one month
      periodEnd: Date.UTC(Math.floor((ym + 1) / 12), (ym + 1) % 12, 1) - 5.5 * 3600 * 1000 });
  }
  return out;
}

/* Pure: credits a source can spend this period. One month of carry-over, and only from a month the
 * account actually held (state.seen), so a new subscriber does not start with a phantom carry. */
export function creditsLeft(src, state) {
  const used = (state && state.used) || {};
  const seen = (state && state.seen) || {};
  const thisUsed = +used[src.period] || 0;
  const carry = src.prevPeriod && seen[src.prevPeriod] ? Math.min(src.credits, Math.max(0, src.credits - (+used[src.prevPeriod] || 0))) : 0;
  return Math.max(0, src.credits + carry - thisUsed);
}
export function thesisLeft(src, state) {
  if (!src.thesis) return 0;
  const key = src.thesisPeriod || src.period;
  return Math.max(0, src.thesis - (+((state && state.thesisUsed) || {})[key] || 0));
}

const SHORT_RE = /case ?report|case ?series|^case$|letter|image|short communication|vignette/i;
const THESIS_RE = /thesis|dissertation/i;
/* Pure: which unit a project's draft spends. thesis_to_paper is "your thesis as a paper": thesis unit. */
export function paperKind(studyType, task) {
  if (task === "thesis_to_paper") return "thesis";
  const s = String(studyType || "");
  if (THESIS_RE.test(s)) return "thesis";
  if (task === "case_report_draft" || SHORT_RE.test(s)) return "short";
  return "study";
}
export function costOf(kind) { return kind === "short" ? 1 : kind === "study" ? 2 : 0; }
export const DRAFT_TASKS = ["case_report_draft", "manuscript_draft", "manuscript_expand", "thesis_to_paper"];
export const PREVIEW_TASKS = ["case_report_draft", "manuscript_draft", "manuscript_expand"];

/* Pure: pick the source that pays for a new paper of this kind, or null. The one ending soonest first. */
export function pickSource(sources, state, kind) {
  const order = sources.slice().sort((a, b) => (a.periodEnd || 0) - (b.periodEnd || 0));
  for (const s of order) {
    if (kind === "thesis") { if (thesisLeft(s, state) > 0) return s; continue; }
    if (s.shortOnly && kind !== "short") continue;
    if (creditsLeft(s, state) >= costOf(kind)) return s;
  }
  return null;
}

const STOP = ["the", "and", "for", "with", "among", "from", "patients", "study", "this", "that", "was", "were"];
function words(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && STOP.indexOf(w) < 0);
}
function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 1;
  let n = 0; A.forEach((x) => { if (B.has(x)) n++; });
  return n / (A.size + B.size - n);
}
/* Pure: a paper's identity. Datasets lock only once one exists, so adding the first dataset after an early
 * draft is still the same paper; small wording edits to the question (Jaccard >= 0.5) are too. */
export function lockOf(studyType, question, datasetIds) {
  return { design: String(studyType || "").trim().toLowerCase(), q: words(question).slice(0, 40), ds: (datasetIds || []).slice().sort() };
}
export function lockDiff(a, b) {
  if (!a) return null;
  if (a.design && b.design && a.design !== b.design) return "design";
  if (a.q.length && b.q.length && jaccard(a.q, b.q) < 0.5) return "question";
  if (a.ds.length && a.ds.some((id) => b.ds.indexOf(id) < 0)) return "data";
  return null;
}
/* Pure: fingerprint of an uploaded document: opening words and the numbers in the first 6,000 chars
 * (years left out). A revision keeps most of both; a different paper keeps neither. */
export function fingerprint(text) {
  const s = String(text || "").slice(0, 6000);
  const nums = (s.match(/\b\d+(?:\.\d+)?\b/g) || []).filter((n) => n.length > 1 && !/^(19|20)\d\d$/.test(n));
  return { w: Array.from(new Set(words(s.slice(0, 600)))).slice(0, 60), n: Array.from(new Set(nums)).slice(0, 120) };
}
export function sameDocument(a, b) {
  if (!a || !b) return false;
  return jaccard(a.w, b.w) >= 0.5 || (a.n.length >= 8 && jaccard(a.n, b.n) >= 0.4);
}

/* Pure: cut a draft (any JSON shape) to its first `limit` words, keeping keys and order. Returns the cut
 * draft and counts of what is hidden, so the app can blur the rest without ever receiving it. */
export function previewCut(draft, limit) {
  limit = limit || PREVIEW_WORDS;
  let left = limit, total = 0, sections = 0, refs = 0;
  const refRe = /\[\d+(?:[,–-]\s?\d+)*\]/g;
  function cut(v, depth) {
    if (typeof v === "string") {
      const w = v.split(/\s+/).filter(Boolean);
      total += w.length;
      refs += (v.match(refRe) || []).length;
      if (left <= 0) return "";
      const keep = w.slice(0, left);
      left -= keep.length;
      return keep.join(" ") + (keep.length < w.length ? " …" : "");
    }
    if (Array.isArray(v)) return v.map((x) => cut(x, depth + 1));
    if (v && typeof v === "object") {
      const o = {};
      Object.keys(v).forEach((k) => { if (depth <= 1 && v[k] && typeof v[k] !== "number") sections++; o[k] = cut(v[k], depth + 1); });
      return o;
    }
    return v;
  }
  const out = cut(draft, 0);
  return { draft: out, stats: { words: total, shownWords: Math.min(total, limit), sections, references: refs } };
}

/* ---------------- IO ---------------- */
function kvOf(env) { return (env && (env.MAIK_KV || env.CASES_KV || env.GHIS_KV || env.UPDATES_KV)) || null; }
const stateKey = (uid) => "rmd:state:" + uid;
export async function loadState(env, uid) {
  const kv = kvOf(env);
  let s = null;
  try { s = kv ? JSON.parse((await kv.get(stateKey(uid))) || "null") : null; } catch (e) { s = null; }
  return Object.assign({ used: {}, thesisUsed: {}, seen: {}, papers: {}, granted: {}, previewUsed: false }, s || {});
}
export async function saveState(env, uid, s) {
  const kv = kvOf(env);
  if (kv) await kv.put(stateKey(uid), JSON.stringify(s));
}

async function entitlementOf(env, uid, deps) {
  try {
    const get = (deps && deps.getEntitlement) || (await import("./_entitlements.js")).getEntitlement;
    return (await get(env, uid, deps)) || {};
  } catch (e) { return {}; }
}

/* Once per plan period: add that period's MaiK Token allowance to the wallet. Called from
 * availableCredits (every ResearchMD spend path), cached 10 minutes per account so the entitlement store
 * is not read on every call. Never throws. */
export async function ensurePlanGrant(env, uid, walletKey, opts) {
  await warmRmdCfg(env);
  if (!rmdPlansOn(env) || !uid || !walletKey) return { granted: 0 };
  const kv = kvOf(env);
  if (!kv) return { granted: 0 };
  const deps = opts && opts.deps;
  const now = (opts && opts.now) || Date.now();
  const chk = "rmd:grantchk:" + uid;
  try { if (!(opts && opts.force) && (await kv.get(chk))) return { granted: 0, cached: true }; } catch (e) {}
  try {
    const ent = await entitlementOf(env, uid, deps);
    const sources = rmdSources(ent, now, !!(opts && opts.claimsPro));
    const st = await loadState(env, uid);
    let granted = 0;
    for (const s of sources) {
      st.seen[s.period] = 1;
      if (st.granted[s.period]) continue;
      st.granted[s.period] = now;
      const add = (deps && deps.addTokens) || (await import("./_credits.js")).addTokens;
      await add(kv, walletKey, s.mt);
      granted += s.mt;
    }
    if (sources.length) await saveState(env, uid, st);
    try { await kv.put(chk, "1", { expirationTtl: 600 }); } catch (e) {}
    return { granted };
  } catch (e) { return { granted: 0, error: true }; }
}
export async function clearGrantCache(env, uid) {
  const kv = kvOf(env);
  try { if (kv) await kv.delete("rmd:grantchk:" + uid); } catch (e) {}
}

const BLOCK_MSG = {
  changed_design: "You changed the study design. That makes it a new paper, which uses a new paper credit.",
  changed_question: "You changed the research question. That makes it a new paper, which uses a new paper credit.",
  changed_data: "You replaced the study data. That makes it a new paper, which uses a new paper credit.",
  changed_document: "This is a different document from the one this paper was written from. It counts as a new paper.",
  plan_short_only: "Starter covers short papers. Original studies need Researcher or Publisher.",
  credits_used: "You have used this month's paper credits.",
  no_plan: "Writing papers needs a ResearchMD plan.",
};

/* Decide whether this draft may run. Returns one of:
 *   { run: true, commit }                 a paid or already-claimed paper; call commit() after a 200
 *   { run: true, preview: true, commit }  no plan: one free preview, cut server-side; commit() marks it used
 *   { block: { status, code, message, reason, kind } }
 * project is the research_projects row; datasetIds are the project's dataset ids; docText an uploaded document. */
export async function paperGate(env, uid, input) {
  const { projectId, project, task, datasetIds, docText, claimsPro, deps } = input;
  const now = input.now || Date.now();
  await warmRmdCfg(env);
  const kind = paperKind(project && project.study_type, task);
  const lock = lockOf(project && project.study_type, project && project.research_question, datasetIds);
  const fp = docText ? fingerprint(docText) : null;
  const ent = await entitlementOf(env, uid, deps);
  const sources = rmdSources(ent, now, claimsPro);
  const st = await loadState(env, uid);
  sources.forEach((s) => { st.seen[s.period] = 1; });
  const paper = st.papers[projectId];

  if (paper && now - paper.ts < PAPER_OPEN_MS) {
    let diff = lockDiff(paper.lock, lock);
    // shortcut: the thesis screen sends one call per section with only that section's pages, so slices of one
    // thesis never fingerprint-match each other; inside a project that already holds its paper the document is
    // not re-checked. A doctor could swap in a second thesis in the same project; upgrade by fingerprinting the
    // whole upload on the client and sending it with every section call.
    if (!diff && fp && paper.fp && kind !== "thesis" && !sameDocument(paper.fp, fp)) diff = "document";
    if (!diff) {
      return { run: true, kind, commit: async () => {
        let dirty = false;
        if (!paper.lock.ds.length && lock.ds.length) { paper.lock.ds = lock.ds; dirty = true; }
        if (!paper.fp && fp) { paper.fp = fp; dirty = true; }
        if (dirty) await saveState(env, uid, st);
      } };
    }
    return claimNew(diff);
  }
  if (fp) {
    for (const pid of Object.keys(st.papers)) {
      const p = st.papers[pid];
      if (p.fp && now - p.ts < PAPER_OPEN_MS && sameDocument(p.fp, fp)) {
        return { run: true, kind, commit: async () => { st.papers[projectId] = { kind: p.kind, lock, fp, ts: p.ts, src: p.src, sameAs: pid }; await saveState(env, uid, st); } };
      }
    }
  }
  return claimNew(null);

  function claimNew(changed) {
    const src = pickSource(sources, st, kind);
    if (src) {
      return { run: true, kind, newPaper: true, changed, commit: async () => {
        if (kind === "thesis") { const k = src.thesisPeriod || src.period; st.thesisUsed[k] = (+st.thesisUsed[k] || 0) + 1; }
        else st.used[src.period] = (+st.used[src.period] || 0) + costOf(kind);
        st.papers[projectId] = { kind, lock, fp, ts: now, src: src.period };
        await saveState(env, uid, st);
      } };
    }
    if (!sources.length && !st.previewUsed && !changed && PREVIEW_TASKS.indexOf(task) >= 0) {
      return { run: true, preview: true, kind, commit: async () => { st.previewUsed = now; await saveState(env, uid, st); } };
    }
    let reason = "no_plan";
    if (changed) reason = "changed_" + changed;
    else if (sources.length) reason = (kind !== "short" && kind !== "thesis" && sources.every((s) => s.shortOnly)) ? "plan_short_only" : "credits_used";
    return { block: { status: 402, code: "paper_credit_needed", message: BLOCK_MSG[reason], reason, kind } };
  }
}

/* GET /v1/plans view: prices, what the account holds and what is left. */
export async function plansView(env, uid, table, opts) {
  const now = Date.now();
  await warmRmdCfg(env);
  const ent = await entitlementOf(env, uid, opts && opts.deps);
  const sources = rmdSources(ent, now, !!(opts && opts.claimsPro));
  const st = await loadState(env, uid);
  sources.forEach((s) => { st.seen[s.period] = 1; });
  return {
    on: rmdPlansOn(env),
    plans: table || researchPlanTable(),
    included: includedTable(),
    holding: sources.map((s) => ({ id: s.id, plan: s.plan, label: s.label, creditsLeft: creditsLeft(s, st), credits: s.credits,
      thesisLeft: thesisLeft(s, st), shortOnly: s.shortOnly, mtPerPeriod: s.mt, periodEnd: s.periodEnd })),
    previewAvailable: !sources.length && !st.previewUsed,
    papers: Object.keys(st.papers).map((pid) => ({ projectId: pid, kind: st.papers[pid].kind, openUntil: st.papers[pid].ts + PAPER_OPEN_MS })),
  };
}
