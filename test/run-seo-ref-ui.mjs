/* Headless Chrome CDP UI & accessibility compliance test for /ref/* public reference pages.
 * Verifies 390px mobile + 1280px desktop layout, light + dark mode tokens/contrast,
 * 44px tap targets, zero horizontal overflow, loaded icon assets, and reduced motion.
 * USAGE: node test/run-seo-ref-ui.mjs
 */
import http from "node:http";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { onRequest as mwOnRequest } from "../functions/_middleware.js";
import { onRequest as refOnRequest } from "../functions/ref/[[path]].js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CDP_PORT = 9394;
const USER_DIR = "/tmp/seo-ref-ui-chrome";

const ENV = { SEO_PAGES_ON: "1" };

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://127.0.0.1");
    if (u.pathname === "/apple-touch-icon.png" || u.pathname === "/favicon.ico") {
      const buf = readFileSync(join(ROOT, u.pathname.slice(1)));
      res.writeHead(200, { "content-type": u.pathname.endsWith(".png") ? "image/png" : "image/x-icon" });
      res.end(buf);
      return;
    }
    const request = new Request(`https://stewardmd.in${u.pathname}${u.search}`, { method: req.method });
    const out = await mwOnRequest({
      request,
      env: ENV,
      next: async (sub) => refOnRequest({ request: sub || request, env: ENV }),
    });
    const body = out.body ? Buffer.from(await out.arrayBuffer()) : Buffer.alloc(0);
    const hdrs = {};
    out.headers.forEach((v, k) => { hdrs[k] = v; });
    res.writeHead(out.status, hdrs);
    res.end(body);
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const HTTP_PORT = server.address().port;
const BASE = `http://127.0.0.1:${HTTP_PORT}`;

const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${USER_DIR}`, "--no-first-run", "--disable-gpu", "--mute-audio"],
  { stdio: "ignore" }
);

let msgId = 1;
const pending = new Map();
let ws;
let sessionId;
const consoleErrors = [];

const call = (method, params = {}) => {
  const id = msgId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
};
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${expr}}catch(e){return {__err:String(e)}}})()`,
    returnByValue: true,
  });
  if (r && r.error) { console.error("CDP ERR:", r.error); return null; }
  if (r && r.result && r.result.exceptionDetails) { console.error("JS EX:", r.result.exceptionDetails); return null; }
  return r && r.result && r.result.result ? r.result.result.value : null;
};

let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? "PASS " : "FAIL ") + msg);
  if (!cond) fails++;
};

