/* POST /api/ai/prep-qgen - PrepNucleus "Create a module with MaiK" (students) and the owner's Author tool.
 * Engine: functions/_prep-qgen.js (Claude via the Anthropic Messages / Message Batches APIs). Vault: PrepNucleus.md
 * "MaiK modules (qgen)".
 *
 * Provider (owner 2026-10-28): MaiK's own Vertex path (the router's callGemini, VERTEX_API_KEY) by default; the Claude Messages path stays
 * when PREP_QGEN_PROVIDER = "anthropic" or when only ANTHROPIC_API_KEY exists. The batch ops need the Claude provider.
 * Feature switch: Vertex set up (VERTEX_API_KEY or GCP_PROJECT) or the secret ANTHROPIC_API_KEY. Without either every op except status
 * answers 503 { error: "not-configured" } and status says { on: false }, so the app hides its entry points.
 * PREP_QGEN_ON = "0" turns everything off, PREP_QGEN_STUDENT = "0" the student feature only (no var is set by default:
 * the production Pages project is at the 128 text-binding limit).
 *
 * Ops (JSON body { op, ... }):
 *   status                -> { on, student, owner, caps: { modulesPerDay, perModule, perCall }, left, models }
 *   gen     { mod: "gen_<sha12>", topic, ground?, exam, diff?, n (1..5), round?, avoid?: [stems], bank?: [paths, owner only], idem? }
 *                         -> { items, dropped, flagged, usage: { inTok, outTok, thinkTok, cacheRead, cacheWrite, usd, inr, mt }, left, wallet? }
 *           Students get only items that passed the code gates and the verifier; the owner also gets flagged items
 *           (qg.v "flag" with qg.why) to review. Without a grounding every item carries qg.u 1 ("not from the library").
 *   report  { mod, id, why }  a student's flag on one of their own questions: a count by reason, no text kept.
 *   owner only:
 *   bsubmit { topic, ground?, exam, diff?, n (<= PREP_QGEN_BATCH_MAX), bank?, title?, subject?, module? } -> { job, estimate }
 *           Message Batches (50% price): generate requests now, the verify batch is submitted by bpoll when they end.
 *   bpoll   { job }           -> { job: { stage: gen | verify | done | failed, ... }, items? (when done), usage }
 *   stage   { title, exam, subject, module, items: [reviewed items] } -> { stageId, cmd }: the reviewed batch to R2
 *           prep-qgen/staging/<stageId>.json (never served by the bank route); publishing is the CLI's job (see cmd).
 *   publish { targets: [{ subject, module }] (1..12, existing modules), items: [reviewed items] (1..200) } -> { batch, n, targets }:
 *           the reviewed questions go live for every student at once, in each target module (KV prep:fixmod:<module>.a,
 *           the same public per-module record as content fixes; the app appends them to the module). One question set
 *           can sit in several subjects or modules. unpublish { batch } removes that batch from every module it reached.
 *
 * Gate order (gen): sign-in, flag, size, input, idempotent replay (free), the
 * student caps (modules a day, questions a module, the daily USD breaker for all students), checkQuota "prep" (breaker, rate), gateAndCount("prep_qgen",
 * deferRecord) (request backstop, MaiK Tokens with AI_COST_CAP_ON), then the calls. One usage record per request.
 *
 * Working state (owner 2026-10-11): the module record (questions, spend) is kept 7 days from its last use (MOD_TTL_S)
 * and read through every bound KV namespace, so a dashboard rebinding can never orphan a module. When it is gone the
 * phone simply continues: it re-sends the grounding and the stems it already has (avoid), so no duplicates are made.
 * A counted-once marker (QGEN_SEEN_TTL_S) keeps a returning module from counting against the modules-a-day cap.
 * Errors { error, reason, message?, retryAfter? }: 400 bad-input, 401 sign-in, 403 owner-only | off, 413 too-large,
 * 429 quota (rate | circuit-breaker | daily-modules | module-full | budget | ai-cost-cap | module-daily), 502 ai-failed,
 * 503 not-configured | busy, 504 ai-timeout. The key and the provider's error text never appear in a reply or a log. */
import { checkQuota, usageKv, kvGetFirst, identify, usageKeyFor, meterEmail, addDailyCostInr } from "../../_usage.js";
import { gateAndCount, buildUsageRecord, recordAiUsage, poolKeyFor } from "../../_ai_usage.js";
import { getCredits, inrToMt, costCapOn, uidFromWho } from "../../_credits.js";
import { bump, istDay } from "../../_counters.js";
import { ownerOK } from "../../_adminauth.js";
import { verifiedClaimsFor, verifiedEmailOf } from "../../_fbauth.js";
import { cleanText, normText } from "../../_prep-core.js";
import { kvOf, kvJson, sha16, SLUG_RE } from "../../_prepfix.js";
import { idemSeal, idemOpen } from "./_prep-teach.js";
import { QGEN, qgenConfig, readGen, runRound, estimate, batchGenRequests, batchCreate, batchGet, batchResults,
  batchGenToItems, batchVerifyRequests, batchApplyVerify, addUsage, usdToInr, QgenError } from "../../_prep-qgen.js";

