/* test/btn-motion.test.mjs — Semantic button motion classification & expanded haptics tests. */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BM = require("../btn-motion.js");
const BM_SRC = fs.readFileSync(new URL("../btn-motion.js", import.meta.url), "utf8");
const HAP_SRC = fs.readFileSync(new URL("../haptics.js", import.meta.url), "utf8");
const IDX_HTML = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

function fakeBtn(opts) {
  const attrs = Object.assign({}, (opts && opts.attrs) || {});
  const cls = (opts && opts.className) || "";
  return {
    className: cls,
    textContent: (opts && opts.text) || "",
    disabled: !!(opts && opts.disabled),
    getAttribute(k) { return k in attrs ? attrs[k] : null; },
    matches(sel) {
      return sel.split(",").some((part) => {
        const p = part.trim();
        if (p.startsWith(".")) return (" " + cls + " ").includes(" " + p.slice(1) + " ");
        const am = p.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (am) return am[2] != null ? attrs[am[1]] === am[2] : (am[1] in attrs && attrs[am[1]] !== null);
        return false;
      });
    }
  };
}

describe("SMD Semantic Button Motion & Expanded Haptics", () => {
  test("classifyButton accurately classifies Save, Send, Verify, Download, Upload, Copy, Delete, Search, AI, and Add", () => {
    assert.equal(BM.classifyButton(fakeBtn({ text: "Save Changes" })), "save");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Lock Protocol" })), "save");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Send now", attrs: { "data-rmd-sync-action": "drain" } })), "send");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Confirm & Submit Paper" })), "send");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Numbers match", attrs: { "data-find-verify": "0" } })), "verify");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Verify Study Values", attrs: { "data-rmd-verify": "st_1" } })), "verify");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Download Excel (.xlsx)", attrs: { "data-rmd": "proto-xlsx-template" } })), "download");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Export PROSPERO Fields" })), "download");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Upload PDF", attrs: { "data-find-upload": "1" } })), "upload");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Copy Citation" })), "copy");
    assert.equal(BM.classifyButton(fakeBtn({ className: "rmd-icon-btn rmd-icon-danger", attrs: { "data-rmd-delete": "st_1" } })), "delete");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Discard these", className: "rmd-btn rmd-btn-bad" })), "delete");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Search PubMed" })), "search");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Ask MaiK to draft it", attrs: { "data-rmd-ai": "ask" } })), "ai");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Extract numbers", attrs: { "data-find-extract-pdf": "0" } })), "ai");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Find and add studies" })), "search");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Add to studies" })), "add");
    assert.equal(BM.classifyButton(fakeBtn({ text: "Save", attrs: { "data-smd-fx": "send" } })), "send");
  });

  test("btn-motion.js stays strict ES5, avoids inline style mutation, avoids border-left stripes, and loads in index.html", () => {
    assert.doesNotMatch(BM_SRC, /[\u2014\u2013]/);
    const noComments = BM_SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(noComments, /\b(const|let)\s+[A-Za-z_$]/);
    assert.doesNotMatch(noComments, /=>/);
    assert.doesNotMatch(BM_SRC, /\.style\./);
    assert.doesNotMatch(BM_SRC, /border-left:/);
    assert.match(BM_SRC, /prefers-reduced-motion:\s*reduce/);
    assert.match(IDX_HTML, /<script src="\/btn-motion\.js\?v=[^"]+" defer><\/script>/);
    const motionIdx = IDX_HTML.indexOf("/smd-motion.js?v=");
    const btnIdx = IDX_HTML.indexOf("/btn-motion.js?v=");
    assert.ok(motionIdx > 0 && btnIdx > motionIdx);
  });

  test("haptics.js routes ResearchMD primary/selection/destructive controls and SMD_HAPTICS.action cleanly", () => {
    let t = 1000;
    const calls = [];
    const handlers = {};
    const P = {
      impact: async (o) => calls.push(["impact", o.style]),
      notification: async (o) => calls.push(["notification", o.type]),
      selectionStart: async () => calls.push(["selection"]),
      selectionChanged: async () => {},
      selectionEnd: async () => {}
    };
    const win = {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Haptics: P } },
      document: { addEventListener: (ev, fn) => { handlers[ev] = fn; } },
      location: { search: "" },
      localStorage: { getItem: () => null, setItem: () => {} },
      navigator: {},
      performance: { now: () => (t += 100) }
    };
    new Function("window", "document", "location", "localStorage", "navigator", "performance", HAP_SRC)(
      win, win.document, win.location, win.localStorage, win.navigator, win.performance
    );

    const H = win.SMD_HAPTICS;
    assert.equal(typeof H.action, "function");
    H.action("save");
    H.action("delete");
    H.action("send");
    H.action("toggle");
    assert.deepEqual(calls, [
      ["notification", "SUCCESS"],
      ["notification", "WARNING"],
      ["impact", "MEDIUM"],
      ["selection"]
    ]);

    calls.length = 0;
    const pd = handlers.pointerdown;
    assert.equal(typeof pd, "function");
    const chip = fakeBtn({ className: "rmd-chip", text: "Verified" });
    chip.closest = () => chip;
    pd({ target: chip, pointerType: "touch" });

    const delBtn = fakeBtn({ className: "rmd-icon-btn rmd-icon-danger", attrs: { "data-rmd-delete": "s1" } });
    delBtn.closest = () => delBtn;
    pd({ target: delBtn, pointerType: "touch" });

    const priBtn = fakeBtn({ className: "rmd-btn rmd-btn-primary", text: "Save" });
    priBtn.closest = () => priBtn;
    pd({ target: priBtn, pointerType: "touch" });

    assert.deepEqual(calls, [["selection"], ["impact", "HEAVY"], ["impact", "MEDIUM"]]);
  });
});
