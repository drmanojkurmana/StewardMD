/* /api/prep/cohort/* - PrepNucleus College Cohort weekly leaderboards.
 *
 * Server flag: PREP_COHORT_ON === "1" (default OFF -> 404).
 * Auth: Bearer Firebase ID token on every route (401 otherwise).
 * Storage: D1 binding PREP_ARENA_DB (503 without). Tables created lazily if migration 0011 not yet applied.
 *
 *   GET    /api/prep/cohort           (or /status) -> { joined, eligible, member, batch }
 *   POST   /api/prep/cohort/create    { batchYear, college?, state?, label? } -> { ok, batch, member }
 *   POST   /api/prep/cohort/join      { code } | { batchYear, days? } -> { ok, batch, member }
 *   POST   /api/prep/cohort/sync      { days:[{day,answered,correct}] } -> { ok, accepted, week }
 *   GET    /api/prep/cohort/board     -> { week, today, batch, rows, me }
 *   POST   /api/prep/cohort/visibility { hidden:boolean } -> { ok, hidden }
 *   POST   /api/prep/cohort/leave     (or DELETE /api/prep/cohort) -> { ok, left:true }
 */
import { verifiedClaimsFor } from "../../../_fbauth.js";
import {
  cohortEnabled, isOwnerClaims, shortDisplayName, normalizeBatchYear, defaultBatchLabel,
  sanitizeDailyEntries, computeStreak, rankBoard, verifiedCollegeFor, rateLimitCohort,
  ensureCohortTables, cohortDeleteStmts, generateUniqueBatchCode,
  COHORT_CODE_RE, MAX_ADMIN_BATCHES, STREAK_LOOKBACK_DAYS, uidHash, istDay, weekStart,
  collegeKey, cleanText, DAY
} from "../../../_prep-cohort.js";
import { randomCode } from "../../../_prep-social.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const err = (code, s) => json({ error: code }, s);

function pubBatch(b, memberCount, isAdmin) {
  if (!b) return null;
  const out = {
    id: b.id,
    college: b.college,
    state: b.state || "",
    batchYear: b.batch_year,
    label: b.label,
    memberCount: Number(memberCount || 0),
  };
  if (isAdmin) out.code = b.code;
  return out;
}

function pubMember(m, batch) {
  if (!m) return null;
  return {
    displayName: m.display_name,
    hidden: !!m.hidden,
    isAdmin: !!(batch && batch.admin_uidh && batch.admin_uidh === m.uidh),
    joinedAt: m.joined_at,
  };
}

async function upsertDaily(db, uidh, entries, now) {
  if (!entries || !entries.length) return 0;
  const st = db.prepare(
    "INSERT INTO cohort_daily (uidh, day, answered, correct, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
    "ON CONFLICT(uidh, day) DO UPDATE SET " +
    "correct = CASE WHEN excluded.answered > cohort_daily.answered OR (excluded.answered = cohort_daily.answered AND excluded.correct > cohort_daily.correct) THEN excluded.correct ELSE cohort_daily.correct END, " +
    "answered = MAX(cohort_daily.answered, excluded.answered), " +
    "updated_at = excluded.updated_at"
  );
  await db.batch(entries.map((e) => st.bind(uidh, e.day, e.answered, e.correct, now)));
  return entries.length;
}

