/* Alerts page (bell): clean card text + weekly Notifications picks (2026-12-16).
 * Before: Notifications cards showed raw markdown (**bold**, "* " bullets) cut at a fixed 240 characters,
 * mid-word, and the tab only listed items published by hand, so it stayed on July.
 * Now: plain-text previews cut at a sentence or word boundary, the link reads "Reference", and a Monday job
 * adds the week's most important new crawl items to the tab. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { plainText, teaser } from "../functions/_updates_util.js";
import * as repo from "../functions/_updates_repo.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Real summaries from the screenshot (shape the summarizer writes: bold lead, bold colon-headings, bullets).
const ENSI = "A recent trial investigated **ensitrelvir** for preventing symptomatic COVID-19 in household contacts exposed to an infected individual.\n\n**Prophylaxis Efficacy:**\n* A 5-day course of oral ensitrelvir significantly reduced the risk of developing COVID-19.\n• **Safety:** well tolerated, with mostly mild adverse events.";
const GOLD = "The 2026 GOLD Report introduces significant updates to COPD management. **Key Changes:** * **Exacerbation Threshold:** Criteria for GOLD A, B, and E categories adjusted; **one moderate or severe exacerbation** now prompts consideration for treatment escalation in more patients than before.";
const DENGUE = "India's **first dengue vaccine**, Qdenga®, has received marketing authorisation from CDSCO for preventing dengue disease.\n**Vaccine Details:**\n• **Qdenga®:** Live, attenuated, tetravalent dengue vaccine.\n• **Indication:** Prevention of dengue disease in people aged 4 years and older.";
const SAMPLES = [ENSI, GOLD, DENGUE, "Short and plain.", "# Heading\n- one\n- two\n1. three", "Use [the label](https://x.example) and *this* term."];

function wordsOf(s) { return new Set(String(s).replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter(Boolean)); }

test("plainText removes the markdown the summarizer writes", () => {
  for (const s of SAMPLES) {
    const t = plainText(s);
    assert.doesNotMatch(t, /\*\*/, "no bold markers: " + t);
    assert.doesNotMatch(t, /(^|\s)[*•#]\s/, "no bullet or heading marks: " + t);
    assert.doesNotMatch(t, /\n/, "one running line");
  }
  assert.match(plainText(ENSI), /investigated ensitrelvir for/);
  assert.match(plainText(ENSI), /Prophylaxis Efficacy: A 5-day course/);
  assert.equal(plainText("Use [the label](https://x.example) and *this* term."), "Use the label and this term.");
});

test("teaser never cuts inside a word, and marks a cut with an ellipsis", () => {
  for (const s of SAMPLES) {
    for (const n of [60, 120, 180, 240, 280]) {
      const t = teaser(s, n), full = plainText(s);
      assert.ok(t.length <= n + 1, `length ${t.length} <= ${n}`);
      if (t === full) continue;
      assert.ok(/[.!?]$/.test(t) || t.endsWith("…"), "ends on a sentence or an ellipsis: " + t);
      const fullWords = wordsOf(full);
      for (const w of wordsOf(t.replace(/…$/, ""))) assert.ok(fullWords.has(w), `"${w}" is a whole word of the summary (n=${n})`);
    }
  }
  assert.equal(teaser(ENSI, 180), "A recent trial investigated ensitrelvir for preventing symptomatic COVID-19 in household contacts exposed to an infected individual.");
  assert.ok(teaser(GOLD, 180).endsWith("…"));
});

test("feed rows carry a clean preview built from the full summary, also for rows stored before the fix", () => {
  // Stored the old way: body = first 240 characters of the markdown, cut mid-word.
  const item = repo.rowToItem({ id: "u1", title: "Ensitrelvir", body: ENSI.slice(0, 240), summary: ENSI, type: "trial", published_ts: 1 });
  assert.doesNotMatch(item.body, /\*\*/);
  assert.ok(item.body.length <= 241);
  assert.ok(/[.!?…]$/.test(item.body), item.body);
  assert.equal(item.summary, ENSI, "the detail page still gets the full formatted summary");
});

function mockDb(rows) {
  const st = { sqls: [], binds: [], batches: [] };
  const stmt = (sql) => ({ sql, bind(...b) { st.binds.push({ sql, b }); return Object.assign(stmt(sql), { _b: b }); }, all: async () => ({ results: rows }), first: async () => rows[0] || null, run: async () => ({}) });
  return { st, prepare(sql) { st.sqls.push(sql); return stmt(sql); }, batch: async (list) => { st.batches.push(list.map((x) => ({ sql: x.sql, b: x._b }))); return []; } };
}

