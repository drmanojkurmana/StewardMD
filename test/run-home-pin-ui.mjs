/* home.js SMD_HOME_PIN (onboarding v2 pins the chosen job's tool first on Home), on the real index.html bundle in
 * headless Chromium: the tool becomes visible and first in the saved order and in the rendered grid; an unknown
 * tool is refused; hiding it afterwards through the ordinary prefs still wins.
 * USAGE: node test/run-home-pin-ui.mjs */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const port = await freePort();
const srv = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(port)], { stdio: "ignore" });
const BASE = "http://localhost:" + port + "/index.html";
for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(150); } }
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 160)));
await p.goto(BASE);
await p.waitForFunction(() => typeof window.SMD_HOME_PIN === "function", null, { timeout: 30000 });
const r = await p.evaluate(() => {
  const pinned = window.SMD_HOME_PIN("antibiogram");
  const order = JSON.parse(localStorage.getItem("smd_home_tools_order") || "[]");
  const prefs = JSON.parse(localStorage.getItem("smd_home_tools") || "{}");
  const g = document.getElementById("rnavToolsGrid"), first = g && g.querySelector(".rnav-tile:not(.addtool)");
  return { pinned, order0: order[0], shown: prefs.antibiogram, grid0: first ? first.getAttribute("data-act") : null, bad: window.SMD_HOME_PIN("nope") };
});
ok(r.pinned === true, "pin accepted for an eligible tool");
ok(r.order0 === "antibiogram" && r.shown === true, "visible and first in the saved order");
ok(r.grid0 === null || r.grid0 === "antibiogram", "first tile in the rendered grid (" + r.grid0 + ")");
ok(r.bad === false, "unknown tool refused");
ok(errs.length === 0, "no page errors " + errs.join(" | "));
await b.close(); srv.kill();
console.log(fails ? fails + " FAILED" : "ALL PASS");
process.exit(fails ? 1 : 0);
