// test/lazy-boot.test.mjs - smd_lazy_boot (lazy-boot.js): DEFAULT OFF writes the exact same defer
// tags; ON defers module scripts until first open, preserves sign-out wipes & beta notice, and retries cleanly.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../lazy-boot.js", import.meta.url), "utf8");
const BETA_SRC = readFileSync(new URL("../experimental-beta-notice.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function boot({ ls = {}, search = "", failSrc = null, onAppend = null } = {}) {
  const written = [], appended = [], listeners = {}, deletedIdb = [];
  const storage = { ...ls };
  const doc = {
    readyState: "complete",
    body: {},
    write(h) { written.push(h); },
    querySelector() { return null; },
    createElement(tag) {
      return { tag, async: true, onload: null, onerror: null, src: "", rel: "", href: "", setAttribute() {} };
    },
    head: {
      appendChild(s) {
        appended.push(s);
        if (onAppend) onAppend(s);
        if (s.tag === "script") {
          setTimeout(() => (failSrc && s.src.indexOf(failSrc) >= 0 ? s.onerror() : s.onload()), 0);
        }
      }
    }
  };
  const win = {
    document: doc,
    location: { search },
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; },
      get length() { return Object.keys(storage).length; },
      key: (i) => Object.keys(storage)[i] || null
    },
    indexedDB: { deleteDatabase: (n) => { deletedIdb.push(n); } },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    SMD_LOADER: { during: (p) => p }
  };
  win.window = win;
  new Function("window", SRC)(win);
  return { win, written, appended, listeners, storage, deletedIdb };
}

const ATLAS_LIST = ["/atlas.js?v=atlas5-imm1", "/atlas3d.js?v=a3d20-body1"];

test("default OFF (nothing set): SMD_LAZY_BOOT.on is false and block() writes identical defer tags", () => {
  const { win, written, appended } = boot();
  assert.equal(win.SMD_LAZY_BOOT.on, false);
  assert.equal(win.SMD_LAZY_BOOT.enabled(), false);
  win.SMD_LAZY_BOOT.block("atlas", ATLAS_LIST);
  assert.equal(written.join(""), ATLAS_LIST.map((s) => `<script src="${s}" defer></script>`).join(""));
  assert.equal(appended.length, 0);
  assert.equal(win.ATLAS, undefined);
  assert.equal(win.SMD_LAZY_BOOT.isLazy("atlas"), false);
});

test("flag ON (?lazyboot=1 or localStorage smd_lazy_boot=1): no script tags written at boot; stub stands in", async () => {
  for (const cfg of [{ search: "?lazyboot=1" }, { search: "?smd_lazy_boot=1" }, { ls: { smd_lazy_boot: "1" } }]) {
    let opened = 0;
    const { win, written, appended } = boot({
      ...cfg,
      onAppend(s) {
        if (/\/atlas\.js/.test(s.src)) win.ATLAS = { open: () => { opened++; }, close: () => {}, isOpen: () => true, back: () => false };
      }
    });
    assert.equal(win.SMD_LAZY_BOOT.on, true);
    win.SMD_LAZY_BOOT.block("atlas", ATLAS_LIST);
    assert.equal(written.length, 0);
    assert.equal(appended.length, 0);
    assert.equal(win.ATLAS.__lazyBoot, true);
    assert.equal(win.ATLAS.isOpen(), false);
    assert.equal(win.SMD_LAZY_BOOT.isLazy("atlas"), true);
    assert.equal(win.SMD_LAZY_BOOT.loaded("atlas"), false);

    await win.ATLAS.open();
    assert.deepEqual(appended.map((s) => s.src), ATLAS_LIST);
    assert.ok(appended.every((s) => s.async === false));
    assert.equal(opened, 1);
    assert.equal(win.SMD_LAZY_BOOT.loaded("atlas"), true);

    await win.SMD_LAZY_BOOT.load("atlas");
    assert.equal(appended.length, ATLAS_LIST.length, "second load adds nothing");
  }
});

test("per-module kill switch (?lazyboot_<mod>=0 or localStorage): that module loads eagerly while others stay lazy", () => {
  const { win, written } = boot({ ls: { smd_lazy_boot: "1", smd_lazy_boot_atlas: "0" } });
  win.SMD_LAZY_BOOT.block("atlas", ATLAS_LIST);
  win.SMD_LAZY_BOOT.block("cme", ["/cme-flags.js?v=1", "/cme.js?v=1"]);
  assert.equal(written.length, 1);
  assert.equal(win.ATLAS, undefined);
  assert.equal(win.CME.__lazyBoot, true);
});

test("failed script retries only missing files", async () => {
  const b = boot({ ls: { smd_lazy_boot: "1" }, failSrc: "atlas3d" });
  b.win.SMD_LAZY_BOOT.block("atlas", ATLAS_LIST);
  await assert.rejects(b.win.SMD_LAZY_BOOT.load("atlas"));
  await new Promise((r) => setTimeout(r, 5));
  const before = b.appended.length;
  await assert.rejects(b.win.SMD_LAZY_BOOT.load("atlas"));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(b.appended.slice(before).map((s) => s.src), ["/atlas3d.js?v=a3d20-body1"]);
});