export const QGEN_BODY_MAX = 90 * 1024, QGEN_OWNER_BODY_MAX = 1200 * 1024;
const IDEM_TTL_S = 600, DAY_TTL_S = 2 * 86400, JOB_TTL_S = 8 * 86400;
export const MOD_TTL_S = 7 * 86400;             // the module's working state, refreshed on every accepted round
export const QGEN_SEEN_TTL_S = 400 * 86400;     // the counted-once marker: a returning module counts no new module
const REPORT_WHY = ["wrong-key", "unclear", "outdated", "typo", "duplicate", "other"];
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, h || {}) });
const fail = (status, error, reason, extra) => json(Object.assign({ error, reason }, extra || {}), status);
const quota = (reason, message, extra) => fail(429, "quota", reason, Object.assign({ message }, extra || {}));
const _enc = new TextEncoder();
const getJ = async (store, k) => { try { return (await store.get(k, "json")) || null; } catch (e) { return null; } };
const putJ = async (store, k, v, ttl) => { try { await store.put(k, JSON.stringify(v), ttl ? { expirationTtl: ttl } : undefined); } catch (e) {} };

/* Provider failure -> response. auth means the secret is wrong or expired: said as not-configured. */
function providerFail(e) {
  const c = e instanceof QgenError ? e.code : "provider";
  if (c === "timeout") return fail(504, "ai-timeout", "ai-timeout");
  if (c === "rate" || c === "overloaded") return fail(503, "busy", c, { retryAfter: 20, message: "MaiK is busy. Try again in a minute." });
  if (c === "auth" || c === "not-configured") return fail(503, "not-configured", "auth");
  return fail(502, "ai-failed", c === "bad-request" ? "bad-request" : "provider");
}

/* The Author tool's owner: ownerOK (owner Google login or admin token) AND, when PREP_QGEN_OWNERS is set, a verified
 * Firebase email on that list. OWNER_EMAILS also lists accounts that are not the content owner, and the Author tool
 * spends money and stages content for the shared bank, so the narrower list wins when it is set. */
export async function qgenOwner(request, env) {
  let ok = false;
  try { ok = await ownerOK(request, env); } catch (e) { ok = false; }
  if (!ok) return false;
  // Default: the content owner only. PREP_QGEN_OWNERS = "*" falls back to ownerOK alone.
  const conf = env && env.PREP_QGEN_OWNERS != null ? String(env.PREP_QGEN_OWNERS) : "drmanojkurmana@gmail.com";
  if (conf.trim() === "*") return true;
  const list = conf.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  try { const c = await verifiedClaimsFor(request, env); const em = c ? String(verifiedEmailOf(c) || "").toLowerCase() : ""; return !!em && list.indexOf(em) >= 0; } catch (e) { return false; }
}

/* Bank stems for the owner's de-duplication: the module files the Author screen names (R2, prep-bank/ prefix). */
async function bankStems(env, paths) {
  const bucket = env && env.PREP_BANK_R2, out = [];
  if (!bucket || !paths || !paths.length) return out;
  for (const p of paths) {
    try {
      const o = await bucket.get("prep-bank/" + p);
      if (!o) continue;
      const j = JSON.parse(await o.text());
      const items = Array.isArray(j) ? j : (j && Array.isArray(j.items) ? j.items : []);
      items.forEach((it) => { if (it && typeof it.q === "string") out.push(it.q); });
    } catch (e) { /* a missing or unreadable file adds nothing */ }
  }
  return out;
}

async function statusOf(env, store, who, owner, cfg, now) {
  const out = { on: cfg.on, student: cfg.student, owner: !!(cfg.owner && owner), caps: { modulesPerDay: cfg.modulesPerDay, perModule: cfg.perModule, perCall: QGEN.perCall }, models: cfg.on ? [cfg.genModel, cfg.verifyModel] : [] };
  if (who && !who.guest && store) {
    const d = await getJ(store, "prep:qgen:day:" + who.id + ":" + istDay(now));
    out.left = Math.max(0, cfg.modulesPerDay - ((d && d.mods) || []).length);
  } else out.left = cfg.modulesPerDay;
  return out;
}

