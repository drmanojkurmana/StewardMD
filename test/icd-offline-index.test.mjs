/* test/icd-offline-index.test.mjs — the offline ICD-10 index (icd/icd10.min.json) and icd.js's
 * window.SMD_ICD.localSearch() that reads it (see maik-engine.js icdCandidates()'s offline
 * fallback, test/maik-icd-offline.test.mjs for the engine-side wiring).
 *
 * node --test test/icd-offline-index.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DATA_PATH = fileURLToPath(new URL("../icd/icd10.min.json", import.meta.url));
const ROWS = JSON.parse(readFileSync(DATA_PATH, "utf8"));
const ICD_JS = readFileSync(new URL("../icd.js", import.meta.url), "utf8");
const CODE_RE = /^[A-Z]\d\d(\.\d)?$/;

test("icd10.min.json: array of [code,title] pairs, codes unique, sorted, WHO 4-char, well over 8000 rows", () => {
  assert.ok(Array.isArray(ROWS));
  assert.ok(ROWS.length > 8000, "row count: " + ROWS.length);
  const seen = new Set();
  let prev = "";
  for (const row of ROWS) {
    assert.ok(Array.isArray(row) && row.length === 2, "row shape: " + JSON.stringify(row));
    const [code, title] = row;
    assert.match(code, CODE_RE, "code format: " + code);
    assert.ok(title && typeof title === "string" && title.length > 0, "title present for " + code);
    assert.ok(!seen.has(code), "duplicate code: " + code);
    seen.add(code);
    assert.ok(code >= prev, "not sorted: " + prev + " before " + code);
    prev = code;
  }
});

/* Load icd.js with a stub window/document/fetch (fetch returns the REAL file from disk, so this
 * exercises the actual shipped data, not a fixture) - same loader shape as other buildless-app
 * tests (new Function("window", ..., SRC)(win, ...)). icd.js touches `document` only inside DOM
 * functions this test never calls, so a stub object is enough. */
function loadIcd() {
  const win = { document: {}, ICONS: null };
  win.fetch = async (url) => {
    assert.equal(url, "icd/icd10.min.json", "relative path, same convention as other data dirs");
    return { ok: true, json: async () => JSON.parse(readFileSync(DATA_PATH, "utf8")) };
  };
  win.window = win;
  new Function("window", "document", ICD_JS)(win, win.document);
  return win.SMD_ICD;
}

test("localSearch: code-like query prefix-matches codes", async () => {
  const SMD_ICD = loadIcd();
  const rows = await SMD_ICD.localSearch("E11", 30);
  assert.ok(rows.length > 1);
  assert.ok(rows.every((r) => r.code.indexOf("E11") === 0));
  assert.ok(rows.some((r) => r.code === "E11.9"));
});

test("localSearch: free-text query ranks by token-prefix title match, and returns the server's row shape", async () => {
  const SMD_ICD = loadIcd();
  const rows = await SMD_ICD.localSearch("type 2 diabetes", 30);
  assert.ok(rows.length > 0);
  assert.match(rows[0].code, /^E11/, "type 2 diabetes -> E11.x first, got " + rows[0].code);
  const r = rows[0];
  assert.equal(r.id, "icd10:" + r.code);
  assert.equal(r.system, "ICD-10");
  assert.equal(r.chapter, r.code.slice(0, 3));
  assert.equal(r.is_leaf, 1);
});

test("localSearch: 'cholera' returns A00.x rows", async () => {
  const SMD_ICD = loadIcd();
  const rows = await SMD_ICD.localSearch("cholera", 30);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((r) => r.code.slice(0, 3) === "A00"), "all A00.x, got " + rows.map((r) => r.code));
});

test("localSearch: limit is respected", async () => {
  const SMD_ICD = loadIcd();
  const rows = await SMD_ICD.localSearch("diabetes", 3);
  assert.equal(rows.length, 3);
});