test("Notifications feed (notices=1) lists hand-published items plus the weekly picks", async () => {
  const d = mockDb([]);
  await repo.getFeed({ UPDATES_DB: d }, { notices: "1", limit: 50 });
  const q = d.st.sqls.find((s) => /FROM updates WHERE/.test(s));
  assert.match(q, /\(auto = 0 OR id IN \(SELECT update_id FROM update_notices\)\)/);
  assert.ok(d.st.batches.length >= 1 && d.st.batches[0].some((x) => /CREATE TABLE IF NOT EXISTS update_notices/.test(x.sql)), "table made on first use");
  // the plain auto=0 filter still works for older app builds
  const d2 = mockDb([]);
  await repo.getFeed({ UPDATES_DB: d2 }, { auto: "0", limit: 50 });
  assert.match(d2.st.sqls.find((s) => /FROM updates WHERE/.test(s)), /auto = \?/);
});

test("weekly pick: newest crawl items from enabled registry sources, most important first, at most 5", async () => {
  const now = Date.UTC(2026, 11, 21, 6, 0, 0);   // Monday 06:00 UTC, the digest cron
  const rows = [
    { id: "n1", importance: "normal", published_ts: now - 1000 },
    { id: "h1", importance: "high", published_ts: now - 5000 },
    { id: "c1", importance: "critical", published_ts: now - 9000 },
    { id: "h2", importance: "high", published_ts: now - 2000 },
    { id: "n2", importance: "normal", published_ts: now - 3000 },
    { id: "n3", importance: "normal", published_ts: now - 4000 },
    { id: "n4", importance: "normal", published_ts: now - 6000 },
  ];
  const d = mockDb(rows);
  const res = await repo.pickWeeklyNotices({ UPDATES_DB: d }, { now });
  assert.equal(res.ok, true);
  assert.deepEqual(res.picked, ["c1", "h2", "h1", "n1", "n2"]);
  assert.equal(res.week, "2026-W52");
  const sel = d.st.binds.find((x) => /SELECT u\.\* FROM updates u JOIN sources s/.test(x.sql));
  assert.match(sel.sql, /s\.enabled = 1/, "only curated, enabled sources");
  assert.match(sel.sql, /u\.auto = 1/);
  assert.match(sel.sql, /u\.official_url != ''/, "every pick has a reference link");
  assert.match(sel.sql, /NOT IN \(SELECT update_id FROM update_notices\)/, "never picked twice");
  assert.equal(sel.b[0], now - 7 * 86400000, "stored in the last 7 days");
  assert.equal(sel.b[1], now - 60 * 86400000, "and published in the last 60 days");
  const ins = d.st.batches.find((b) => b.some((x) => /INSERT OR IGNORE INTO update_notices/.test(x.sql)));
  assert.equal(ins.length, 5);
  assert.deepEqual(ins[0].b, ["c1", "2026-W52", now]);
});

test("weekly pick with nothing new adds nothing", async () => {
  const d = mockDb([]);
  const res = await repo.pickWeeklyNotices({ UPDATES_DB: d }, { now: Date.now() });
  assert.deepEqual(res.picked, []);
  assert.ok(!d.st.batches.some((b) => b.some((x) => /INSERT/.test(x.sql))));
});

test("the Monday digest cron runs the weekly pick; the worker already fires it", () => {
  const api = readFileSync(join(ROOT, "functions/api/updates/[[path]].js"), "utf8");
  const dg = api.slice(api.indexOf('method === "POST" && head === "digest"'));
  assert.match(dg.slice(0, 600), /pickWeeklyNotices\(env\)/);
  const worker = readFileSync(join(ROOT, "worker/src/index.js"), "utf8");
  assert.match(worker, /event\.cron === "0 6 \* \* 1" \? "\/api\/updates\/digest"/);
  assert.match(readFileSync(join(ROOT, "worker/wrangler.jsonc"), "utf8"), /"0 6 \* \* 1"/);
});

// The app (home.js, ES5) has its own copy of the cleaner; it must give the same text as the server.
function appFns() {
  const src = readFileSync(join(ROOT, "home.js"), "utf8");
  const a = src.indexOf("  function nPlain(src) {"), b = src.indexOf("  var _feedPrevSeen");
  assert.ok(a > 0 && b > a, "nPlain/nTeaser found in home.js");
  return new Function(src.slice(a, b) + "\nreturn { nPlain: nPlain, nTeaser: nTeaser };")();
}

test("the app's card cleaner matches the server's", () => {
  const f = appFns();
  for (const s of SAMPLES) {
    assert.equal(f.nPlain(s), plainText(s));
    for (const n of [120, 180, 280]) assert.equal(f.nTeaser(s, n), teaser(s, n));
  }
});

test("Notifications cards: Reference link, clean preview, tap opens the update, weekly feed", () => {
  const src = readFileSync(join(ROOT, "home.js"), "utf8");
  assert.doesNotMatch(src, /Read source/);
  const a = src.indexOf("  function nItemHTML(it) {");
  const body = src.slice(a, src.indexOf("  function renderNotices()", a));
  assert.match(body, />Reference</);
  assert.match(body, /nTeaser\(it\.summary \|\| it\.body, 280\)/);
  assert.match(body, /data-uid=/);
  assert.match(src, /NOTIF_API \+ "\?notices=1&limit=50"/);
});
