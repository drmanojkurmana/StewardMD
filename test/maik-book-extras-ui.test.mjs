/* test/maik-book-extras-ui.test.mjs - the two offline-book switches in the MaiK model card
 * (owner 2026-11-21: "give on button just like knowledge base has"). Same control as the
 * Knowledge Base switch; meaning search is disabled, with its reason, until cancer knowledge is
 * on and the On-phone search pack is installed; turning cancer knowledge off also turns meaning
 * search off (its vectors belong to that book). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const ENGINE = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");

function load(keys = {}, pack = false) {
  const m = new Map(Object.entries(keys));
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const win = { localStorage: ls, addEventListener() {}, document: { querySelector: () => null },
    SMD_EMBED_LOCAL: { packReady: () => pack } };
  const mod = { exports: {} };
  new Function("window", "localStorage", "module", ENGINE)(win, ls, mod);
  return { E: win.SMD_MAIK_ENGINE || mod.exports, m };
}
const sw = (html, key) => html.match(new RegExp('<button[^>]*data-me-book="' + key + '"[^>]*>'))[0];

const lv = (html, v) => html.match(new RegExp('<button[^>]*data-me-booklevel="' + v + '"[^>]*>'))[0];

test("one choice, three levels (2026-11-30): Standard by default, nothing removed", () => {
  const { E } = load();
  const h = E.bookExtrasHTML();
  assert.match(h, /role="group" aria-label="Knowledge base on this phone"/);
  // real switches: settings-ui.css restyles every [role=radio] as a transparent row (no track, no green), owner 2026-11-30
  assert.doesNotMatch(h, /data-me-booklevel="[a-z]+" role="radio"/);
  assert.match(lv(h, "std"), /class="smd-nav-sw on"[^>]*role="switch" aria-checked="true"/);
  assert.match(lv(h, "onco"), /aria-checked="false"/);
  assert.match(lv(h, "guide"), /aria-checked="false"/);
  assert.doesNotMatch(h, /data-me-book="smd_maik_book_vec"/, "meaning search shows under the cancer level only");
  assert.doesNotMatch(h, /—/, "no em-dash in app text");
});

test("cancer level keeps its meaning-search switch: waits for the search pack, then can be turned on", () => {
  assert.match(load({ smd_maik_kb_onco: "1" }, false).E.bookExtrasHTML(), /Needs the On-phone search pack/);
  const on = load({ smd_maik_kb_onco: "1", smd_maik_book_vec: "1" }, true).E.bookExtrasHTML();
  assert.match(lv(on, "onco"), /smd-nav-sw on/);
  assert.match(sw(on, "smd_maik_book_vec"), /smd-nav-sw on/);
  assert.doesNotMatch(sw(on, "smd_maik_book_vec"), /disabled/);
});

test("guideline level: chosen automatically with MAiK Clinical; an explicit Standard choice wins", () => {
  const auto = load({ "stewardmd.maikPack": "maik-clinical" }, true).E.bookExtrasHTML();
  assert.match(lv(auto, "guide"), /aria-checked="true"/);
  assert.equal(load({ "stewardmd.maikPack": "clinical-kompact-v1" }, true).E.bookExtrasHTML(), auto, "Clinical Kompact V1 gets the same book");
  const off = load({ "stewardmd.maikPack": "maik-clinical", smd_maik_kb_guide1: "0" }, true).E.bookExtrasHTML();
  assert.match(lv(off, "std"), /aria-checked="true"/);
});

test("setters write the exact keys the book store and vector module read", () => {
  const { E, m } = load({}, true);
  E.setOncoBook(true); assert.equal(m.get("smd_maik_kb_onco"), "1");
  E.setBookVec(true); assert.equal(m.get("smd_maik_book_vec"), "1");
  E.setOncoBook(false); assert.equal(m.has("smd_maik_kb_onco"), false);
  E.setBookVec(false); assert.equal(m.has("smd_maik_book_vec"), false);
});

function loadWith(keys, win) {
  const m = new Map(Object.entries(keys));
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const w = { localStorage: ls, addEventListener() {}, document: { querySelector: () => null }, ...win };
  const mod = { exports: {} };
  new Function("window", "localStorage", "module", ENGINE)(w, ls, mod);
  return w.SMD_MAIK_ENGINE || mod.exports;
}
const ON = { smd_maik_kb_onco: "1", smd_maik_book_vec: "1" };
const pack = { packReady: () => true };
const kb = (name, have, st) => ({ NAME: name, installedCached: () => have, state: () => st || { downloading: false } });
const bv = (have, st) => ({ downloaded: () => have, state: () => st || { downloading: false } });

test("download lines: restart first, then a Download button for each, then 'downloaded'", () => {
  let h = loadWith(ON, { SMD_EMBED_LOCAL: pack, SMD_MAIK_KB_STORE: kb("maik-lite-kb.jsonl", true), SMD_MAIK_BOOK_VEC: bv(false) }).bookExtrasHTML();
  assert.equal((h.match(/Restart the app to finish turning this on\./g) || []).length, 2, "old book still loaded: both lines ask for a restart");
  assert.doesNotMatch(h, /data-me-bookdl/);
  h = loadWith(ON, { SMD_EMBED_LOCAL: pack, SMD_MAIK_KB_STORE: kb("maik-lite-kb-onco1.jsonl", false), SMD_MAIK_BOOK_VEC: bv(false) }).bookExtrasHTML();
  assert.match(h, /data-me-bookdl="book"/); assert.match(h, /data-me-bookdl="vec"/);
  assert.match(h, /Cancer knowledge base is not on this phone, 45 MB\./); assert.match(h, /Search data is not on this phone, 43 MB\./);
  h = loadWith(ON, { SMD_EMBED_LOCAL: pack, SMD_MAIK_KB_STORE: kb("maik-lite-kb-onco1.jsonl", false, { downloading: true, frac: 0.42 }), SMD_MAIK_BOOK_VEC: bv(true) }).bookExtrasHTML();
  assert.match(h, /Downloading cancer knowledge base, 42%/); assert.match(h, /Search data downloaded \(43 MB\)\./);
  assert.doesNotMatch(h, /—/);
});