function loadIcdDom(fetchImpl) {
  const els = new Map();
  const body = { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} };
  function makeEl(tag) {
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "", className: "", _html: "", value: "",
      style: {},
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, on) { if (on === undefined) on = !this._set.has(c); if (on) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      _attrs: {},
      _listeners: {},
      setAttribute(k, v) { this._attrs[k] = String(v); },
      getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
      addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); },
      querySelector(sel) {
        if (sel.startsWith("#")) return els.get(sel.slice(1)) || null;
        if (sel === ".icd-sys.on") return null;
        if (sel === '[data-r2="retry"]') return { addEventListener() {} };
        if (sel === '[data-r2="copy"]') return { addEventListener() {} };
        return null;
      },
      querySelectorAll() { return []; },
      focus() {},
    };
    Object.defineProperty(el, "innerHTML", {
      configurable: true,
      get() { return el._html; },
      set(v) {
        el._html = String(v);
        if (el.id === "icdBody") {
          const searchEl = makeEl("input"); searchEl.id = "icdSearch";
          const resEl = makeEl("div"); resEl.id = "icdResults";
          els.set("icdSearch", searchEl);
          els.set("icdResults", resEl);
        }
        if (el.id === "icdOverlay") {
          if (!els.has("icdBack")) { const b = makeEl("button"); b.id = "icdBack"; els.set("icdBack", b); }
          if (!els.has("icdTitle")) { const t = makeEl("div"); t.id = "icdTitle"; els.set("icdTitle", t); }
          if (!els.has("icdBody")) { const bd = makeEl("div"); bd.id = "icdBody"; els.set("icdBody", bd); }
        }
      }
    });
    return el;
  }
  const doc = {
    body,
    documentElement: { classList: { contains: () => false } },
    createElement(tag) { return makeEl(tag); },
    getElementById: (id) => els.get(id) || null
  };
  const win = {
    document: doc,
    ICONS: null,
    innerWidth: 390,
    SMD_REFUI: {
      on: () => true,
      esc: (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
      CHEV: ">", PLUS: "+",
      backHTML: () => "Back",
      searchBar: (o) => '<input id="' + o.id + '" value="' + (o.value || "") + '">',
      wireClear: () => {},
      state: (cls, t, x, act) => '<div class="' + cls + '"><b>' + t + '</b><span>' + x + '</span>' + (act ? '<button data-r2="' + act + '">Try again</button>' : '') + '</div>',
      skeleton: () => '<div class="r2-sk"></div>',
      hap: () => {},
      copy: () => Promise.resolve(true)
    },
    fetch: fetchImpl
  };
  win.window = win;
  new Function("window", "document", ICD_JS)(win, doc);
  return { SMD_ICD: win.SMD_ICD, win, els };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("UI fallback: network error on /api/icd/search falls back to icd10.min.json and labels results offline", async () => {
  const { SMD_ICD, els } = loadIcdDom(async (url) => {
    if (String(url).startsWith("/api/icd/")) throw new Error("network down");
    assert.equal(url, "icd/icd10.min.json");
    return { ok: true, json: async () => JSON.parse(readFileSync(DATA_PATH, "utf8")) };
  });
  SMD_ICD.open();
  const si = els.get("icdSearch");
  si.value = "cholera";
  si._listeners.input[0]();
  await sleep(320);
  const html = els.get("icdResults").innerHTML;
  assert.match(html, /Offline ICD-10 index/, "shows offline banner");
  assert.match(html, /class="icd-off-tag">Offline</, "labels results offline");
  assert.match(html, /A00/, "renders offline ICD-10 cholera matches");
});

test("UI fallback: timeout on /api/icd/search falls back to icd10.min.json and labels results offline", async () => {
  const { SMD_ICD, win, els } = loadIcdDom((url) => {
    if (String(url).startsWith("/api/icd/")) return sleep(300).then(() => ({ ok: true, json: async () => ({ results: [] }) }));
    return Promise.resolve({ ok: true, json: async () => JSON.parse(readFileSync(DATA_PATH, "utf8")) });
  });
  win.SMD_ICD_TIMEOUT_MS = 30;
  SMD_ICD.open();
  const si = els.get("icdSearch");
  si.value = "E11";
  si._listeners.input[0]();
  await sleep(340);
  const html = els.get("icdResults").innerHTML;
  assert.match(html, /Offline ICD-10 index/);
  assert.match(html, /E11\.9/);
  assert.match(html, /Offline/);
});

test("UI fallback: server {results:[], error:'unavailable'} falls back to icd10.min.json", async () => {
  const { SMD_ICD, els } = loadIcdDom(async (url) => {
    if (String(url).startsWith("/api/icd/")) return { ok: true, json: async () => ({ results: [], error: "unavailable" }) };
    return { ok: true, json: async () => JSON.parse(readFileSync(DATA_PATH, "utf8")) };
  });
  SMD_ICD.open();
  const si = els.get("icdSearch");
  si.value = "cholera";
  si._listeners.input[0]();
  await sleep(320);
  const html = els.get("icdResults").innerHTML;
  assert.match(html, /Offline ICD-10 index/);
  assert.match(html, /A00/);
});

test("UI fallback: openCode falls back to offline ICD-10 detail when /api/icd/code fails", async () => {
  const { SMD_ICD, els } = loadIcdDom(async (url) => {
    if (String(url).startsWith("/api/icd/")) throw new Error("network down");
    return { ok: true, json: async () => JSON.parse(readFileSync(DATA_PATH, "utf8")) };
  });
  SMD_ICD.openCode("icd10:E11.9");
  await sleep(50);
  const html = els.get("icdBody").innerHTML;
  assert.match(html, /Offline ICD-10 index/);
  assert.match(html, /E11\.9/);
  assert.match(html, /Type 2 diabetes mellitus/);
});