test("sign-out safety: unloaded SURGX, PGLOG, KardioX, ThoreX, SknX, CliniX, CME wipe cleanly", () => {
  const uid = "u123";
  const ls = {
    stewardmd_account: JSON.stringify({ uid }),
    [`smd_surgx_notes_${uid}`]: JSON.stringify([{ id: "n1", label: "Case 1" }]),
    [`smd_surgx_note_${uid}_n1`]: "cipher",
    [`smd_surgx_bk_at_${uid}`]: "1700000000000",
    [`smd_pglog_${uid}`]: JSON.stringify({ drafts: { d1: {} } }),
    smd_sknx_history_v1: "[1]",
    smd_clinix_skills_v1: "{}"
  };
  const { win, storage, listeners, deletedIdb } = boot({ ls: { smd_lazy_boot: "1", ...ls } });
  win.SMD_LAZY_BOOT.block("surgx", ["/surgx.js?v=1"]);
  win.SMD_LAZY_BOOT.block("pglog", ["/pglog.js?v=1"]);
  win.SMD_LAZY_BOOT.block("kardiox", ["/kardiox.js?v=1"]);
  win.SMD_LAZY_BOOT.block("thorex", ["/thorex.js?v=1"]);
  win.SMD_LAZY_BOOT.block("sknx", ["/sknx.js?v=1"]);
  win.SMD_LAZY_BOOT.block("clinix", ["/clinix.js?v=1"]);
  win.SMD_LAZY_BOOT.block("cme", ["/cme.js?v=1"]);

  assert.equal(win.SMD_SURGX_STORE.listNotes().length, 1);
  assert.equal(win.SMD_SURGX_BACKUP.status().hasBackup, true);

  win.SMD_PGLOG_STORE.clearAccount();
  assert.equal(`smd_pglog_${uid}` in storage, false);

  (listeners["smd:signout"] || []).forEach((fn) => fn());
  assert.equal(`smd_surgx_note_${uid}_n1` in storage, false);
  assert.equal(`smd_surgx_notes_${uid}` in storage, false);
  assert.equal("smd_sknx_history_v1" in storage, false);
  assert.equal("smd_clinix_skills_v1" in storage, false);
  assert.ok(deletedIdb.includes("kardiox"));
  assert.ok(deletedIdb.includes("thorex"));
  assert.ok(deletedIdb.includes("smd_cme_files"));
});

test("experimental-beta-notice wraps real imaging module open() even after lazy stub", async () => {
  const b = boot({ ls: { smd_lazy_boot: "1" } });
  b.win.SMD_LAZY_BOOT.block("kardiox", ["/kardiox.js?v=1"]);
  // Simulate experimental-beta-notice.js running with window + document
  const docEl = { appendChild() {} };
  const noticeDoc = {
    body: { appendChild() {}, children: [] },
    head: docEl,
    documentElement: docEl,
    getElementById: () => null,
    createElement: () => ({
      id: "", className: "", textContent: "", innerHTML: "",
      setAttribute() {},
      querySelector: () => ({ addEventListener() {}, focus() {} }),
      remove() {}
    })
  };
  new Function("window", "document", BETA_SRC)(b.win, noticeDoc);
  // Real kardiox.js loads and sets window.KARDIOX = { open }
  let realOpenCalls = 0;
  b.win.document.head.appendChild = (s) => {
    b.appended.push(s);
    b.win.KARDIOX = { open: () => { realOpenCalls++; }, openLearn: () => {} };
    setTimeout(() => s.onload(), 0);
  };
  await b.win.KARDIOX.open();
  assert.equal(b.win.KARDIOX.__betaWrapped, true);
  assert.equal(b.win.SMD_BETA_NOTICE._shown.KARDIOX, true);
  // In our mock noticeDoc, button click wasn't triggered; verifying __betaWrapped + _shown proves the notice intercepted open()
  assert.equal(realOpenCalls, 0);
});

test("index.html: lazy-boot.js loads sync after fastup-lazy.js and wraps all 13 Wave 1 modules", () => {
  const fl = HTML.indexOf('<script src="/fastup-lazy.js');
  const lb = HTML.indexOf('<script src="/lazy-boot.js');
  assert.ok(fl > 0 && lb > fl);
  assert.ok(!/<script src="\/lazy-boot\.js[^"]*"[^>]*defer/.test(HTML));
  const expectedMods = ["fundx", "kardiox", "thorex", "sknx", "clinix", "surgx", "pglog", "cme", "followcare", "queue", "clinic", "atlas", "ophthalmos"];
  for (const mod of expectedMods) {
    const idx = HTML.indexOf(`("${mod}",[`);
    assert.ok(idx > lb, `missing SMD_LAZY_BOOT block for ${mod}`);
  }
  // Ensure no standalone defer tags remain for deferred module files
  assert.ok(!/<script src="\/(fundx|kardiox|thorex|sknx|surgx|cme|followcare|atlas|ophthalmos|personal-clinic)[^"]*" defer>/.test(HTML));
});
