/* StewardMD — Government Health Schemes: D1 data access (repository).
 *
 * All SQL for the govschemes module lives here so the route handler stays thin. Binding:
 * env.GOVSCHEMES_DB (Cloudflare D1, "stewardmd-govschemes"). Mirrors functions/_updates_repo.js:
 * every read checks hasDb() first and degrades to an empty result rather than throwing when the
 * binding is absent (route layer adds the {error:"unavailable"} flag — see functions/api/schemes/).
 *
 * Public, non-PHI reference data (govt scheme package masters) — no write path here yet
 * (Phase 1 ingestion writes via scripts/govschemes/*, not this API).
 */
export function hasDb(env) { return !!env.GOVSCHEMES_DB; }
function db(env) { return env.GOVSCHEMES_DB; }

/* ---------------- pure helpers (unit-tested, no D1 involved) ---------------- */

// FTS5 prefix-match string: lowercase [a-z0-9]+ tokens, each "tok*", joined by space.
// Mirrors worker/src/index.js ftsQuery() exactly (same tokenizer contract as drugs_fts).
export function ftsQuery(q) {
  const tokens = (q || "").toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!tokens.length) return null;
  return tokens.map(function (t) { return t + "*"; }).join(" ");
}

// A query that looks like a native government code ("S7.1.5.1", "BM001A") rather than a
// free-text procedure name: contains a digit or a dot.
export function isCodeLike(q) {
  const s = String(q || "");
  return /[0-9]/.test(s) || s.indexOf(".") >= 0;
}

// Clamp a limit param to 1..100; unparsable input defaults to 20.
export function clampLimit(n) {
  const v = parseInt(n, 10);
  if (!isFinite(v) || isNaN(v)) return 20;
  return Math.max(1, Math.min(100, v));
}

// Normalise a treatment name for cross-state grouping in /compare (trim, lowercase, collapse spaces).
export function normaliseName(s) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/* ---------------- package search ---------------- */

const PKG_COLS =
  "p.id AS package_id, j.name AS state, j.id AS state_id, s.name AS scheme, s.id AS scheme_id, " +
  "sv.version_label AS version_label, p.speciality_code, p.speciality_name, p.package_code, p.package_name, " +
  "p.treatment_code, p.treatment_name, p.treatment_type, p.package_amount, p.rate_tier";

const EXACT_JOIN =
  "packages p JOIN scheme_versions sv ON sv.id = p.scheme_version_id " +
  "JOIN schemes s ON s.id = sv.scheme_id JOIN jurisdictions j ON j.id = s.jurisdiction_id";

const FTS_JOIN =
  "packages_fts f JOIN packages p ON p.rowid = f.rowid " +
  "JOIN scheme_versions sv ON sv.id = p.scheme_version_id " +
  "JOIN schemes s ON s.id = sv.scheme_id JOIN jurisdictions j ON j.id = s.jurisdiction_id";

async function runRows(env, sql, binds) {
  const rs = await db(env).prepare(sql).bind(...binds).all();
  return rs.results || [];
}

// opts = { q, stateId, limit }. Exact treatment_code hits (when q looks like a code) are unioned
// ahead of FTS prefix hits and deduped by package_id — a code lookup should never be shadowed by
// a looser text match.
export async function searchPackages(env, opts) {
  opts = opts || {};
  if (!hasDb(env)) return [];
  const q = String(opts.q || "").trim();
  const stateId = opts.stateId || "";
  const limit = clampLimit(opts.limit);
  const rows = [];
  const seen = {};

  if (isCodeLike(q)) {
    let sql = "SELECT " + PKG_COLS + " FROM " + EXACT_JOIN + " WHERE upper(p.treatment_code) = upper(?)";
    const binds = [q];
    if (stateId) { sql += " AND j.id = ?"; binds.push(stateId); }
    sql += " LIMIT ?"; binds.push(limit);
    for (const r of await runRows(env, sql, binds)) {
      if (!seen[r.package_id]) { seen[r.package_id] = 1; rows.push(r); }
    }
  }

  const match = ftsQuery(q);
  if (match && rows.length < limit) {
    let sql = "SELECT " + PKG_COLS + " FROM " + FTS_JOIN + " WHERE packages_fts MATCH ?";
    const binds = [match];
    if (stateId) { sql += " AND j.id = ?"; binds.push(stateId); }
    sql += " ORDER BY rank LIMIT ?"; binds.push(limit);
    for (const r of await runRows(env, sql, binds)) {
      if (!seen[r.package_id]) { seen[r.package_id] = 1; rows.push(r); if (rows.length >= limit) break; }
    }
  }

  return rows.slice(0, limit);
}

