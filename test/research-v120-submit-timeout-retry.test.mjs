/* test/research-v120-submit-timeout-retry.test.mjs
 * Behavioural verification for the v120 Submit 8s timeout fallback Retry fix:
 * - Zero undefined openScreen(...) calls in research.js
 * - Real renderReady() invoked with a hanging API request + fake 8s timer:
 *   1. Renders plain, friendly timeout card (no raw HTTP/error codes) with Retry/Ethics/Manuscript/Checklist buttons
 *   2. Clicking Retry (data-rmd-go="ready") calls navigate("ready", {}) with zero ReferenceError
 *   3. Clicking Ethics (data-rmd-go="iec") calls navigate("iec", {}) with zero ReferenceError
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

test("v120: research.js has zero undefined openScreen() calls and zero literal em/en dashes", () => {
  const src = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.equal(/\bopenScreen\s*\(/.test(src), false, "research.js must not call undefined openScreen()");
  assert.equal(/[\u2013\u2014]/.test(src), false, "research.js must contain zero literal em/en dashes");
});

test("v120 behavioural: Submit 8s timeout fallback renders plain copy and Retry/Ethics buttons call navigate() without ReferenceError", () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevSetTimeout = globalThis.setTimeout;
  const prevClearTimeout = globalThis.clearTimeout;
  const prevLS = globalThis.localStorage;

  const timers = [];
  let nextTimerId = 1;
  globalThis.setTimeout = (fn, ms) => {
    const id = nextTimerId++;
    timers.push({ id, fn, ms, cleared: false });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    const hit = timers.find((t) => t.id === id);
    if (hit) hit.cleared = true;
  };

  globalThis.window = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { appendChild: () => {}, contains: () => true },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {} })
  };

  try {
    const modPath = path.join(ROOT, "research.js");
    delete require.cache[require.resolve(modPath)];
    const SMD = require(modPath);

    const navCalls = [];
    const origNav = SMD.navigate;
    SMD.navigate = (dest, params) => {
      navCalls.push({ dest, params });
    };

    const origStore = SMD.store;
    const origApi = SMD.api;
    SMD.store = {
      getActiveProject: () => ({
        id: "proj_v120_timeout_test",
        serverId: "proj_v120_timeout_test",
        title: "Timeout Retry Cohort Study",
        studyType: "cohort"
      })
    };
    // Hanging request simulates slow network triggering the 8s timeout card
    SMD.api = {
      request: () => new Promise(() => {})
    };

    const btnMap = {};
    const makeBtn = (dest) => {
      const listeners = [];
      return {
        getAttribute: (k) => (k === "data-rmd-go" ? dest : null),
        addEventListener: (ev, fn) => { if (ev === "click") listeners.push(fn); },
        click: () => { for (const fn of listeners) fn(); }
      };
    };

    let renderedHtml = "";
    const container = {
      isConnected: true,
      get innerHTML() { return renderedHtml; },
      set innerHTML(v) {
        renderedHtml = String(v || "");
        // Parse data-rmd-go buttons from the rendered HTML
        for (const k of Object.keys(btnMap)) delete btnMap[k];
        const re = /data-rmd-go="([^"]+)"/g;
        let m;
        while ((m = re.exec(renderedHtml)) !== null) {
          btnMap[m[1]] = makeBtn(m[1]);
        }
      },
      querySelectorAll: (sel) => (sel === "[data-rmd-go]" ? Object.values(btnMap) : [])
    };

    assert.equal(typeof SMD.screens.ready.render, "function");
    SMD.screens.ready.render(container);

    const readyTimer = timers.find((t) => t.ms === 8000 && !t.cleared);
    assert.ok(readyTimer, "renderReady must arm an 8000ms timeout timer");

    // Fire the 8000ms timeout
    readyTimer.fn();

    // 1. Plain, friendly timeout card with zero raw HTTP/error codes
    assert.match(renderedHtml, /Submission check timed out/);
    assert.match(renderedHtml, /Check your connection and try again, or open any step directly\./);
    assert.equal(/HTTP\s*\d{3}|ReferenceError|TypeError|Firebase|stack/i.test(renderedHtml), false);
    assert.ok(btnMap.ready, "Retry button (data-rmd-go=\"ready\") must be rendered");
    assert.ok(btnMap.iec, "Ethics shortcut button must be rendered");
    assert.ok(btnMap.manuscript, "Manuscript shortcut button must be rendered");
    assert.ok(btnMap.checklist, "Checklist shortcut button must be rendered");

    // 2. Clicking Retry must NOT throw ReferenceError and must invoke navigate("ready", {})
    assert.doesNotThrow(() => btnMap.ready.click());
    assert.doesNotThrow(() => btnMap.iec.click());
    assert.deepEqual(navCalls, [
      { dest: "ready", params: {} },
      { dest: "iec", params: {} }
    ]);

    SMD.navigate = origNav;
    SMD.store = origStore;
    SMD.api = origApi;
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.setTimeout = prevSetTimeout;
    globalThis.clearTimeout = prevClearTimeout;
    globalThis.localStorage = prevLS;
  }
});
