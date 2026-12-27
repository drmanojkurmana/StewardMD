/* functions/_maik_kb_tables.js — Knowledge Base tables as cite2 sources (Job R).
 *
 * Loads only the kb/dist/v2 buckets the matched topics need: env.ASSETS.fetch
 * in Workers (kept in memory per isolate), the same files from disk in Node,
 * as functions/_maik_monographs.js does. Each table row and each flowchart
 * outcome/action becomes one plain sentence carrying its own citation; a row
 * whose cite is not in the topic's citations list is never used. Callers gate
 * every use on cite2 (smd_maik_cite2), so with the flag off nothing here runs. */
import { sourceTitle } from "./_maik_proof.js";
import { cleanSourceName } from "./_maik_source_names.js";
import { sectionKind, normConditionName, conditionNameVariants } from "./_maik_protocol_pick.js";

export const KB_TABLE_EXPLAIN_CAP = 3000;
// The disease reader's pending-review wording (kb-v2-loader.js NOTE), reused
// verbatim on the reference sheet for unapproved topics (Job R point 7).
export const KB_TABLE_PENDING_NOTE = "AI-drafted from cited references. Not clinician reviewed.";

// Same hash as bucketOf in kb-v2-loader.js: the bucket holding an id.
export function bucketOf(id) {
  const s = String(id || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h % 64;
}
function pad2(b) { return (b < 10 ? "0" : "") + b; }

// Display marks carry no meaning: {{hy:text}} reads as text.
export function cleanDisplayMarks(text) {
  return String(text == null ? "" : text)
    .replace(/\{\{\s*[A-Za-z][\w-]*\s*:\s*([\s\S]*?)\}\}/g, "$1")
    .replace(/\{\{([\s\S]*?)\}\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function httpsUrl(u) {
  const s = String(u || "").trim();
  if (!s) return "";
  try {
    const p = new URL(s);
    if (p.protocol !== "https:" || !p.hostname || p.username || p.password) return "";
  } catch (e) { return ""; }
  return s.slice(0, 500);
}

function citationMap(rec) {
  const byId = new Map();
  const list = rec && Array.isArray(rec.citations) ? rec.citations : [];
  list.forEach((c) => {
    if (!c || typeof c.id !== "string" || !c.id) return;
    byId.set(c.id, {
      id: c.id,
      label: String(c.label || c.id).replace(/\s+/g, " ").trim().slice(0, 200),
      kind: String(c.kind || ""),
      url: httpsUrl(c.url)
    });
  });
  return byId;
}

function oneSentence(s) {
  return String(s || "").replace(/\s+/g, " ").trim().replace(/[;\s]+$/, "") + ".";
}

/* One line per table row, never merged with another row: table title, row
 * name, unit, then each column name with its value. */
export function tableRowLines(rec) {
  const byId = citationMap(rec);
  const out = [];
  const tables = rec && Array.isArray(rec.valueTables) ? rec.valueTables : [];
  tables.forEach((vt) => {
    if (!vt || !Array.isArray(vt.rows)) return;
    const title = cleanDisplayMarks(vt.title || "Table") || "Table";
    const cols = (Array.isArray(vt.columns) ? vt.columns : []).map((c) => cleanDisplayMarks(c));
    vt.rows.forEach((row) => {
      if (!row || !byId.has(String(row.cite || ""))) return;
      const cit = byId.get(String(row.cite));
      const cells = (Array.isArray(row.cells) ? row.cells : [])
        .map((c, i) => {
          const v = cleanDisplayMarks(c && (c.text != null ? c.text : c));
          return v ? { col: cols[i] || "", v } : null;
        })
        .filter(Boolean);
      if (!cells.length) return;
      const rowName = cleanDisplayMarks(row.parameter || row.rowHeader || "Item") || "Item";
      const unit = cleanDisplayMarks(row.unit || "");
      const head = title + ": " + rowName + (unit ? " (" + unit + ")" : "");
      const body = cells.map((c) => (c.col ? c.col + ": " + c.v : c.v)).join("; ");
      const _line = oneSentence(head + ": " + body);
      // Job T: a table titled as a mistake list names the error, never advice.
      out.push({ text: sectionKind(title) === "mistake" ? "MISTAKE TO AVOID: " + _line : _line, citeId: cit.id, label: cit.label, url: cit.url, kind: "table" });
    });
  });
  return out;
}

/* One line per flowchart outcome/action node: the flow title, the decision
 * and branch leading to the node (when the path has one), then the node text.
 * The node's own citation is the line's citation. */
export function flowchartLines(rec) {
  const byId = citationMap(rec);
  const out = [];
  const flows = rec && Array.isArray(rec.flowcharts) ? rec.flowcharts : [];
  flows.forEach((fc) => {
    if (!fc || !Array.isArray(fc.nodes)) return;
    const title = cleanDisplayMarks(fc.title || "Flowchart") || "Flowchart";
    const nodes = new Map();
    fc.nodes.forEach((n) => { if (n && n.id != null) nodes.set(String(n.id), n); });
    const incoming = new Map();
    (Array.isArray(fc.edges) ? fc.edges : []).forEach((e) => {
      if (!e || e.from == null || e.to == null) return;
      const to = String(e.to);
      if (!incoming.has(to)) incoming.set(to, []);
      incoming.get(to).push(e);
    });
    fc.nodes.forEach((n) => {
      if (!n || (n.type !== "outcome" && n.type !== "action")) return;
      if (!byId.has(String(n.cite || ""))) return;
      const cit = byId.get(String(n.cite));
      const nodeText = cleanDisplayMarks(n.text || "");
      if (!nodeText) return;
      // Walk back to the nearest decision, collecting branch labels on the way.
      let decision = null;
      const branches = [];
      const seen = new Set([String(n.id)]);
      let cur = String(n.id);
      while (!decision) {
        const ins = incoming.get(cur) || [];
        if (!ins.length) break;
        const edge = ins[0];
        const fromId = String(edge.from);
        if (seen.has(fromId)) break;
        seen.add(fromId);
        const label = cleanDisplayMarks(edge.label || "");
        if (label && !/^next$/i.test(label)) branches.unshift(label);
        const fromNode = nodes.get(fromId);
        if (!fromNode) break;
        if (fromNode.type === "decision") { decision = cleanDisplayMarks(fromNode.text || ""); break; }
        cur = fromId;
      }
      let body = nodeText;
      if (decision) {
        body = "if " + decision.replace(/[?\s]+$/, "") + "?";
        if (branches.length) body += " (" + branches.join(", then ") + ")";
        body += ", " + nodeText.charAt(0).toLowerCase() + nodeText.slice(1);
      }
      const _line = oneSentence(title + ": " + body);
      // Job T: a flowchart titled as a mistake list names the error, never advice.
      out.push({ text: sectionKind(title) === "mistake" ? "MISTAKE TO AVOID: " + _line : _line, citeId: cit.id, label: cit.label, url: cit.url, kind: "flow" });
    });
  });
  return out;
}

/* Every usable line of one topic, tables first then flowcharts. */
export function expandKbTopic(id, rec) {
  if (!rec || typeof rec !== "object") return null;
  const status = String(rec.status || "");
  const lines = tableRowLines(rec).concat(flowchartLines(rec));
  return {
    id: String(id || ""),
    status,
    pendingNote: status && status !== "approved" ? KB_TABLE_PENDING_NOTE : "",
    lines
  };
}

/* ---------- bucket and index loading: ASSETS in Workers, disk in Node ---------- */
const _bucketCache = new Map(); // bucket -> { src, value }
async function loadBucketRaw(env, bucket, opts) {
  try {
    if (opts && typeof opts.loadBucket === "function") return await opts.loadBucket(bucket);
    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      const res = await env.ASSETS.fetch(new Request("https://stewardmd.in/kb/dist/v2/b" + pad2(bucket) + ".json", { method: "GET" }));
      if (!res || !res.ok) return null;
      return await res.json();
    }
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const fs = await import("node:fs/promises");
      const raw = await fs.readFile(new URL("../kb/dist/v2/b" + pad2(bucket) + ".json", import.meta.url), "utf8");
      return JSON.parse(raw);
    }
  } catch (e) { return null; }
  return null;
}

export async function loadKbTableBucket(env, bucket, opts) {
  const b = Number(bucket);
  if (!Number.isInteger(b) || b < 0 || b > 63) return null;
  if (opts && typeof opts.loadBucket === "function") return (await loadBucketRaw(env, b, opts)) || null;
  const src = (env && env.ASSETS) || null;
  const hit = _bucketCache.get(b);
  if (hit && hit.src === src) return hit.value;
  const value = (await loadBucketRaw(env, b, opts)) || null;
  // All 64 buckets parsed are about 46 MB of a 128 MB isolate: keep the 12 newest.
  if (_bucketCache.size >= 12) _bucketCache.delete(_bucketCache.keys().next().value);
  _bucketCache.set(b, { src, value });
  return value;
}

/* One topic by id (exact key, then a case-insensitive key in the same bucket). */
export async function loadKbTableTopic(env, id, opts) {
  const want = String(id || "").trim();
  if (!/^[A-Za-z0-9_-]+$/.test(want)) return null;
  const bucket = await loadKbTableBucket(env, bucketOf(want), opts);
  if (!bucket || typeof bucket !== "object") return null;
  let rec = bucket[want] || null;
  let foundId = rec ? want : null;
  if (!rec) {
    const low = want.toLowerCase();
    const key = Object.keys(bucket).find((k) => k.toLowerCase() === low);
    if (key) { rec = bucket[key]; foundId = key; }
  }
  if (!rec) return null;
  return expandKbTopic(foundId, rec);
}

function normIndex(data) {
  const arr = Array.isArray(data) ? data : (data && Array.isArray(data.topics) ? data.topics : []);
  const out = [];
  arr.forEach((t) => {
    if (!t || typeof t.id !== "string" || typeof t.name !== "string" || !t.id || !t.name) return;
    out.push({
      id: t.id,
      name: t.name,
      aliases: Array.isArray(t.aliases) ? t.aliases.map((a) => String(a || "")).filter(Boolean) : []
    });
  });
  return out;
}

let _indexMem = { key: undefined, value: null, promise: null };
export async function loadKbTableIndex(env, opts) {
  opts = opts || {};
  if (Array.isArray(opts.index)) return normIndex(opts.index);
  const src = (env && env.ASSETS) || null;
  if (_indexMem.key === src) {
    if (_indexMem.value) return _indexMem.value;
    if (_indexMem.promise) return _indexMem.promise;
  }
  _indexMem = { key: src, value: null, promise: null };
  const p = (async () => {
    try {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
        const res = await env.ASSETS.fetch(new Request("https://stewardmd.in/kb/dist/kb-table-index.json", { method: "GET" }));
        if (!res || !res.ok) return [];
        return normIndex(await res.json());
      }
      if (typeof process !== "undefined" && process.versions && process.versions.node) {
        const fs = await import("node:fs/promises");
        const raw = await fs.readFile(new URL("../kb/dist/kb-table-index.json", import.meta.url), "utf8");
        return normIndex(JSON.parse(raw));
      }
    } catch (e) { return []; }
    return [];
  })();
  _indexMem.promise = p;
  const v = await p;
  if (v && v.length) { _indexMem.value = v; _indexMem.promise = null; return v; }
  _indexMem = { key: undefined, value: null, promise: null };
  return v || [];
}

/* ---------- right topic (Job R point 3) ---------- */
function normWords(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
// Same rule as usableNames in _maik_evidence.js: short names count only when
// the topic has no name longer than four characters.
function usableNamesLocal(names) {
  const list = (names || []).filter(Boolean);
  const long = list.filter((n) => String(n).length > 4);
  return long.length ? long : list;
}
function wholeWordIn(name, text) {
  const n = normWords(name);
  if (!n) return false;
  return (" " + normWords(text) + " ").indexOf(" " + n + " ") >= 0;
}
const ID_RE = /^[A-Za-z0-9_-]+$/;

/* Bare states and generic words name no topic (Job X point 2): "Pregnancy"
 * once matched a nephrostomy page through a stray alias, so a condition
 * that is only a generic word matches nothing, alias or not. Folded forms
 * (see normConditionName) are listed folded. */
const CONDITION_GENERIC = new Set(("pregnancy pregnant sepsis shock pain fever diabetes hypertension infection injury inflammation bleeding hemorrhage dehydration obesity malnutrition insomnia anxiety depression diarrhea vomiting cough headache swelling fatigue weakness anemia constipation edema jaundice").split(" "));

/* Resolve model-named conditions to topic ids by whole normalised equality
 * (Job X point 2): a topic NAME matches before any alias, an alias shared
 * by two or more topics matches nothing, and a leading acute/chronic drops
 * only as a second try. Condition order is kept; duplicates collapse. */
export function resolveConditionTopicIds(conditions, index) {
  const list = Array.isArray(index) ? index : [];
  if (!list.length || !Array.isArray(conditions) || !conditions.length) return [];
  const byName = new Map(), byAlias = new Map(), nameOf = new Map();
  const push = (m, k, id) => { const a = m.get(k) || []; if (!a.includes(id)) a.push(id); m.set(k, a); };
  list.forEach((t) => {
    if (!t || !t.id) return;
    const nn = normConditionName(t.name);
    if (nn) { push(byName, nn, t.id); nameOf.set(t.id, nn); }
    (Array.isArray(t.aliases) ? t.aliases : []).forEach((a) => { const na = normConditionName(a); if (na) push(byAlias, na, t.id); });
  });
  const out = [], seen = new Set();
  conditions.forEach((c) => {
    if (typeof c !== "string") return;
    const variants = conditionNameVariants(c);
    if (!variants.length || variants.some((v) => CONDITION_GENERIC.has(v))) return;
    let id = null;
    for (const v of variants) {
      const names = byName.get(v) || [];
      if (names.length) { id = names[0]; break; }
      const aliases = byAlias.get(v) || [];
      if (aliases.length === 1) { id = aliases[0]; break; }
      // Two pages share the alias. "Massive haemothorax" opens the page named "Haemothorax"; a name inside every
      // title (neonatal / perinatal HIE) opens the first. "Still disease" (adult or child page) stays closed.
      const has = (x, y) => !!y && (" " + x + " ").includes(" " + y + " ");
      const inside = aliases.filter((a) => has(v, nameOf.get(a)));
      if (inside.length) { id = inside[0]; break; }
      if (aliases.length && aliases.every((a) => has(nameOf.get(a) || "", v))) { id = aliases[0]; break; }
    }
    if (id && !seen.has(String(id).toLowerCase())) { seen.add(String(id).toLowerCase()); out.push(id); }
  });
  return out;
}

/* Condition names -> topic ids, in order. "Toxoplasmosis in pregnancy" has no page of its own: the plain disease page
 * opens instead, but only when that page itself says something about pregnancy (a page silent on it could offer a
 * drug that harms the fetus). */
export async function conditionTopicIds(env, conditions, index, opts) {
  const out = [];
  for (const c of Array.isArray(conditions) ? conditions : []) {
    let ids = resolveConditionTopicIds([c], index);
    const plain = String(c || "").replace(/^(\s*(?:acute|chronic)\s+)?maternal\s+/i, "$1").replace(/\s+(?:in|during|complicating)\s+pregnancy\s*$/i, "");
    if (!ids.length && plain !== String(c || "")) {
      ids = resolveConditionTopicIds([plain], index);
      const t = ids.length ? await loadKbTableTopic(env, ids[0], opts).catch(() => null) : null;
      if (!t || !t.lines.some((l) => /pregnan/i.test(l.text))) ids = [];
    }
    ids.forEach((id) => { if (!out.includes(id)) out.push(id); });
  }
  return out;
}

/* The matched disease pages first (the caller already applied the mismatch
 * filter), then pages resolved from the model's likely conditions (Job X),
 * then pages whose usable name or alias stands whole in a picked
 * protocol's title or aliases, longest match first. At most 3 topics. */
export function resolveKbTableTopicIds(args) {
  const grounding = Array.isArray(args && args.grounding) ? args.grounding : [];
  const picked = Array.isArray(args && args.pickedRecords) ? args.pickedRecords : [];
  const index = Array.isArray(args && args.index) ? args.index : [];
  const out = [], seen = new Set();
  const add = (id) => {
    const s = String(id || "").trim();
    if (!s || !ID_RE.test(s) || seen.has(s)) return false;
    if (seen.has(s.toLowerCase())) return false;
    seen.add(s); seen.add(s.toLowerCase());
    out.push(s);
    return true;
  };
  grounding.forEach((g) => { if (g && g.diseaseId) add(g.diseaseId); });
  if (out.length < 3 && index.length) {
    // A grounding entry with a name but no id resolves through the index.
    grounding.forEach((g) => {
      if (out.length >= 3 || !g || g.diseaseId || !g.name) return;
      const hit = index.find((t) => normWords(t.name) === normWords(g.name));
      if (hit) add(hit.id);
    });
  }
  if (out.length < 3) {
    // Job X point 3: resolved condition topic ids (or raw condition names
    // resolved here against the index) sit after the matched pages and
    // before anything found through a protocol.
    let cIds = [];
    if (Array.isArray(args && args.conditionIds)) cIds = args.conditionIds;
    else if (Array.isArray(args && args.conditionTopicIds)) cIds = args.conditionTopicIds;
    if (!cIds.length && Array.isArray(args && args.conditions) && index.length) cIds = resolveConditionTopicIds(args.conditions, index);
    cIds.forEach((id) => { if (out.length < 3) add(id); });
  }
  if (out.length < 3 && picked.length && index.length) {
    const cands = [];
    picked.forEach((rec, pi) => {
      if (!rec) return;
      const protoText = [rec.title].concat(Array.isArray(rec.aliases) ? rec.aliases : []).filter(Boolean).join("\n");
      if (!normWords(protoText)) return;
      index.forEach((entry) => {
        if (!entry || !entry.id) return;
        let best = 0;
        usableNamesLocal([entry.name].concat(Array.isArray(entry.aliases) ? entry.aliases : [])).forEach((nm) => {
          const len = normWords(nm).length;
          if (len > best && wholeWordIn(nm, protoText)) best = len;
        });
        if (best) cands.push({ id: entry.id, len: best, pi });
      });
    });
    cands.sort((a, b) => (b.len - a.len) || (a.pi - b.pi) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    cands.forEach((c) => { if (out.length < 3) add(c.id); });
  }
  return out.slice(0, 3);
}

/* ---------- grouping and selection (Job R points 2, 4, 5) ---------- */
/* Lines sharing one citation in one topic are one reference whose passages
 * stay separate sentences. The source title is the row's own citation label
 * through the neutral sourceTitle naming; the link rides only when https. */
export function groupKbTableLines(topic, lines) {
  const list = Array.isArray(lines) ? lines : [];
  const groups = new Map();
  const order = [];
  list.forEach((ln) => {
    if (!ln || !ln.text || !ln.citeId) return;
    let g = groups.get(ln.citeId);
    if (!g) {
      g = {
        title: cleanSourceName(ln.label) || sourceTitle(ln.label || ln.citeId, ""),
        url: ln.url || "",
        pmid: "", site: "", year: "", pubtype: "", pubTypes: [],
        kind: "kb",
        kbTable: true,
        topicId: topic && topic.id ? String(topic.id) : "",
        citeId: String(ln.citeId),
        refs: [[cleanSourceName(ln.label) || String(ln.label || ln.citeId), ln.url || ""]],
        pendingNote: (topic && topic.pendingNote) || "",
        _lines: []
      };
      groups.set(ln.citeId, g);
      order.push(g);
    }
    if (g._lines.indexOf(ln.text) < 0) g._lines.push(ln.text);
  });
  return order.map((g) => ({
    title: g.title,
    url: g.url,
    pmid: "", site: "", year: "", pubtype: "", pubTypes: [],
    kind: "kb",
    kbTable: true,
    topicId: g.topicId,
    citeId: g.citeId,
    refs: g.refs,
    pendingNote: g.pendingNote,
    // Every line of the group, so the check can pick the closest row from
    // the whole topic in both steps (Job Q fullParts pattern).
    fullParts: g._lines.slice(),
    text: g._lines.join(" ").slice(0, 12000)
  })).filter((s) => s.text.length >= 8);
}

const FIT_STOP = new Set(("about above after again against also among before being below between both could during each either every first from have having here however into itself many might more most much must never none only other others over patient patients should since some such than that their them then there these they this those through thus under until used using very well were what when where which while with within without would dose doses daily days week weeks month months year years clinical consider recommended treatment therapy management give gives start starts use uses").split(" "));
function fitTokens(t) {
  const out = new Set();
  String(t || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(/\s+/).forEach((w) => {
    let x = w;
    if (x.length > 4 && x.endsWith("ies")) x = x.slice(0, -3) + "y";
    else if (x.length > 4 && x.endsWith("s") && !x.endsWith("ss")) x = x.slice(0, -1);
    if (x.length >= 4 && !FIT_STOP.has(x) && !/^\d+$/.test(x)) out.add(x);
  });
  return out;
}

/* The lines that fit the question best, whole, within the char cap. Ties
 * keep file order, so the same question always picks the same lines. */
export function selectKbTableLines(topics, question, cap) {
  const limit = Math.max(1, Number(cap) || KB_TABLE_EXPLAIN_CAP);
  const qTok = fitTokens(question);
  const qNum = new Set(String(question || "").match(/\d+(?:\.\d+)?/g) || []);
  const ranked = [];
  (Array.isArray(topics) ? topics : []).forEach((topic, ti) => {
    (topic && Array.isArray(topic.lines) ? topic.lines : []).forEach((ln, li) => {
      if (!ln || !ln.text) return;
      let score = 0;
      const lt = fitTokens(ln.text);
      qTok.forEach((w) => { if (lt.has(w)) score += 1; });
      (String(ln.text).match(/\d+(?:\.\d+)?/g) || []).forEach((n) => { if (qNum.has(n)) score += 3; });
      ranked.push({ topic, ln, ti, li, score });
    });
  });
  ranked.sort((a, b) => (b.score - a.score) || (a.ti - b.ti) || (a.li - b.li));
  const taken = [];
  let used = 0;
  ranked.forEach((r) => {
    const add = r.ln.text.length + (taken.length ? 1 : 0);
    if (used + add <= limit) { taken.push(r); used += add; }
  });
  const byTopic = new Map();
  taken.forEach((r) => {
    if (!byTopic.has(r.topic)) byTopic.set(r.topic, []);
    byTopic.get(r.topic).push(r.ln);
  });
  return byTopic;
}

async function loadResolvedTopics(env, args, opts) {
  const index = Array.isArray(opts && opts.index) ? normIndex(opts.index) : await loadKbTableIndex(env, opts);
  const ids = resolveKbTableTopicIds({ grounding: args && args.grounding, pickedRecords: args && args.pickedRecords, index, conditionIds: args && args.conditionIds, conditionTopicIds: args && args.conditionTopicIds, conditions: args && args.conditions });
  const topics = [];
  await Promise.all(ids.map(async (id) => {
    try {
      const t = await loadKbTableTopic(env, id, opts);
      if (t && t.lines.length) topics.push(t);
    } catch (e) {}
  }));
  // Promise completion order must not reorder topics: restore resolve order.
  const pos = new Map(ids.map((id, i) => [id.toLowerCase(), i]));
  topics.sort((a, b) => ((pos.get(String(a.id).toLowerCase()) ?? 99) - (pos.get(String(b.id).toLowerCase()) ?? 99)));
  return topics;
}

/* /explain sources: the best-fitting rows only, at most KB_TABLE_EXPLAIN_CAP
 * characters in all, grouped by citation. */
export async function kbTableSourcesForExplain(env, args, opts) {
  const topics = await loadResolvedTopics(env, args, opts);
  if (!topics.length) return [];
  const picked = selectKbTableLines(topics, args && args.question, KB_TABLE_EXPLAIN_CAP);
  const out = [];
  topics.forEach((t) => {
    const lines = picked.get(t) || [];
    if (lines.length) out.push(...groupKbTableLines(t, lines));
  });
  return out;
}

/* /cite sources: every usable row of the loaded topics, grouped by citation,
 * each line kept whole in fullParts for closest-row picks in both steps. */
export async function kbTableSourcesForCheck(env, args, opts) {
  const topics = await loadResolvedTopics(env, args, opts);
  const out = [];
  topics.forEach((t) => { out.push(...groupKbTableLines(t, t.lines)); });
  return out;
}