// Same match set as searchPackages (no state filter, a higher internal cap), grouped by
// normaliseName(treatment_name) so one procedure shows every state's row side by side.
export async function comparePackages(env, q, cap) {
  const rows = await searchPackages(env, { q, limit: cap || 100 });
  const groups = {}, order = [];
  for (const r of rows) {
    const key = normaliseName(r.treatment_name);
    if (!groups[key]) { groups[key] = []; order.push(key); }
    groups[key].push(r);
  }
  return order.map(function (key) { return { treatment_name_normalised: key, rows: groups[key] }; });
}

/* ---------------- jurisdictions ---------------- */

export async function listJurisdictions(env) {
  if (!hasDb(env)) return [];
  const sql =
    "SELECT j.id, j.name, j.type, " +
    "(SELECT COUNT(*) FROM schemes s WHERE s.jurisdiction_id = j.id) AS schemes, " +
    "(SELECT COUNT(*) FROM packages p JOIN scheme_versions sv ON sv.id = p.scheme_version_id " +
    "JOIN schemes s2 ON s2.id = sv.scheme_id WHERE s2.jurisdiction_id = j.id) AS packages " +
    "FROM jurisdictions j ORDER BY j.name ASC";
  const rs = await db(env).prepare(sql).all();
  return (rs.results || []).map(function (r) {
    return { id: r.id, name: r.name, type: r.type, schemes: r.schemes || 0, packages: r.packages || 0 };
  });
}

/* ---------------- browse: schemes (branches) within a jurisdiction ---------------- */

export async function listSchemes(env, jurisdictionId) {
  if (!hasDb(env)) return [];
  const sql =
    "SELECT s.id, s.name, s.authority, " +
    "(SELECT COUNT(*) FROM packages p JOIN scheme_versions sv ON sv.id = p.scheme_version_id " +
    "WHERE sv.scheme_id = s.id) AS packages " +
    "FROM schemes s WHERE s.jurisdiction_id = ? ORDER BY s.name ASC";
  const rs = await db(env).prepare(sql).bind(jurisdictionId).all();
  return (rs.results || []).map(function (r) {
    return { id: r.id, name: r.name, authority: r.authority || "", packages: r.packages || 0 };
  });
}

/* ---------------- browse: specialities (categories) within a jurisdiction/scheme ---------------- */

// Buckets packages with no speciality_name under a single "Other" pseudo-category (id "") so
// the category grid stays complete rather than silently dropping ~1/3 of packages that predate
// speciality tagging in their source (see govschemes_verified_sources_* notes).
export async function listSpecialities(env, opts) {
  if (!hasDb(env)) return [];
  opts = opts || {};
  const binds = [];
  let sql =
    "SELECT p.speciality_code, p.speciality_name, COUNT(*) AS packages FROM packages p " +
    "JOIN scheme_versions sv ON sv.id = p.scheme_version_id JOIN schemes s ON s.id = sv.scheme_id " +
    "WHERE 1=1";
  if (opts.jurisdictionId) { sql += " AND s.jurisdiction_id = ?"; binds.push(opts.jurisdictionId); }
  if (opts.schemeId) { sql += " AND s.id = ?"; binds.push(opts.schemeId); }
  sql += " GROUP BY p.speciality_name ORDER BY p.speciality_name = '' ASC, packages DESC";
  const rs = await db(env).prepare(sql).bind(...binds).all();
  return (rs.results || []).map(function (r) {
    return { code: r.speciality_code || "", name: r.speciality_name || "Other / uncategorised", packages: r.packages || 0 };
  });
}