export async function handle(request, env, path, now = Date.now(), deps = {}) {
  if (!cohortEnabled(env)) return err("not-found", 404);
  const claims = await verifiedClaimsFor(request, env);
  if (!claims || !claims.sub) return err("sign-in-required", 401);
  const db = env && env.PREP_ARENA_DB;
  if (!db) return err("not-configured", 503);

  const method = request.method;
  const cleanPath = String(path || "").split("/").filter(Boolean).join("/");
  const route = method + (cleanPath ? " " + cleanPath : "");
  const uidh = uidHash(claims.sub);

  const isRead = method === "GET";
  const bucket = route === "POST create" ? "create" : isRead ? "read" : "write";
  if (await rateLimitCohort(env, uidh, bucket, now)) return err("rate-limited", 429);

  await ensureCohortTables(db);

  let b = {};
  if (method === "POST") {
    try { b = (await request.json()) || {}; } catch (e) { b = {}; }
    if (typeof b !== "object" || Array.isArray(b)) b = {};
  }

  async function currentState() {
    const member = await db.prepare("SELECT * FROM cohort_members WHERE uidh = ?").bind(uidh).first();
    if (!member) return { member: null, batch: null, memberCount: 0 };
    const batch = await db.prepare("SELECT * FROM cohort_batches WHERE id = ?").bind(member.batch_id).first();
    const cnt = batch ? await db.prepare("SELECT COUNT(*) AS c FROM cohort_members WHERE batch_id = ?").bind(batch.id).first() : null;
    return { member, batch, memberCount: (cnt && cnt.c) || 0 };
  }

  if (route === "GET" || route === "GET status") {
    const [cur, elig] = await Promise.all([
      currentState(),
      verifiedCollegeFor(env, claims, claims.sub, deps),
    ]);
    const isAdmin = !!(cur.batch && cur.batch.admin_uidh === uidh);
    return json({
      joined: !!(cur.member && cur.batch),
      eligible: { verified: elig.verified, college: elig.college, state: elig.state },
      member: pubMember(cur.member, cur.batch),
      batch: pubBatch(cur.batch, cur.memberCount, isAdmin),
    });
  }

  if (route === "POST create") {
    const elig = await verifiedCollegeFor(env, claims, claims.sub, deps);
    const owner = isOwnerClaims(env, claims);
    if (!elig.verified && !owner) return err("verified_profile_required", 403);
    const batchYear = normalizeBatchYear(b.batchYear);
    if (!batchYear) return err("bad-batch-year", 400);
    const college = owner && b.college ? cleanText(b.college, 120) : (elig.college || cleanText(b.college, 120));
    const state = owner && b.state ? cleanText(b.state, 40) : (elig.state || cleanText(b.state, 40));
    const ck = collegeKey(college);
    if (ck.length < 3) return err("verified_college_required", 403);
    const ownedCount = await db.prepare("SELECT COUNT(*) AS c FROM cohort_batches WHERE admin_uidh = ?").bind(uidh).first();
    if (ownedCount && ownedCount.c >= MAX_ADMIN_BATCHES) return err("limit", 409);

    const code = await generateUniqueBatchCode(db);
    if (!code) return err("server-error", 500);
    const id = "b_" + randomCode(10);
    const label = defaultBatchLabel(batchYear, b.label);
    const displayName = shortDisplayName(elig.fullName, uidh);
    const sk = collegeKey(state);

    await db.batch([
      db.prepare("INSERT INTO cohort_batches (id, college_key, college, state_key, state, batch_year, label, code, admin_uidh, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, ck, college, sk, state, batchYear, label, code, uidh, now),
      db.prepare("INSERT INTO cohort_members (uidh, batch_id, display_name, hidden, joined_at, updated_at) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(uidh) DO UPDATE SET batch_id = excluded.batch_id, display_name = excluded.display_name, hidden = 0, updated_at = excluded.updated_at")
        .bind(uidh, id, displayName, now, now),
    ]);

    if (Array.isArray(b.days)) {
      const cleanDays = sanitizeDailyEntries(b.days, now);
      if (cleanDays && cleanDays.length) await upsertDaily(db, uidh, cleanDays, now);
    }

    const cur = await currentState();
    return json({
      ok: true,
      batch: pubBatch(cur.batch, cur.memberCount, true),
      member: pubMember(cur.member, cur.batch),
    });
  }

  if (route === "POST join") {
    const elig = await verifiedCollegeFor(env, claims, claims.sub, deps);
    const displayName = shortDisplayName(elig.fullName, uidh);
    const rawCode = String(b.code || "").trim().toUpperCase();
    let batch = null;

    if (rawCode) {
      if (!COHORT_CODE_RE.test(rawCode)) return err("not_found", 404);
      batch = await db.prepare("SELECT * FROM cohort_batches WHERE code = ?").bind(rawCode).first();
      if (!batch) return err("not_found", 404);
    } else {
      if (!elig.verified || !elig.college) return err("verified_college_required", 403);
      const batchYear = normalizeBatchYear(b.batchYear);
      if (!batchYear) return err("bad-batch-year", 400);
      const ck = collegeKey(elig.college);
      batch = await db.prepare("SELECT * FROM cohort_batches WHERE college_key = ? AND batch_year = ? ORDER BY created_at ASC LIMIT 1")
        .bind(ck, batchYear).first();
      if (!batch) {
        const code = await generateUniqueBatchCode(db);
        if (!code) return err("server-error", 500);
        const id = "b_" + randomCode(10);
        const label = defaultBatchLabel(batchYear, b.label);
        const sk = collegeKey(elig.state || "");
        await db.prepare("INSERT INTO cohort_batches (id, college_key, college, state_key, state, batch_year, label, code, admin_uidh, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, ck, elig.college, sk, elig.state || "", batchYear, label, code, uidh, now).run();
        batch = await db.prepare("SELECT * FROM cohort_batches WHERE id = ?").bind(id).first();
      }
    }

    await db.prepare(
      "INSERT INTO cohort_members (uidh, batch_id, display_name, hidden, joined_at, updated_at) VALUES (?, ?, ?, 0, ?, ?) " +
      "ON CONFLICT(uidh) DO UPDATE SET batch_id = excluded.batch_id, display_name = excluded.display_name, hidden = 0, updated_at = excluded.updated_at"
    ).bind(uidh, batch.id, displayName, now, now).run();

    if (Array.isArray(b.days)) {
      const cleanDays = sanitizeDailyEntries(b.days, now);
      if (cleanDays && cleanDays.length) await upsertDaily(db, uidh, cleanDays, now);
    }

    const cur = await currentState();
    const isAdmin = !!(cur.batch && cur.batch.admin_uidh === uidh);
    return json({
      ok: true,
      batch: pubBatch(cur.batch, cur.memberCount, isAdmin),
      member: pubMember(cur.member, cur.batch),
    });
  }

  if (route === "POST sync") {
    const member = await db.prepare("SELECT uidh FROM cohort_members WHERE uidh = ?").bind(uidh).first();
    if (!member) return err("not_joined", 403);
    const cleanDays = sanitizeDailyEntries(b.days, now);
    if (!cleanDays) return err("bad-request", 400);
    const accepted = await upsertDaily(db, uidh, cleanDays, now);
    return json({ ok: true, accepted, week: weekStart(now) });
  }

  if (route === "GET board") {
    const cur = await currentState();
    if (!cur.member || !cur.batch) return err("not_joined", 403);
    const week = weekStart(now);
    const today = istDay(now);
    const since = istDay(now - (STREAK_LOOKBACK_DAYS + 2) * DAY);

    const { results: members } = await db.prepare(
      "SELECT uidh, display_name, hidden FROM cohort_members WHERE batch_id = ?"
    ).bind(cur.batch.id).all();

    const { results: dailyRows } = await db.prepare(
      "SELECT d.uidh, d.day, d.answered, d.correct FROM cohort_daily d " +
      "JOIN cohort_members m ON m.uidh = d.uidh " +
      "WHERE m.batch_id = ? AND d.day >= ? AND d.day <= ?"
    ).bind(cur.batch.id, since, today).all();

    const byUser = new Map();
    for (const r of dailyRows || []) {
      let u = byUser.get(r.uidh);
      if (!u) { u = { answered: 0, correct: 0, days: {} }; byUser.set(r.uidh, u); }
      u.days[r.day] = r.answered;
      if (r.day >= week && r.day <= today) {
        u.answered += r.answered;
        u.correct += r.correct;
      }
    }

    const entries = (members || []).map((m) => {
      const u = byUser.get(m.uidh);
      return {
        uidh: m.uidh,
        displayName: m.display_name,
        hidden: !!m.hidden,
        answered: u ? u.answered : 0,
        correct: u ? u.correct : 0,
        streak: u ? computeStreak(u.days, now) : 0,
      };
    });

    const { rows, me } = rankBoard(entries, uidh);
    const visibleCount = (members || []).filter((m) => !m.hidden).length;
    const isAdmin = !!(cur.batch && cur.batch.admin_uidh === uidh);
    return json({
      week,
      today,
      batch: { ...pubBatch(cur.batch, cur.memberCount, isAdmin), visibleCount },
      rows,
      me,
    });
  }

  if (route === "POST visibility") {
    const member = await db.prepare("SELECT uidh FROM cohort_members WHERE uidh = ?").bind(uidh).first();
    if (!member) return err("not_joined", 403);
    if (typeof b.hidden !== "boolean") return err("bad-request", 400);
    await db.prepare("UPDATE cohort_members SET hidden = ?, updated_at = ? WHERE uidh = ?")
      .bind(b.hidden ? 1 : 0, now, uidh).run();
    return json({ ok: true, hidden: b.hidden });
  }

  if (route === "POST leave" || route === "DELETE") {
    await db.batch(cohortDeleteStmts(db, uidh));
    return json({ ok: true, left: true });
  }

  return err("not-found", 404);
}

export async function onRequest({ request, env, params }) {
  const path = [].concat((params && params.path) || []).map(String).join("/");
  try { return await handle(request, env, path); }
  catch (e) { return err("server-error", 500); }
}