export async function handlePrepQgen(ctx) {
  const { request, env, body, callGemini } = ctx;
  const later = (p) => { const w = ctx.waitUntil; if (typeof w === "function") { try { w(Promise.resolve(p).catch(() => {})); return; } catch (e) {} } return p; };
  const now = ctx.now || Date.now(), day = istDay(now);
  if (request.method !== "POST") return fail(400, "bad-input", "method");
  const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const cfg = qgenConfig(env), store = usageKv(env);

  let who = null;
  try { who = await identify(request, env); } catch (e) { who = null; }
  const signed = !!(who && !who.guest && who.id);
  const owner = signed ? await qgenOwner(request, env) : false;

  if (b.op === "status") return json(await statusOf(env, store, signed ? who : null, owner, cfg, now));
  if (!signed) return fail(401, "sign-in", "sign-in", { message: "Sign in to create a module with MaiK." });
  if (!cfg.on) return fail(503, "not-configured", "off", { message: "Creating modules with MaiK is not switched on yet." });
  const ownerOp = b.op === "bsubmit" || b.op === "bpoll" || b.op === "stage" || b.op === "publish" || b.op === "unpublish" || b.op === "plist" || b.op === "pdelete" || b.op === "stageget";
  if (ownerOp && !owner) return fail(403, "owner-only", "owner-only");
  if (!owner && !cfg.student) return fail(403, "off", "student-off", { message: "Creating modules with MaiK is not open yet." });

  let canon = "";
  try { canon = JSON.stringify(b); } catch (e) { return fail(400, "bad-input", "body"); }
  const max = owner ? QGEN_OWNER_BODY_MAX : QGEN_BODY_MAX;
  if (Number(request.headers.get("Content-Length")) > max || _enc.encode(canon).length > max) return fail(413, "too-large", "body");
  if (!/application\/json/i.test(request.headers.get("Content-Type") || "")) return fail(400, "bad-input", "content-type");
  if (!store) return quota("circuit-breaker", "MaiK modules are not available just now.");
  const uid = who.id;

  if (b.op === "report") {
    if (!/^gen_[a-f0-9]{12}$/.test(String(b.mod || "")) || !/^q_[a-f0-9]{12}$/.test(String(b.id || "")) || REPORT_WHY.indexOf(b.why) < 0) return fail(400, "bad-input", "report");
    const k = "prep:qgen:rep:" + day, r = (await getJ(store, k)) || {};
    r[b.why] = (r[b.why] || 0) + 1;
    await putJ(store, k, r, 40 * 86400);
    later(bump(env, day, { ["prep.qgen.report." + b.why]: 1 }).catch(() => {}));
    return json({ ok: true });
  }
  if (b.op === "bsubmit") return ownerSubmit(env, store, b, cfg, now);
  if (b.op === "bpoll") return ownerPoll(env, store, b, cfg, now, later);
  if (b.op === "stage") return ownerStage(env, b, uid, now);
  if (b.op === "publish") return ownerPublish(env, b, uid, now);
  if (b.op === "unpublish") return ownerUnpublish(env, b, uid, now);
  if (b.op === "plist") return ownerPubList(env);
  if (b.op === "pdelete") return ownerPubDelete(env, b, now);
  if (b.op === "stageget") return ownerStageGet(env, b);
  if (b.op !== "gen") return fail(400, "bad-input", "op");

  // ---- gen ----
  const rr = readGen(b, owner);
  if (!rr.ok) return rr.status === 413 ? fail(413, "too-large", rr.reason) : fail(400, "bad-input", rr.reason);
  const req = rr.req;
  const idemK = req.idem ? "prep:qgen:idem:" + uid + ":" + req.idem : null;
  if (idemK) {
    try {
      const sealed = await store.get(idemK);
      const text = sealed ? await idemOpen(uid, canon, sealed) : null;
      if (text) return new Response(text, { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Prep-Replay": "1" } });
    } catch (e) {}
  }
  // student caps: modules a day (counted at the first accepted round), questions a module, the shared daily USD breaker
  const modK = "prep:qgen:mod:" + uid + ":" + req.mod, dayK = "prep:qgen:day:" + uid + ":" + day;
  const qseenK = "prep:qgen:seen:" + uid + ":" + req.mod;
  const usdK = (owner ? "prep:qgen:ousd:" : "prep:qgen:usd:") + day;
  const modRec = (await kvGetFirst(env, modK, "json")) || { q: 0, usd: 0 };
  const dayRec = (await kvGetFirst(env, dayK, "json")) || { mods: [] };
  const counted = (await kvGetFirst(env, qseenK)) != null;
  const spent = Number(await kvGetFirst(env, usdK)) || 0;
  if (spent >= (owner ? cfg.ownerDailyUsd : cfg.dailyUsd)) return quota("budget", "MaiK modules have reached today's limit for everyone. Try again tomorrow.");
  const isNewMod = !owner && dayRec.mods.indexOf(req.mod) < 0 && !modRec.q && !counted;
  let n = req.n;
  if (!owner) {
    const isNew = isNewMod;
    if (isNew && dayRec.mods.length >= cfg.modulesPerDay) return quota("daily-modules", "You have created " + cfg.modulesPerDay + " modules with MaiK today. Make more tomorrow.", { limit: cfg.modulesPerDay, left: 0 });
    if (modRec.q >= cfg.perModule) return quota("module-full", "This module has its " + cfg.perModule + " questions.", { limit: cfg.perModule });
    n = Math.min(n, cfg.perModule - modRec.q);
  }
  req.n = n;
  const q = await checkQuota(env, request, "prep", { waitUntil: ctx.waitUntil });
  if (!q.ok) {
    if (q.reason === "circuit-breaker") return quota("circuit-breaker", "MaiK modules are paused for a short while.");
    return quota("rate", "Too fast. Wait a few seconds and try again.", { retryAfter: 3 });
  }


  let commit = null;
  try {
    const mq = await gateAndCount(env, store, "prep_qgen", usageKeyFor(who), "unknown", now, meterEmail(who), ctx.waitUntil, owner, true, uidFromWho(who));
    if (mq && !mq.ok) {
      if (mq.reason === "ai-cost-cap") return quota("ai-cost-cap", "You have used today's free MaiK Tokens. Add MaiK Tokens to keep creating modules.", { resetAt: mq.resetAt, creditsMt: mq.creditsMt, usedMt: mq.usedMt, capMt: mq.capMt });
      return quota(mq.reason || "module-daily", "MaiK modules are at their limit for today.");
    }
    if (mq && typeof mq.commit === "function") commit = mq.commit;
  } catch (e) { /* fail open like every module counter; the record is still written below */ }

  const t0 = Date.now();
  let res = null, err = null;
  try {
    res = await runRound(env, req, { cfg, callGemini, keepFlagged: owner, prov: owner ? "SMD" : "USR", bankStems: owner ? await bankStems(env, req.bank) : [] });
  } catch (e) { err = e; }
  const latencyMs = Date.now() - t0;
  const usage = (res && res.usage) || addUsage(null, cfg.genModel, null);
  const inr = usdToInr(usage.usd, env);
  let out = null, response;
  if (res) {
    const items = res.items;
    const accepted = items.filter((it) => it.qg.v === "ok").length;
    modRec.q += owner ? items.length : accepted; modRec.usd = Math.round((modRec.usd + usage.usd) * 1e6) / 1e6;
    if (accepted && dayRec.mods.indexOf(req.mod) < 0) dayRec.mods.push(req.mod);
    const payload = { items, dropped: res.dropped, flagged: res.flagged, usage: Object.assign({}, usage, { inr, mt: inrToMt(inr) }),
      left: { modules: Math.max(0, cfg.modulesPerDay - dayRec.mods.length), questions: Math.max(0, cfg.perModule - modRec.q) } };
    if (res.stop === "refusal") payload.refused = true;
    try { const bal = await getCredits(store, await poolKeyFor(store, usageKeyFor(who))); payload.wallet = { balanceMt: inrToMt(bal), costCapOn: costCapOn(env) }; } catch (e) {}
    out = JSON.stringify(payload);
    response = new Response(out, { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    await putJ(store, modK, modRec, MOD_TTL_S);
    await putJ(store, dayK, dayRec, DAY_TTL_S);
    if (isNewMod && accepted) await putJ(store, qseenK, 1, QGEN_SEEN_TTL_S);
    if (idemK) { try { await store.put(idemK, await idemSeal(uid, canon, out), { expirationTtl: IDEM_TTL_S }); } catch (e) {} }
  } else response = providerFail(err);
  if (usage.usd > 0) { try { await store.put(usdK, String(Math.round((spent + usage.usd) * 1e6) / 1e6), { expirationTtl: DAY_TTL_S }); } catch (e) {} }

  // one usage record, then the project breaker and the console counters (no text anywhere)
  const status = res ? "success" : (err && err.code === "timeout" ? "timeout" : "failed");
  const extra = { feature: owner ? "prep:qgen-owner" : "prep:qgen", model: cfg.genModel, provider: cfg.provider === "vertex" ? "vertex" : "anthropic", promptTokens: usage.inTok + usage.cacheRead + usage.cacheWrite, completionTokens: usage.outTok, thinkTokens: usage.thinkTok, estCostInr: inr, latencyMs, status, httpStatus: response.status };
  await later((async () => {
    try {
      if (commit) await commit(extra);
      else await recordAiUsage(env, store, buildUsageRecord(Object.assign({}, extra, { doctorId: usageKeyFor(who), module: "prep_qgen", subscription: "unknown", ts: now, email: meterEmail(who) })), now);
    } catch (e) {}
    if (inr > 0) {
      try { await addDailyCostInr(env, day, inr); } catch (e) {}
      try { await bump(env, day, { "maik.cost": inr, "prep.qgen.calls": 1, "prep.qgen.items": res ? res.items.length : 0 }); } catch (e) {}
    }
  })());
  return response;
}

/* ---------------- owner: bulk via Message Batches ---------------- */
async function ownerSubmit(env, store, b, cfg, now) {
  if (cfg.provider !== "anthropic") return fail(503, "not-configured", "batch-provider", { message: "The batch queue needs the Claude provider. Use rounds of up to 10 questions." });
  const n = b.n;
  if (!Number.isInteger(n) || n < 1 || n > cfg.batchMax) return fail(400, "bad-input", "n");
  const rr = readGen(Object.assign({}, b, { n: 1, mod: b.mod || "gen_000000000000" }), true);
  if (!rr.ok) return rr.status === 413 ? fail(413, "too-large", rr.reason) : fail(400, "bad-input", rr.reason);
  const id = "j" + now.toString(36) + Math.random().toString(36).slice(2, 8);
  const mod = /^gen_[a-f0-9]{12}$/.test(String(b.mod || "")) ? b.mod : "gen_" + Array.from(crypto.getRandomValues(new Uint8Array(6))).map((x) => x.toString(16).padStart(2, "0")).join("");
  const job = { id, mod, stage: "gen", created: now, n, topic: rr.req.topic, ground: rr.req.ground, exam: rr.req.exam, diff: rr.req.diff, avoid: rr.req.avoid,
    bank: rr.req.bank, title: cleanText(b.title, 120), subject: cleanText(b.subject, 60), module: cleanText(b.module, 80) };
  const est = estimate({ n, groundChars: job.ground.length, batch: true }, cfg);
  if (est.usd > cfg.ownerDailyUsd) return quota("budget", "This job is estimated at $" + est.usd + ", above the owner's daily limit of $" + cfg.ownerDailyUsd + ".", { estimate: est });
  try {
    const bt = await batchCreate(env, batchGenRequests(job, cfg));
    job.genBatch = bt.id;
  } catch (e) { return providerFail(e); }
  await putJ(store, "prep:qgen:job:" + id, job, JOB_TTL_S);
  return json({ job: { id, stage: job.stage, n, mod }, estimate: est });
}
async function ownerPoll(env, store, b, cfg, now, later) {
  if (!/^j[a-z0-9]{6,20}$/.test(String(b.job || ""))) return fail(400, "bad-input", "job");
  const k = "prep:qgen:job:" + b.job, job = await getJ(store, k);
  if (!job) return fail(400, "bad-input", "job-gone");
  const brief = () => ({ id: job.id, stage: job.stage, n: job.n, mod: job.mod, made: (job.items || []).length, dropped: (job.dropped || []).length, counts: job.counts || null });
  try {
    if (job.stage === "gen" || job.stage === "verify") {
      const bt = await batchGet(env, job.stage === "gen" ? job.genBatch : job.verBatch);
      job.counts = bt.request_counts || null;
      if (bt.processing_status === "ended") {
        const results = await batchResults(env, bt);
        if (job.stage === "gen") {
          const stems = await bankStems(env, job.bank);
          const r = batchGenToItems(results, Object.assign({}, job, { bankStems: stems }), cfg);
          job.items = r.items; job.dropped = r.dropped; job.usage = r.usage;
          if (r.items.length) { const vb = await batchCreate(env, batchVerifyRequests(r.items, job.ground, cfg)); job.verBatch = vb.id; job.stage = "verify"; }
          else job.stage = "done";
        } else {
          const v = batchApplyVerify(job.items, results, !!job.ground, cfg);
          job.items = v.items;
          job.usage = job.usage || addUsage(null, cfg.genModel, null);
          ["inTok", "outTok", "thinkTok", "cacheRead", "cacheWrite"].forEach((x) => { job.usage[x] += v.usage[x]; });
          job.usage.usd = Math.round((job.usage.usd + v.usage.usd) * 1e6) / 1e6;
          if (!job.ground) job.items.forEach((it) => { it.qg.u = 1; });
          job.stage = "done";
          const spentK = "prep:qgen:ousd:" + istDay(now);
          const spent = Number(await store.get(spentK).catch(() => 0)) || 0;
          await store.put(spentK, String(spent + job.usage.usd), { expirationTtl: DAY_TTL_S }).catch(() => {});
          later(bump(env, istDay(now), { "maik.cost": usdToInr(job.usage.usd, env), "prep.qgen.batch.items": job.items.length }).catch(() => {}));
        }
        await putJ(store, k, job, JOB_TTL_S);
      }
    }
  } catch (e) { return providerFail(e); }
  const out = { job: brief(), usage: job.usage ? Object.assign({}, job.usage, { inr: usdToInr(job.usage.usd, env) }) : null };
  if (job.stage === "done") { out.items = job.items || []; out.dropped = job.dropped || []; out.meta = { title: job.title, subject: job.subject, module: job.module, exam: job.exam, topic: job.topic }; }
  return json(out);
}

/* ---------------- owner: stage a reviewed batch for the CLI to publish ---------------- */
function cleanItem(it) {
  if (!it || typeof it !== "object" || typeof it.q !== "string" || !Array.isArray(it.o) || it.o.length !== 4 || !Number.isInteger(it.a) || it.a < 0 || it.a > 3) return null;
  const s = (v, m) => cleanText(v, m);
  const o = { id: String(it.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), q: s(it.q, 1500), o: it.o.map((x) => s(x, 400)), a: it.a, exp: s(it.exp, 1500),
    r: Array.isArray(it.r) ? it.r.slice(0, 4).map((x) => s(x, 500)) : [], kp: s(it.kp, 400), d: Number.isInteger(it.d) ? it.d : 2, cog: s(it.cog, 20),
    tg: Array.isArray(it.tg) ? it.tg.slice(0, 4).map((x) => s(x, 40)) : [], qg: it.qg && typeof it.qg === "object" ? { g: it.qg.g ? 1 : 0, v: s(it.qg.v, 10), why: Array.isArray(it.qg.why) ? it.qg.why.slice(0, 6).map((x) => s(x, 30)) : undefined, ed: it.qg.ed ? 1 : undefined } : undefined };
  /* x = the owner's own write-up (imported questions): key line, one reason per wrong option, topic explanation below. */
  const xr = it.x && typeof it.x === "object" ? it.x : null;
  if (xr && typeof xr.key === "string" && xr.key.trim()) {
    const others = {};
    for (const L of ["A", "B", "C", "D"]) { const v = xr.others && typeof xr.others[L] === "string" ? s(xr.others[L], 700) : ""; if (v) others[L] = v; }
    o.x = { key: s(xr.key, 1500), others, notes: typeof xr.notes === "string" ? xr.notes.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 3000) : "" };
  }
  if (!o.id || !o.q || o.o.some((x) => !x) || new Set(o.o.map(normText)).size !== 4) return null;
  return o;
}
const ADD_CAP = 300, ADD_TARGETS = 12, ADD_ITEMS = 200;
/* New modules the owner creates while publishing: KV prep:newmods = { "<subject>": [{ id, title, ts }] }. The module has no bank
 * file and no index row; the app adds a row for it from this registry (GET /api/prep/fix?ix=1 -> nm) and its questions are the
 * published ones in prep:fixmod:<id>. A module with no published question left drops out of the registry. */
const NEWMODS = "prep:newmods";
const slugOf = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
async function newModId(kv, reg, subject, title) {
  const base = "au-" + slugOf(title);
  if (base.length < 6) return "";
  const own = (reg[subject] || []).find((m) => m.id === base);
  if (own) return base;
  const used = Object.keys(reg).some((s2) => s2 !== subject && (reg[s2] || []).some((m) => m.id === base));
  return used ? base.slice(0, 44) + "-" + (await sha16(new TextEncoder().encode(subject))).slice(0, 4) : base;
}
async function pruneNewMods(kv, now) {
  const reg = await kvJson(kv, NEWMODS, {});
  let changed = false;
  for (const sub of Object.keys(reg)) {
    const keep = [];
    for (const m of reg[sub] || []) {
      const rec = await kvJson(kv, "prep:fixmod:" + m.id, null);
      if (rec && Array.isArray(rec.a) && rec.a.some((x) => x.sub === sub)) keep.push(m); else changed = true;
    }
    if (keep.length) reg[sub] = keep; else delete reg[sub];
  }
  if (changed) await kv.put(NEWMODS, JSON.stringify(reg));
}
/* publish: live additions live next to the content fixes (functions/_prepfix.js): prep:fixmod:<module> = { q, l, a: [items] },
 * prep:fixix lists the modules with changes so the app fetches a module's record only when it changed. Each item keeps the
 * subject it was published to (sub) because module ids are only unique inside a subject. */
async function ownerPublish(env, b, uid, now) {
  const kv = kvOf(env);
  if (!kv) return fail(503, "not-configured", "kv");
  const items = Array.isArray(b.items) ? b.items.map(cleanItem) : [];
  if (!items.length || items.length > ADD_ITEMS || items.some((x) => !x)) return fail(400, "bad-input", "items");
  const tg = Array.isArray(b.targets) ? b.targets : [];
  const seen = new Set(), targets = [];
  let reg = null, regChanged = false;
  for (const t of tg) {
    const subject = String((t && t.subject) || ""); let module = String((t && t.module) || "");
    if (!SLUG_RE.test(subject)) return fail(400, "bad-input", "target");
    let title = "";
    if (!module) {
      /* a new module: { subject, title } */
      title = cleanText(t && t.title, 80);
      if (title.length < 3) return fail(400, "bad-input", "new-module-title");
      reg = reg || await kvJson(kv, NEWMODS, {});
      module = await newModId(kv, reg, subject, title);
      if (!module || !SLUG_RE.test(module)) return fail(400, "bad-input", "new-module-title");
      const list = reg[subject] = reg[subject] || [];
      if (!list.some((m) => m.id === module)) { if (list.length >= 40) return fail(400, "bad-input", "too-many-modules"); list.push({ id: module, title, ts: now }); regChanged = true; }
    } else if (!SLUG_RE.test(module)) return fail(400, "bad-input", "target");
    if (!seen.has(subject + "/" + module)) { seen.add(subject + "/" + module); targets.push(title ? { subject, module, title } : { subject, module }); }
  }
  if (!targets.length || targets.length > ADD_TARGETS) return fail(400, "bad-input", "targets");
  const batch = "pb" + istDay(now).replace(/-/g, "") + Math.random().toString(36).slice(2, 8);
  const stamped = [];
  for (const it of items) {
    const h = (await sha16(new TextEncoder().encode(normText(it.q)))).slice(0, 12);
    const hand = !it.qg;   // imported or hand-written: never labelled as AI
    stamped.push({ id: "mk-" + h, q: it.q, o: it.o, a: it.a, exp: it.exp || it.r[it.a] || "", r: it.r, kp: it.kp, d: it.d, cog: it.cog, tg: it.tg, x: it.x,
      prov: "SMD", gen: hand ? "hand" : "AI", pv: hand ? undefined : "qg1", src: hand ? undefined : { maik: 1 }, qg: it.qg ? { g: it.qg.g, v: it.qg.v, ed: it.qg.ed } : undefined, pb: batch, pby: uid.slice(0, 12), pts: now });
  }
  const ix = await kvJson(kv, "prep:fixix", {});
  let added = 0, updated = 0;
  for (const t of targets) {
    const key = "prep:fixmod:" + t.module, rec = await kvJson(kv, key, { q: {}, l: {} });
    rec.q = rec.q || {}; rec.l = rec.l || {}; rec.a = Array.isArray(rec.a) ? rec.a : [];
    /* Publishing the same question again REPLACES the live copy (a corrected import updates it); it never doubles. */
    const ids = new Set(stamped.map((x) => x.id));
    const have = new Set(rec.a.filter((x) => x.sub === t.subject).map((x) => x.id));
    const fresh = stamped.map((x) => Object.assign({}, x, { sub: t.subject, t: t.module }));
    const kept = rec.a.filter((x) => !(x.sub === t.subject && ids.has(x.id)));
    const isNew = fresh.filter((x) => !have.has(x.id)).length;
    if (kept.length + fresh.length > ADD_CAP) return fail(400, "bad-input", "module-full");
    rec.a = kept.concat(fresh); added += isNew; updated += fresh.length - isNew;
    await kv.put(key, JSON.stringify(rec));
    ix[t.module] = now;
  }
  await kv.put("prep:fixix", JSON.stringify(ix));
  if (regChanged) await kv.put(NEWMODS, JSON.stringify(reg));
  return json({ ok: true, batch, n: items.length, added, updated, targets });
}
async function ownerUnpublish(env, b, uid, now) {
  const kv = kvOf(env);
  if (!kv) return fail(503, "not-configured", "kv");
  const batch = String(b.batch || "");
  if (!/^pb[a-z0-9]{6,24}$/.test(batch)) return fail(400, "bad-input", "batch");
  const tg = Array.isArray(b.targets) ? b.targets.slice(0, ADD_TARGETS) : [];
  const ix = await kvJson(kv, "prep:fixix", {});
  let removed = 0;
  for (const t of tg) {
    const module = String((t && t.module) || "");
    if (!SLUG_RE.test(module)) continue;
    const key = "prep:fixmod:" + module, rec = await kvJson(kv, key, null);
    if (!rec || !Array.isArray(rec.a)) continue;
    const keep = rec.a.filter((x) => x.pb !== batch);
    if (keep.length === rec.a.length) continue;
    removed += rec.a.length - keep.length; rec.a = keep;
    const empty = !keep.length && !Object.keys(rec.q || {}).length && !Object.keys(rec.l || {}).length;
    if (empty) { if (kv.delete) await kv.delete(key); else await kv.put(key, JSON.stringify(rec)); delete ix[module]; }
    else { await kv.put(key, JSON.stringify(rec)); ix[module] = now; }
  }
  await kv.put("prep:fixix", JSON.stringify(ix));
  await pruneNewMods(kv, now);
  return json({ ok: true, removed });
}
/* plist: every question the owner has published, by module (public record prep:fixmod:<module>.a), so the Author screen can
 * show and delete them after a reload. Text is cut to 160 characters; the full item stays in KV. */
async function ownerPubList(env) {
  const kv = kvOf(env);
  if (!kv) return fail(503, "not-configured", "kv");
  const ix = await kvJson(kv, "prep:fixix", {});
  const reg = await kvJson(kv, NEWMODS, {});
  const mods = [];
  let total = 0;
  for (const module of Object.keys(ix).slice(0, 400)) {
    if (!SLUG_RE.test(module)) continue;
    const rec = await kvJson(kv, "prep:fixmod:" + module, null);
    if (!rec || !Array.isArray(rec.a) || !rec.a.length) continue;
    const by = {};
    for (const x of rec.a) { if (!x || !SLUG_RE.test(String(x.sub || ""))) continue; (by[x.sub] = by[x.sub] || []).push({ id: x.id, q: cleanText(x.q, 160), pb: x.pb || "", ts: x.pts || 0, hand: x.gen === "hand" ? 1 : 0 }); }
    for (const sub of Object.keys(by)) {
      const nm = (reg[sub] || []).find((m) => m.id === module);
      mods.push(Object.assign({ subject: sub, module, n: by[sub].length, items: by[sub] }, nm ? { title: nm.title, added: 1 } : {})); total += by[sub].length;
    }
  }
  return json({ ok: true, total, modules: mods });
}
/* Take published questions down. Body: { all: true } = everything, or { targets: [{ subject, module, all: true | ids: [...] }] }.
 * Returns how many were removed. Only the owner's added questions (rec.a) are touched, never content fixes. */
async function ownerPubDelete(env, b, now) {
  const kv = kvOf(env);
  if (!kv) return fail(503, "not-configured", "kv");
  const ix = await kvJson(kv, "prep:fixix", {});
  let want = [];
  if (b.all === true) want = Object.keys(ix).filter((m) => SLUG_RE.test(m)).map((m) => ({ module: m, subject: null, ids: null }));
  else {
    const tg = Array.isArray(b.targets) ? b.targets.slice(0, 400) : [];
    if (!tg.length) return fail(400, "bad-input", "targets");
    for (const t of tg) {
      const subject = String((t && t.subject) || ""), module = String((t && t.module) || "");
      if (!SLUG_RE.test(subject) || !SLUG_RE.test(module)) return fail(400, "bad-input", "target");
      let ids = null;
      if (!(t && t.all === true)) {
        if (!Array.isArray(t && t.ids) || !t.ids.length || t.ids.length > 400 || t.ids.some((x) => !/^[A-Za-z0-9_-]{1,40}$/.test(String(x)))) return fail(400, "bad-input", "ids");
        ids = new Set(t.ids.map(String));
      }
      want.push({ module, subject, ids });
    }
  }
  let removed = 0;
  for (const w of want) {
    const key = "prep:fixmod:" + w.module, rec = await kvJson(kv, key, null);
    if (!rec || !Array.isArray(rec.a)) continue;
    const keep = rec.a.filter((x) => !((w.subject == null || x.sub === w.subject) && (w.ids == null || w.ids.has(x.id))));
    if (keep.length === rec.a.length) continue;
    removed += rec.a.length - keep.length; rec.a = keep;
    const empty = !keep.length && !Object.keys(rec.q || {}).length && !Object.keys(rec.l || {}).length;
    if (empty) { if (kv.delete) await kv.delete(key); else await kv.put(key, JSON.stringify(rec)); delete ix[w.module]; }
    else { await kv.put(key, JSON.stringify(rec)); ix[w.module] = now; }
  }
  await kv.put("prep:fixix", JSON.stringify(ix));
  await pruneNewMods(kv, now);
  return json({ ok: true, removed });
}
/* stageget: a staged set back to the Author screen (it left the Review list when it was staged), to publish live instead. */
async function ownerStageGet(env, b) {
  const bucket = env && env.PREP_BANK_R2;
  if (!bucket) return fail(503, "not-configured", "r2");
  const id = String(b.stageId || "");
  if (!/^s\d{8}-[a-z0-9]{6,12}$/.test(id)) return fail(400, "bad-input", "stage");
  const obj = await bucket.get("prep-qgen/staging/" + id + ".json");
  if (!obj) return fail(404, "not-found", "stage");
  let rec = null;
  try { rec = JSON.parse(await obj.text()); } catch (e) { return fail(500, "bad-stage", "stage"); }
  const items = Array.isArray(rec && rec.items) ? rec.items.map(cleanItem).filter(Boolean) : [];
  return json({ ok: true, items, subject: cleanText(rec.subject, 60), module: cleanText(rec.module, 80), title: cleanText(rec.title, 120) });
}
async function ownerStage(env, b, uid, now) {
  const bucket = env && env.PREP_BANK_R2;
  if (!bucket) return fail(503, "not-configured", "r2");
  const items = Array.isArray(b.items) ? b.items.map(cleanItem) : [];
  if (!items.length || items.length > 1000 || items.some((x) => !x)) return fail(400, "bad-input", "items");
  const subject = String(b.subject || ""), module = String(b.module || "");
  if (!/^[a-z0-9-]{2,60}$/.test(subject) || !/^[a-z0-9-]{2,80}$/.test(module)) return fail(400, "bad-input", "module");
  const stageId = "s" + istDay(now).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 10);
  const rec = { v: 1, stageId, at: now, by: uid.slice(0, 12), title: cleanText(b.title, 120), exam: cleanText(b.exam, 20), subject, module, items };
  await bucket.put("prep-qgen/staging/" + stageId + ".json", JSON.stringify(rec), { httpMetadata: { contentType: "application/json" } });
  return json({ stageId, n: items.length, cmd: "node tools/prep-qgen.mjs publish --stage " + stageId });
}