try {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!ver || !ver.webSocketDebuggerUrl) throw new Error("Chrome CDP did not start");

  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method === "Runtime.consoleAPICalled" && m.params && m.params.type === "error") {
      consoleErrors.push(JSON.stringify(m.params.args));
    } else if (m.method === "Runtime.exceptionThrown") {
      consoleErrors.push(JSON.stringify(m.params));
    }
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable");
  await call("Page.enable");

  const paths = ["/ref/calculators/4at", "/ref/drugs/abacavir", "/ref/antibiogram/andhra-pradesh"];
  const modes = [
    { name: "mobile-light", width: 390, height: 844, scheme: "light", reducedMotion: "no-preference" },
    { name: "mobile-dark", width: 390, height: 844, scheme: "dark", reducedMotion: "no-preference" },
    { name: "desktop-dark-reduced", width: 1280, height: 800, scheme: "dark", reducedMotion: "reduce" },
  ];

  for (const m of modes) {
    await call("Emulation.setDeviceMetricsOverride", {
      width: m.width,
      height: m.height,
      deviceScaleFactor: 2,
      mobile: m.width < 600,
    });
    await call("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: m.scheme },
        { name: "prefers-reduced-motion", value: m.reducedMotion },
      ],
    });

    for (const p of paths) {
      await call("Page.navigate", { url: BASE + p });
      for (let w = 0; w < 30; w++) {
        await sleep(100);
        const ready = await ev(`return document.readyState === "complete" && !!document.querySelector(".btn.primary");`);
        if (ready === true) break;
      }

      const audit = await ev(`
        function parseRgb(str) {
          var m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(str || "");
          return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
        }
        function lum(rgb) {
          var a = rgb.map(function(v) {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
        }
        function contrast(c1, c2) {
          var l1 = lum(parseRgb(c1)), l2 = lum(parseRgb(c2));
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }
        var doc = document.documentElement;
        var links = Array.prototype.slice.call(document.querySelectorAll("a"));
        var smallLinks = links.filter(function(a) {
          if (a.classList.contains("skip-link")) return false;
          var r = a.getBoundingClientRect();
          return r.height < 44;
        }).map(function(a) { return a.textContent.trim() + ":" + Math.round(a.getBoundingClientRect().height); });
        var img = document.querySelector("header img");
        var bodyCs = getComputedStyle(document.body);
        var panelCs = getComputedStyle(document.querySelector(".panel"));
        var leadCs = getComputedStyle(document.querySelector(".lead"));
        var mutCs = getComputedStyle(document.querySelector(".meta"));
        var cta = document.querySelector(".btn.primary");
        var ctaCs = getComputedStyle(cta);
        var h1s = document.querySelectorAll("h1").length;
        var hasMain = !!document.querySelector("main") && !!document.querySelector("header") && !!document.querySelector("footer");
        return {
          overflow: doc.scrollWidth > window.innerWidth,
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          smallLinks: smallLinks,
          imgLoaded: !!(img && img.complete && img.naturalWidth > 0),
          h1s: h1s,
          hasMain: hasMain,
          bodyBg: bodyCs.backgroundColor,
          panelBg: panelCs.backgroundColor,
          ctaBg: ctaCs.backgroundColor,
          ctaTransition: ctaCs.transitionDuration,
          bodyContrast: contrast(leadCs.color, bodyCs.backgroundColor),
          mutedContrast: contrast(mutCs.color, bodyCs.backgroundColor),
          ctaContrast: contrast(ctaCs.color, ctaCs.backgroundColor),
        };
      `);

      if (!audit || audit.__err) {
        console.log("AUDIT RAW:", audit);
      }
      ok(audit && !audit.__err && !audit.overflow, `${m.name} ${p}: no horizontal overflow (${audit && audit.scrollWidth} <= ${audit && audit.innerWidth})`);
      ok(audit && audit.smallLinks.length === 0, `${m.name} ${p}: all links >= 44px (${audit.smallLinks.join(", ")})`);
      ok(audit && audit.imgLoaded, `${m.name} ${p}: brand icon image loaded`);
      ok(audit && audit.h1s === 1 && audit.hasMain, `${m.name} ${p}: semantic landmarks and single h1`);
      ok(audit && audit.bodyContrast >= 4.5, `${m.name} ${p}: body text contrast >= 4.5 (${audit.bodyContrast.toFixed(2)})`);
      ok(audit && audit.mutedContrast >= 4.5, `${m.name} ${p}: muted text contrast >= 4.5 (${audit.mutedContrast.toFixed(2)})`);
      ok(audit && audit.ctaContrast >= 4.5, `${m.name} ${p}: primary CTA contrast >= 4.5 (${audit.ctaContrast.toFixed(2)})`);
      if (m.scheme === "dark") {
        ok(audit.bodyBg === "rgb(7, 19, 24)", `${m.name} ${p}: dark body bg is #071318 (${audit.bodyBg})`);
        ok(audit.panelBg === "rgb(13, 29, 35)", `${m.name} ${p}: dark card bg is #0D1D23 (${audit.panelBg})`);
        ok(audit.ctaBg === "rgb(66, 205, 181)", `${m.name} ${p}: dark CTA accent is #42CDB5 (${audit.ctaBg})`);
      }
      if (m.reducedMotion === "reduce") {
        ok(audit.ctaTransition === "0s", `${m.name} ${p}: reduced motion disables CTA transition (${audit.ctaTransition})`);
      }
    }
  }

  ok(consoleErrors.length === 0, `no browser console/CSP errors (${consoleErrors.join(" | ")})`);
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
}

console.log(fails ? `\nFAILURES: ${fails}` : "\nALL SEO REF UI CHECKS GREEN");
process.exit(fails ? 1 : 0);