/* ---------------- browse: paginated package list (no free text) ---------------- */

// opts = { jurisdictionId, schemeId, speciality, limit, offset }. speciality is matched by name
// (empty string means the "Other / uncategorised" bucket, matching listSpecialities' grouping),
// omitted entirely means no speciality filter. Ordered by name so paging is stable.
export async function browsePackages(env, opts) {
  if (!hasDb(env)) return { rows: [], total: 0 };
  opts = opts || {};
  const binds = [];
  let where = " WHERE 1=1";
  if (opts.jurisdictionId) { where += " AND j.id = ?"; binds.push(opts.jurisdictionId); }
  if (opts.schemeId) { where += " AND s.id = ?"; binds.push(opts.schemeId); }
  if (opts.speciality != null) { where += " AND p.speciality_name = ?"; binds.push(opts.speciality); }

  const countSql = "SELECT COUNT(*) AS total FROM " + EXACT_JOIN + where;
  const totalRow = await db(env).prepare(countSql).bind(...binds).first();
  const total = (totalRow && totalRow.total) || 0;

  const limit = clampLimit(opts.limit);
  const offset = Math.max(0, parseInt(opts.offset, 10) || 0);
  const sql = "SELECT " + PKG_COLS + " FROM " + EXACT_JOIN + where +
    " ORDER BY p.treatment_name ASC LIMIT ? OFFSET ?";
  const rows = await runRows(env, sql, binds.concat([limit, offset]));
  return { rows, total };
}

/* ---------------- package detail ---------------- */

// Full package row + its scheme/state context + source provenance. Returns null when the id
// doesn't exist (route layer turns that into 404 — not a DB error, so not fail-safe-degraded).
export async function getPackageById(env, id) {
  if (!hasDb(env)) return null;
  const sql =
    "SELECT p.*, sv.version_label AS version_label, sv.source_id AS source_id, " +
    "s.id AS scheme_id, s.name AS scheme, s.authority AS scheme_authority, " +
    "j.id AS state_id, j.name AS state FROM " + EXACT_JOIN + " WHERE p.id = ?";
  const r = await db(env).prepare(sql).bind(id).first();
  if (!r) return null;
  let source = null;
  if (r.source_id) {
    source = await db(env).prepare(
      "SELECT url, authority, retrieved_ts, verification_status FROM sources WHERE id = ?"
    ).bind(r.source_id).first();
  }
  const icdCodes = await getPackageIcdCodes(env, r.id, r.icd_code);
  return { row: r, source: source || null, icd_codes: icdCodes };
}

/* ---------------- package <-> ICD crosswalk (bidirectional) ----------------
 * package_icd_codes (functions/db/govschemes_icd_crosswalk.sql) holds every
 * applicable ICD code per package; packages.icd_code is the legacy single
 * text column. Reads merge both and fail safe to the legacy column when the
 * crosswalk table has not been migrated yet. Only source-published codes are
 * populated automatically — unmapped packages stay unmapped until a reviewed
 * name -> ICD mapping exists; nothing here guesses a diagnosis code. */

// Split a legacy icd_code field ("E11.9, I10", "E11.9; I10", "-") into clean
// upper-case codes, placeholders dropped, duplicates removed, order kept.
export function splitIcdCodes(raw) {
  const parts = String(raw || "").split(/[,;/\s]+/);
  const out = [], seen = {};
  for (const part of parts) {
    const code = part.trim().toUpperCase();
    if (code.length < 2) continue;
    if (code === "-" || code === "--" || code === "NA" || code === "N/A" ||
        code === "NULL" || code === "XXX") continue;
    if (!seen[code]) { seen[code] = 1; out.push(code); }
  }
  return out;
}

// system filter: '' (any), 'ICD-10', 'ICD-11', 'source' - anything else is no filter.
export function normIcdSystem(s) {
  const v = String(s || "").trim().toUpperCase();
  if (v === "ICD-10" || v === "ICD10") return "ICD-10";
  if (v === "ICD-11" || v === "ICD11") return "ICD-11";
  if (v === "SOURCE") return "source";
  return "";
}

