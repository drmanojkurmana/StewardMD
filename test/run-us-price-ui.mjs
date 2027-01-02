/* India / US price switch (flag smd_us_price) in the real app shell, 390px phone viewport.
 * node test/run-us-price-ui.mjs   SHOTS=<dir> saves screenshots. Prices below are real 2025 rows. */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), PORT = 8996, BASE = `http://localhost:${PORT}/`, SHOTS = process.env.SHOTS || "";
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = require(join(execSync("npm root -g").toString().trim(), "playwright")); }
const serve = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(PORT)], { stdio: "ignore" });
let fails = 0, browser; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const g = (strength, form, price, name, brand) => ({ strength, form, price, name, kind: brand ? "brand" : "generic", brand: brand || "" });
const base = { total: 1, brands: [{ id: 1, brand: "Test Brand 500", manufacturer: "Cipla", form: "Tablet", pack: "10 Tablets", mrp: 40 }] };
const DATA = {
  "Apixaban (5mg)": { ...base, ceilingPrice: { price: 9.5, unit: "1 Tablet", soNo: "1", date: "2026-04-01" }, usPrice: { year: 2025, rows: [g("5mg", "tablet", 9.753, "apixaban", "ELIQUIS")] } },
  "Etoricoxib (90mg)": { ...base },
  "Telmisartan (40mg) + Amlodipine (5mg)": { ...base, usPrice: { year: 2025, rows: [g("5mg + 40mg", "tablet", 2.5438, "amlodipine besylate + telmisartan")] } },
  "Lamotrigine": { ...base, usPrice: { year: 2025, rows: [25, 50, 100, 150, 200].flatMap((s) => [g(s + "mg", "tablet", 0.19 + s / 1000, "lamotrigine"), g(s + "mg", "tablet", 10 + s / 100, "lamotrigine", "LAMICTAL")]) } },
};
try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
  browser = await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => window.MEDDB && window.MEDAPI, null, { timeout: 30000 });
  const clean = () => page.evaluate((D) => {
    ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash"].forEach((k) => { const e = document.getElementById(k); if (e) e.remove(); });
    MEDAPI.composition = (n) => Promise.resolve(D[n] ? { composition: n, ...D[n] } : null);
  }, DATA);
  await clean(); await page.evaluate(() => localStorage.setItem("smd_us_price", "0"));
  const open = async (n, pick) => { await page.evaluate(([n, pick]) => { MEDDB.close && MEDDB.close(); pick ? MEDDB.openBrands(n, { onPick() {} }) : MEDDB.openComposition(n); }, [n, pick]); await page.waitForFunction((n) => (document.querySelector(".db-gen") || {}).textContent === n, n); await page.waitForTimeout(700); if (!pick) { await page.click("#dbBrandBtn"); await page.waitForTimeout(500); } };
  const txt = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e && e.offsetParent !== null ? e.innerText : ""; }, s);
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, n) }); };
  await open("Apixaban (5mg)");
  ok(!(await page.$("#dbPrice")) && /₹40/.test(await txt("#dbBrands")), "flag off: brands list as before");
  await page.evaluate(() => localStorage.removeItem("smd_us_price"));
  await open("Apixaban (5mg)");
  ok(/₹40/.test(await txt("#dbPriceIn")) && /₹9.5/.test(await txt("#dbPriceIn")) && !(await txt("#dbPriceUs")), "India is the default with brands and ceiling price");
  ok(await page.evaluate(() => !!document.querySelector("#dbDrawer #dbPrice") && document.querySelectorAll(".db-reg").length === 2 && !!document.querySelector("#dbNppaCeiling")), "switch is only in the brands list; drug page unchanged");
  await shot("1-india.png");
  await page.tap('[data-region="us"]');
  const us = await txt("#dbPriceUs");
  ok(/ELIQUIS/.test(us) && /\$9\.75/.test(us) && /per tablet/.test(us) && /pharmacy fee/.test(us) && !(await txt("#dbPriceIn")), "US shows brand, dollars, unit and the caveat");
  await shot("2-us.png");
  await open("Etoricoxib (90mg)");
  ok(/No US price found/.test(await txt("#dbPriceUs")), "choice is remembered; no match says so"); await shot("3-us-none.png");
  await open("Telmisartan (40mg) + Amlodipine (5mg)");
  ok(/Amlodipine besylate 5 mg \+ telmisartan 40 mg/.test(await txt("#dbPriceUs")), "combination keeps each strength with its drug");
  await open("Lamotrigine");
  ok((await page.$$eval(".db-us-list li:not([hidden])", (x) => x.length)) === 6, "long list starts at 6");
  await shot("4-us-list.png"); await page.tap(".db-us-more");
  ok((await page.$$eval(".db-us-list li:not([hidden])", (x) => x.length)) === 10, "Show all opens the rest");
  ok(await page.evaluate(() => [...document.querySelectorAll(".db-reg")].every((b) => b.getBoundingClientRect().height >= 44) && document.documentElement.scrollWidth <= 390 && document.querySelector("#dbPrice").getBoundingClientRect().right <= 390), "44px buttons, no sideways overflow");
  await page.focus('[data-region="us"]'); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Enter");
  ok((await page.getAttribute('[data-region="in"]', "aria-pressed")) === "true", "keyboard switches back to India"); await page.tap('[data-region="us"]');
  await open("Apixaban (5mg)", true);
  ok(/₹40/.test(await txt("#dbBrands")) && !(await page.$("#dbPrice")), "prescribing list has no switch and stays Indian while US is chosen"); await shot("5-pick.png");
  await page.evaluate(() => document.body.classList.add("dark")); await open("Lamotrigine"); await shot("6-us-dark.png");
  await page.reload({ waitUntil: "load" }); await page.waitForFunction(() => window.MEDDB && window.MEDAPI); await clean(); await open("Apixaban (5mg)");
  ok(/\$9\.75/.test(await txt("#dbPriceUs")), "choice survives a restart");
  ok(!errs.filter((e) => /usPrice|db-reg|priceBlock/i.test(e)).length, "no errors from the switch (" + errs.length + " other page errors)");
} catch (e) { console.log("FAIL harness: " + e.message); fails++; } finally { if (browser) await browser.close(); serve.kill(); }
process.exit(fails ? 1 : 0);
