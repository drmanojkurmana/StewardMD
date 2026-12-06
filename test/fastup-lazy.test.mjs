// test/fastup-lazy.test.mjs - FASTUP 1.2 (fastup-lazy.js, flag smd_fastup_lazy): flag off writes the very same
// defer tags back; flag on loads nothing at boot, stands in for the module surface and loads in order on first use.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../fastup-lazy.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function boot({ ls = {}, search = "", failSrc = null } = {}) {
  const written = [], appended = [], listeners = {};
  const doc = {
    write(h) { written.push(h); },
    createElement() { return { async: true, onload: null, onerror: null, src: "" }; },
    head: { appendChild(s) { appended.push(s); setTimeout(() => (failSrc && s.src.indexOf(failSrc) >= 0 ? s.onerror() : s.onload()), 0); } }
  };
  const win = {
    document: doc, location: { search },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem() {} },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    SMD_LOADER: { during: (p) => p }
  };
  new Function("window", SRC)(win);
  return { win, written, appended, listeners };
}
const LIST = ["/research-a.js?v=1", "/research-b.js?v=2", "/research.js?v=3"];

test("flag OFF (smd_fastup_lazy=0): block() writes the same defer tags, in order, and installs no stub", () => {
  const { win, written, appended } = boot({ ls: { smd_fastup_lazy: "0" } });
  win.SMD_LAZY.block("research", LIST);
  assert.equal(written.join(""), LIST.map((s) => `<script src="${s}" defer></script>`).join(""));
  assert.equal(appended.length, 0);
  assert.equal(win.SMD_RESEARCH, undefined);
  assert.equal(win.SMD_LAZY.isLazy("research"), false);
});

test("flag ON + per-module kill switch: tags are written as before", () => {
  const { win, written } = boot({ ls: { smd_fastup_lazy: "1", smd_fastup_lazy_research: "0" } });
  win.SMD_LAZY.block("research", LIST);
  assert.equal(written.length, 1);
  assert.equal(win.SMD_RESEARCH, undefined);
});

test("flag ON, unknown module (no stub): tags are written as before", () => {
  const { win, written } = boot({ ls: { smd_fastup_lazy: "1" } });
  win.SMD_LAZY.block("nostub", LIST);
  assert.equal(written.length, 1);
});

test("flag ON: nothing loads at boot; open() loads the scripts in order (async=false) then forwards", async () => {
  const { win, written, appended } = boot({ search: "?fastuplazy=1" });
  win.SMD_LAZY.block("research", LIST);
  assert.equal(written.length, 0);
  assert.equal(appended.length, 0);
  assert.equal(typeof win.SMD_RESEARCH.open, "function");
  assert.match(win.SMD_RMD_MARK.svg(24, "x"), /^<svg class="x" viewBox="0 0 470 589"/);
  let opened = null;
  // the last script (research.js) replaces open on the same object, as the real file does
  const realOpen = (o) => { opened = o; };
  const origAppend = win.document.head.appendChild;
  win.document.head.appendChild = (s) => { if (/research\.js/.test(s.src)) win.SMD_RESEARCH.open = realOpen; origAppend(s); };
  await win.SMD_RESEARCH.open({ screen: "projects" });
  assert.deepEqual(appended.map((s) => s.src), LIST);
  assert.ok(appended.every((s) => s.async === false));
  assert.deepEqual(opened, { screen: "projects" });
  assert.equal(win.SMD_RESEARCH.__lazy, undefined);
  assert.equal(win.SMD_LAZY.loaded("research"), true);
  await win.SMD_LAZY.load("research");
  assert.equal(appended.length, LIST.length, "a second load adds nothing");
});

test("flag ON: a failed file can be retried and only the missing files are re-added", async () => {
  const b = boot({ ls: { smd_fastup_lazy: "1" }, failSrc: "research-b" });
  b.win.SMD_LAZY.block("research", LIST);
  await assert.rejects(b.win.SMD_LAZY.load("research"));
  await new Promise((r) => setTimeout(r, 5));
  const before = b.appended.length;
  await assert.rejects(b.win.SMD_LAZY.load("research"));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(b.appended.slice(before).map((s) => s.src), ["/research-b.js?v=2"]);
});

test("index.html: fastup-lazy.js loads without defer before the ResearchMD block, which lists every research file", () => {
  const tag = HTML.indexOf('<script src="/fastup-lazy.js');
  const blk = HTML.indexOf('("research",[');
  assert.ok(tag > 0 && blk > tag);
  assert.ok(!/<script src="\/fastup-lazy\.js[^"]*"[^>]*defer/.test(HTML));
  const list = HTML.slice(blk, HTML.indexOf("]);</script>", blk));
  const n = (list.match(/"\/research[^"]+"/g) || []).length;
  assert.ok(n >= 60, "research files in the block: " + n);
  assert.ok(!/<script src="\/research[^"]*" defer>/.test(HTML), "no research defer tag left outside the block");
  assert.ok(list.lastIndexOf('"/research.js?v=') > list.lastIndexOf('"/research-tutorial.js?v='), "research.js stays last");
});

test("default (nothing set) is ON since 2026-12-06; smd_fastup=0 turns it off", () => {
  const a = boot(); a.win.SMD_LAZY.block("research", LIST);
  assert.equal(a.written.length, 0);
  const b = boot({ ls: { smd_fastup: "0" } }); b.win.SMD_LAZY.block("research", LIST);
  assert.equal(b.written.length, 1);
  assert.equal(b.win.SMD_FASTUP.on("touch"), false);
  assert.equal(boot().win.SMD_FASTUP.on("touch"), true);
});

test("umbrella smd_fastup=1 turns lazy loading on; smd_fastup_lazy=0 still wins", () => {
  const a = boot({ ls: { smd_fastup: "1" } }); a.win.SMD_LAZY.block("research", LIST);
  assert.equal(a.written.length, 0);
  const b = boot({ ls: { smd_fastup: "1", smd_fastup_lazy: "0" } }); b.win.SMD_LAZY.block("research", LIST);
  assert.equal(b.written.length, 1);
});