function icdSystemFor(code) {
  return /^[A-Z]/.test(code) ? "ICD-10" : "source";
}

// All ICD codes for one package: crosswalk rows first, then any legacy
// icd_code values not yet migrated. Returns [{icd_system, icd_code, source,
// confidence}]. Never throws - a missing crosswalk table degrades to legacy.
export async function getPackageIcdCodes(env, packageId, legacyRaw) {
  const out = [], seen = {};
  function add(system, code, source, confidence) {
    const key = system + "|" + code;
    if (seen[key]) return;
    seen[key] = 1;
    out.push({ icd_system: system, icd_code: code, source: source, confidence: confidence });
  }
  if (hasDb(env) && packageId) {
    try {
      const rows = await runRows(env,
        "SELECT icd_system, icd_code, source, confidence FROM package_icd_codes WHERE package_id = ? ORDER BY icd_system, icd_code",
        [packageId]);
      for (const r of rows) add(r.icd_system, r.icd_code, r.source, r.confidence);
    } catch (e) { /* crosswalk not migrated yet - legacy column below still answers */ }
  }
  for (const code of splitIcdCodes(legacyRaw)) {
    add(icdSystemFor(code), code, "source_published", "published");
  }
  return out;
}

// Reverse lookup: scheme packages applicable to an ICD code. Match rule
// (documented, deliberate): the exact code, plus its children - codes that
// start with "<code>." (E11 matches E11 and E11.9, not E110 or E12).
// Crosswalk hits first, then legacy icd_code hits not yet migrated, deduped
// by package_id. Each row carries matched_icd_code / matched_icd_system.
export async function searchPackagesByIcd(env, opts) {
  opts = opts || {};
  if (!hasDb(env)) return [];
  const code = String(opts.code || "").trim().toUpperCase();
  if (code.length < 2) return [];
  const system = normIcdSystem(opts.system);
  const limit = clampLimit(opts.limit);
  const rows = [], seen = {};

  try {
    let sql = "SELECT " + PKG_COLS + ", x.icd_code AS matched_icd_code, x.icd_system AS matched_icd_system FROM " +
      "package_icd_codes x JOIN packages p ON p.id = x.package_id " +
      "JOIN scheme_versions sv ON sv.id = p.scheme_version_id " +
      "JOIN schemes s ON s.id = sv.scheme_id JOIN jurisdictions j ON j.id = s.jurisdiction_id " +
      "WHERE (upper(x.icd_code) = upper(?) OR upper(x.icd_code) LIKE upper(?) || '.%')";
    const binds = [code, code];
    if (system) { sql += " AND x.icd_system = ?"; binds.push(system); }
    sql += " ORDER BY j.name, p.treatment_name LIMIT ?";
    binds.push(limit);
    for (const r of await runRows(env, sql, binds)) {
      if (!seen[r.package_id]) { seen[r.package_id] = 1; rows.push(r); }
    }
  } catch (e) { /* crosswalk not migrated yet - legacy query below still answers */ }

  if (rows.length < limit) {
    let sql = "SELECT " + PKG_COLS + ", upper(trim(p.icd_code)) AS matched_icd_code FROM " + EXACT_JOIN +
      " WHERE (upper(trim(p.icd_code)) = upper(?) OR upper(trim(p.icd_code)) LIKE upper(?) || '.%' " +
      "OR upper(p.icd_code) LIKE '%,' || upper(?) OR upper(p.icd_code) LIKE '%, ' || upper(?) " +
      "OR upper(p.icd_code) LIKE '%;' || upper(?) OR upper(p.icd_code) LIKE '%; ' || upper(?))";
    const binds = [code, code, code, code, code, code];
    sql += " ORDER BY j.name, p.treatment_name LIMIT ?";
    binds.push(limit);
    for (const r of await runRows(env, sql, binds)) {
      if (!seen[r.package_id]) {
        seen[r.package_id] = 1;
        r.matched_icd_system = icdSystemFor(code);
        rows.push(r);
        if (rows.length >= limit) break;
      }
    }
  }

  return rows.slice(0, limit);
}
