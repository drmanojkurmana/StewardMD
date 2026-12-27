/* The conversion paywall sheet, driven in a REAL browser.
 *
 * paywall-render.test.mjs proves the markup in a sandbox. This drives the shipping pro-paywall.js on
 * a real page (test/fixtures/paywall-sheet.html): open the sheet, read the default selection, tap
 * the cycle toggle, tap a card, reveal the trainee tiers, and read back the CTA, the per-day hero
 * line and the benefit line the way a doctor's thumb would. Ends with a PNG.
 *
 * USAGE: node test/run-paywall-ui.mjs        (BASE / CHROME_BIN overridable)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8994/").replace(/\/?$/, "/");
const PAGE = BASE + "test/fixtures/paywall-sheet.html";
const PORT = 9398;
const OUT = process.env.OUT_DIR || "/tmp/paywall-ui";
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/paywall-ui-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8994"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=420,900",
], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
// NOTE: the expression is wrapped in a function body, so `return` is required and statements are
// fine. Keep it that way; a harness that wraps in `return ( ... )` turns `a; b` into a SyntaxError
// that silently no-ops.
const ev = async (e) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${e}}catch(x){return "__ERR:"+String(x&&x.message||x)}})()`,
    returnByValue: true, awaitPromise: true,
  });
  return r.result && r.result.result ? r.result.result.value : null;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

const sheetText = () => ev(`var p=document.getElementById("proPay"); return p ? p.innerText : null;`);
// What the doctor reads for one tier: pick it, then read its detail block and the two price cards.
const cardText = (id) => ev(`var b=document.querySelector('[data-pp="tier"][data-tier="${id}"]'); if(!b) return null; b.click(); var d=document.querySelector('#ppTier'), c=document.querySelector('[aria-label="Billing period"]'); return (c?c.innerText:"")+"\\n"+(d?d.innerText:"");`);
const ctaText = () => ev(`var b=document.querySelector('[data-pp="buy"]'); return b ? b.innerText : null;`);
const selected = () => ev(`var b=document.querySelector('[data-pp="tier"][aria-pressed="true"]'); return b ? b.getAttribute("data-tier") : null;`);
const cycle = () => ev(`var b=document.querySelector('[data-pp="cycle"][aria-pressed="true"]'); return b ? b.getAttribute("data-cycle") : null;`);
const cardCount = () => ev(`return document.querySelectorAll('[data-pp="tier"]').length;`);
const tap = (sel) => ev(`var b=document.querySelector('${sel}'); if(!b) return "__ERR:no "+'${sel}'; b.click(); return 1;`);
async function shot(name) {
  const r = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  const f = join(OUT, name + ".png");
  writeFileSync(f, Buffer.from(r.result.data, "base64"));
  console.log("     screenshot " + f);
  return f;
}

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const j = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      ws = new WebSocket(j.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      return true;
    } catch { await sleep(300); }
  }
  return false;
}

try {
  if (!await connect()) throw new Error("could not attach to Chrome");
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: PAGE });

  let ready = false;
  for (let i = 0; i < 40; i++) { await sleep(200); if (await ev(`return !!(window.SMD_PRO && typeof SMD_PRO.openPaywall === "function")`) === true) { ready = true; break; } }
  ok(ready, "pro-paywall.js loaded and attached on a real page");
  if (!ready) throw new Error("module never loaded");

  await ev(`SMD_PRO.openPaywall("test"); return 1;`);
  for (let i = 0; i < 25; i++) { await sleep(120); if (await cardCount() > 0) break; }

  // ── default view ──────────────────────────────────────────────────────────
  ok(await cardCount() === 3, "three cards by default (got " + await cardCount() + ")");
  ok(await selected() === "physician", "Physician is preselected (got " + await selected() + ")");
  ok(await cycle() === "annual", "Annual is preselected (got " + await cycle() + ")");
  const phyA = String(await cardText("physician"));
  ok(/₹7,490/.test(phyA), "Physician annual price ₹7,490 from the payload: " + JSON.stringify(phyA.split("\n").slice(0, 4)));
  ok(/₹17,988/.test(phyA), "true anchor ₹17,988 struck through (regular 1499 x 12)");
  ok(/SAVE 58%/.test(phyA), "SAVE 58% computed from regular");
  ok(/₹21 a day\. Less than (a|an) [a-z ]+, and it runs your clinic\./.test(phyA), "per-day hero line, annual, names an everyday spend");
  ok(/Runs your clinic: queue, billing, recovery calls, and notes that think with you\./.test(phyA), "benefit line");
  // SMD-09: every piece of text on the plans sheet uses the Apple system font (no serif prices or title),
  // and the sheet is capped below the status bar / Dynamic Island (safe-area aware).
  const fonts = await ev(`var bad=[];document.querySelectorAll("#proPay *").forEach(function(e){if(e.closest("[aria-hidden=true]"))return;if(!e.childNodes.length||![].some.call(e.childNodes,function(n){return n.nodeType===3&&n.textContent.trim()}))return;var f=getComputedStyle(e).fontFamily;if(!/-apple-system|system-ui/.test(f)||/Georgia|serif\b(?!-)/i.test(f.replace(/sans-serif/g,"")))bad.push(e.textContent.trim().slice(0,20)+": "+f)});return JSON.stringify(bad.slice(0,4))`);
  ok(fonts === "[]", "SMD-09 all plan text uses the Apple system font: " + fonts);
  ok(await ev(`var d=document.querySelector("#proPay [role=dialog]");return /safe-area-inset-top/.test(d.getAttribute("style"))&&d.getBoundingClientRect().top>=10`) === true, "SMD-09 the sheet stops below the status bar (safe-area aware max height)");
  ok(/MaiK Voice Scribe writes the note, then offers the differentials worth considering\./.test(phyA), "second line");
  ok(/Subscribe to Physician · ₹7,490\/year/.test(String(await ctaText())), "CTA: " + JSON.stringify(await ctaText()));
  ok(/Less than one family dinner a month\./.test(phyA), "everyday-spend line, yearly");
  await shot("01-default-annual");

  // ── switch cycle ──────────────────────────────────────────────────────────
  await tap('[data-pp="cycle"][data-cycle="monthly"]');
  await sleep(150);
  const phyM = String(await cardText("physician"));
  ok(await cycle() === "monthly", "monthly selected");
  ok(/₹749/.test(phyM) && /₹25 a day/.test(phyM), "monthly price + per-day: " + JSON.stringify(phyM.split("\n").slice(0, 4)));
  ok(/₹1,499/.test(phyM) && /SAVE 50%/.test(phyM), "monthly anchor and SAVE 50%");
  ok(/Subscribe to Physician · ₹749\/month/.test(String(await ctaText())), "CTA follows the cycle: " + JSON.stringify(await ctaText()));
  ok(/Less than one dinner out\./.test(phyM) && !/family dinner a month/.test(phyM), "everyday-spend line switches with the cycle");
  await shot("02-monthly");

  // ── switch tier ───────────────────────────────────────────────────────────
  await tap('[data-pp="tier"][data-tier="physicianpro"]');
  await sleep(150);
  ok(await selected() === "physicianpro", "Physician Pro selected");
  ok(/Subscribe to Physician Pro · ₹899\/month/.test(String(await ctaText())), "CTA follows the card: " + JSON.stringify(await ctaText()));
  const ppro = String(await cardText("physicianpro"));
  ok(/₹30 a day\. Less than (a|an) [a-zé ]+, and we host your clinic\./.test(ppro), "Physician Pro per-day line names an everyday spend");

  // ── reveal the trainee tiers ──────────────────────────────────────────────
  await tap('[data-pp="showall"]');
  await sleep(150);
  // the price ROLLS DOWN from Physician Pro's ₹899/month to the Trainee ₹199/month
  const rollNum = async () => +String(await ev(`var e=document.querySelector('[data-roll="monthly"]');return e?e.textContent:""`)).replace(/[^\d]/g, "");
  const midRoll = await rollNum();
  ok(midRoll > 199 && midRoll < 899, "price is mid-roll after 150 ms: ₹" + midRoll);
  await sleep(800);
  ok(await rollNum() === 199, "and lands on the Trainee price ₹199");
  ok(await selected() === "student", "the student button selects Trainee");
  ok(await cardCount() === 5, "the link reveals Trainee and Co-Resident (" + await cardCount() + " cards)");
  const stu = String(await cardText("student")), co = String(await cardText("coresident"));
  ok(/₹7 a day\. Less than (a cutting chai|a samosa|a vada pav|a bottle of water)\./.test(stu), "Trainee per-day line: " + JSON.stringify(stu.split("\n").slice(0, 4)));
  ok(/₹5 a day each\. Less than (a cutting chai|a samosa)\./.test(co), "Co-Resident per-day line, per seat, names an everyday spend");
  await tap('[data-pp="tier"][data-tier="student"]');
  await sleep(150);
  ok(/Subscribe to Trainee · ₹199\/month/.test(String(await ctaText())), "every tier stays buyable: " + JSON.stringify(await ctaText()));
  await shot("03-all-five-trainee-selected");

  // ── the add-on is there for a trainee too ─────────────────────────────────
  const all = String(await sheetText());
  ok(/Less than a coffee\./.test(all), "add-on everyday-spend line");
  ok(/Oncology AI add-on/.test(all) && /₹89/.test(all) && /₹3 a day/.test(all), "Onco add-on present and priced from the server");
  ok(!/days free|free trial|limited time|only \d+ left/i.test(all), "no invented trial and no fake scarcity");
  ok(!/—/.test(all), "no em-dash in the rendered sheet");

  // ── PrepNucleus add-on (students and residents; anyone can buy) ───────────
  const prep = String(await ev(`var c=document.querySelector("#ppPrep"); if(!c) return ""; c.scrollIntoView({block:"center"}); return c.innerText;`));
  ok(/PrepNucleus add-on/.test(prep) && /Anyone can add it/.test(prep), "PrepNucleus add-on card shown");
  ok(/₹179\/mo/.test(prep.replace(/\s+/g, "")) && /₹499/.test(prep), "₹179/mo with ₹499 struck");
  ok(/₹1,499\/yr/.test(prep.replace(/\s+/g, "")) && /₹4,999/.test(prep), "₹1,499/yr with ₹4,999 struck");
  await sleep(1000);
  const landed = String(await ev(`var e=document.querySelector('[data-roll="monthly"]');return e?e.textContent:""`));
  ok(landed === "₹199", "after a roll the exact price always lands (even if frames pause): " + landed);
  await shot("04-prep-addon");

  // ── 6-month Resident Pro (pricing doc decision 7) at the narrowest phone width ──
  await call("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await ev(`var b=document.querySelector('[data-pp="tier"][data-tier="pro"]'); if(b){b.scrollIntoView({block:"center"}); b.click();} return 1;`);
  await sleep(300);
  ok(await ev(`return document.querySelectorAll('[data-pp="cycle"]').length`) === 3, "Resident Pro shows Yearly, 6 months, Monthly");
  await tap('[data-pp="cycle"][data-cycle="halfyearly"]');
  await sleep(900);
  ok(await cycle() === "halfyearly", "6 months can be selected");
  const half = String(await ev(`var c=document.querySelector('[aria-label="Billing period"]'); c.scrollIntoView({block:"center"}); return c.innerText;`));
  ok(/6 months/.test(half) && /₹2,999/.test(half) && /Save 17%/.test(half), "6-month card: " + JSON.stringify(half.split("\n").slice(0, 12)));
  const fits = await ev(`var g=document.querySelector('[aria-label="Billing period"]'); var bad=[].filter.call(g.querySelectorAll('[data-pp="cycle"] *'),function(e){var r=e.getBoundingClientRect(),p=e.closest('[data-pp="cycle"]').getBoundingClientRect();return r.right>p.right+0.5;}).length; return g.scrollWidth<=g.clientWidth+1 && bad===0;`);
  ok(fits === true, "three cycle cards fit a 360 px phone without overflow");
  ok(/Subscribe to Resident Pro · ₹2,999\/6 months/.test(String(await ctaText())), "CTA: " + await ctaText());
  ok(/incl\. GST/.test(String(await sheetText())), "price line says incl. GST");
  ok(!/MOST POPULAR|BEST VALUE/.test(String(await sheetText())), "no unbacked popularity or value badge");
  await shot("05-resident-pro-6-months-360px");

  console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN");
  process.exitCode = fails ? 1 : 0;
  ws.close();
} catch (e) { console.error("HARNESS ERROR:", e.message); process.exitCode = 2; }
finally { chrome.kill("SIGKILL"); if (serveProc) serveProc.kill("SIGKILL"); }
