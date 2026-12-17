/* smd_mono_plus (drug-mono-plus.js) in the real app shell, phone viewport.
 *
 * Checks the richer drug page: boxed-warning badge + card, sticky jump chips that scroll, tap-to-fold
 * sections, Save + Recently viewed on the Drugs home, the Check interactions hand-off (interactions
 * screen on top, Back returns to the drug), the screening / infusion / lab-calendar cards on a fixture
 * record, and that smd_mono_plus=0 leaves the page exactly as before.
 *   node test/run-drug-mono-plus-ui.mjs        (Playwright; serves the repo on :8997 itself)
 * SHOTS=<dir> also saves screenshots. */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8997/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS || "";
const FIX = JSON.parse(readFileSync(join(HERE, "fixtures/mono-plus-fixture.json"), "utf8"));
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = require(join(execSync("npm root -g").toString().trim(), "playwright")); }

let serve = null;
try { await fetch(BASE); } catch {
  serve = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), (BASE.match(/:(\d+)/) || [, "8997"])[1]], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
}
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, n) }); };

let browser = null;
try {
  browser = await pw.chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e && e.message || e)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => window.MEDDB && window.MEDAPI && window.SMD_OFFLINE_CLINICAL && window.SMD_MONO_PLUS, null, { timeout: 30000 });
  await page.evaluate(() => {
    ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash"].forEach((k) => { const e = document.getElementById(k); if (e) e.remove(); });
    localStorage.removeItem("smd_drug_saved"); localStorage.removeItem("smd_drug_recent"); localStorage.removeItem("smd_mono_plus");
  });
  await page.waitForTimeout(6000);

  const open = async (name, wait = 6000) => {
    await page.evaluate((n) => { MEDDB.openList(); MEDDB.openComposition(n); }, name);
    await page.waitForTimeout(wait);
  };

  /* ── Blinatumomab: boxed warning, jump chips, folding ───────────────────────────────── */
  await open("Blinatumomab");
  const b = await page.evaluate(() => {
    const mono = document.querySelector("#dbMono");
    return {
      badges: [...document.querySelectorAll(".mp-badge")].map((x) => x.textContent.trim()),
      boxed: !!(mono && mono.querySelector('.gd-sec[data-sec="boxed"]')),
      boxedTxt: (mono && mono.querySelector(".mp-boxed") || {}).innerText || "",
      chips: [...(mono ? mono.querySelectorAll(".mp-jump [data-mp-jump]") : [])].map((x) => x.textContent.trim()),
      firstChild: mono && mono.firstElementChild && mono.firstElementChild.className,
      save: !!document.querySelector(".mp-save"), ix: !!document.querySelector(".mp-ixb"),
      txt: mono ? mono.innerText : ""
    };
  });
  ok(b.badges.includes("Boxed warning"), "Boxed warning badge in the header: " + b.badges.join(", "));
  ok(b.badges.some((x) => /min read/.test(x)), "read-time badge shown");
  ok(b.boxed && /CRS/.test(b.boxedTxt) && /ICANS/.test(b.boxedTxt), "boxed warning card lists CRS and ICANS");
  ok(/mp-jump/.test(b.firstChild || "") && b.chips.length >= 8, "jump bar sits at the top of the monograph with " + b.chips.length + " chips");
  ok(b.chips.includes("Dose") && b.chips.includes("Pearls") && b.chips.includes("Label"), "chips are named for the sections shown");
  ok(b.save && b.ix, "Save and Check interactions buttons in the header");
  ok(!/[–—]/.test(b.txt), "no em or en dash in the monograph text");
  await shot(page, "monoplus-blin-top.png");

  // A chip tap scrolls the page to its section.
  const scrolled = await page.evaluate(async () => {
    const body = document.querySelector("#dbBody");
    const before = body.scrollTop;
    document.querySelector('.mp-jump [data-mp-jump="pearls"]').click();
    await new Promise((r) => setTimeout(r, 1200));
    const sec = document.querySelector('#dbMono .gd-sec[data-sec="pearls"]');
    const top = sec.getBoundingClientRect().top, bodyTop = body.getBoundingClientRect().top;
    const bar = document.querySelector(".mp-jump").getBoundingClientRect();
    return { before, after: body.scrollTop, rel: top - bodyTop, barBottom: bar.bottom - bodyTop };
  });
  ok(scrolled.after > scrolled.before + 200 && scrolled.rel >= scrolled.barBottom - 4 && scrolled.rel < 160,
    "tapping the Pearls chip scrolls Pearls to just under the sticky bar (" + JSON.stringify(scrolled) + ")");
  // On the phone the bar sticks just under the floating Back / Brands buttons, not behind them.
  const sticky = await page.evaluate(() => { const bar = document.querySelector(".mp-jump"); const r = bar.getBoundingClientRect(); const t = document.querySelector("#dbBody").getBoundingClientRect(); return { d: r.top - t.top, want: parseFloat(getComputedStyle(bar).top) || 0 }; });
  ok(Math.abs(sticky.d - sticky.want) < 4, "the jump bar stays stuck while scrolled (" + sticky.d.toFixed(1) + " vs " + sticky.want + ")");
  const spy = await page.evaluate(() => { const on = document.querySelector(".mp-jump .mp-jc.on"); return on ? on.getAttribute("data-mp-jump") : ""; });
  ok(spy === "pearls", "the tab for the section under the bar is marked current: " + spy);
  const top = await page.evaluate(() => {
    const s = document.querySelector(".mp-save"), bb = document.querySelector("#dbBrandBtn");
    return { inBar: !!(s && s.closest(".db-top")), nextToBrands: !!(s && bb && s.parentNode === bb.parentNode), w: s ? s.getBoundingClientRect().width : 0, inPage: !!document.querySelector("#dbBody .mp-save") };
  });
  ok(top.inBar && top.nextToBrands && !top.inPage && top.w >= 36, "Save is a bookmark in the top bar beside Brands (" + JSON.stringify(top) + ")");
  await shot(page, "monoplus-blin-jumped.png");

  // Fold and unfold a section.
  const fold = await page.evaluate(async () => {
    const sec = document.querySelector('#dbMono .gd-sec[data-sec="dose"]');
    const h = sec.querySelector(".gd-h");
    const tableShown = () => !!sec.querySelector(".gd-tw") && sec.querySelector(".gd-tw").getBoundingClientRect().height > 0;
    const a = tableShown();
    h.click(); await new Promise((r) => setTimeout(r, 100));
    const b2 = tableShown(), ex = h.getAttribute("aria-expanded"), cls = sec.classList.contains("gd-folded");
    h.click(); await new Promise((r) => setTimeout(r, 100));
    const c = tableShown(), ex2 = h.getAttribute("aria-expanded");
    const toggles = document.querySelectorAll("[data-mp-fold]").length;
    document.querySelector('[data-mp-fold="1"]').click();
    const allFolded = [...document.querySelectorAll("#dbMono .gd-sec[data-sec]")].every((s) => s.classList.contains("gd-folded"));
    document.querySelector('[data-mp-fold="0"]').click();
    const allOpen = [...document.querySelectorAll("#dbMono .gd-sec[data-sec]")].every((s) => !s.classList.contains("gd-folded"));
    return { a, b2, ex, cls, c, ex2, allFolded, allOpen, toggles };
  });
  ok(fold.a && !fold.b2 && fold.cls && fold.ex === "false", "tapping the Dosage header folds it (aria-expanded false)");
  ok(fold.c && fold.ex2 === "true", "tapping it again opens it");
  ok(fold.allFolded && fold.allOpen && fold.toggles === 1, "one fold toggle folds all, then opens all");

  // Save, then the Drugs home shows it under Saved and Recently viewed.
  await page.evaluate(() => document.querySelector(".mp-save").click());
  const savedState = await page.evaluate(() => ({ label: document.querySelector(".mp-save").innerText.trim(), store: localStorage.getItem("smd_drug_saved") }));
  ok(/Saved/.test(savedState.label) && /Blinatumomab/i.test(savedState.store || ""), "Save marks the drug as saved: " + savedState.label);
  await page.evaluate(() => document.querySelector("#dbBack").click());
  await page.waitForTimeout(1200);
  const shelf = await page.evaluate(() => {
    const s = document.querySelector("#dbShelf");
    return { saved: [...(s ? s.querySelectorAll(".mp-shelf-saved [data-mp-open]") : [])].map((x) => x.textContent), recent: [...(s ? s.querySelectorAll(".mp-shelf-recent [data-mp-open]") : [])].map((x) => x.textContent) };
  });
  ok(shelf.saved.some((x) => /Blinatumomab/i.test(x)), "Drugs home lists it under Saved: " + shelf.saved.join(", "));
  ok(shelf.recent.some((x) => /Blinatumomab/i.test(x)), "Drugs home lists it under Recently viewed: " + shelf.recent.join(", "));
  await shot(page, "monoplus-home-shelf.png");
  // Typing a search hides the shelf; a chip reopens the drug.
  const hid = await page.evaluate(async () => {
    const i = document.querySelector("#dbSearch"); i.value = "panto"; i.dispatchEvent(new Event("input", { bubbles: true }));
    const h1 = document.querySelector("#dbShelf").hidden;
    i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true }));
    return h1 && !document.querySelector("#dbShelf").hidden;
  });
  ok(hid, "the shelf hides while a search is typed and comes back when it is cleared");
  await page.evaluate(() => document.querySelector("#dbShelf .mp-shelf-saved [data-mp-open]").click());
  await page.waitForTimeout(5000);
  ok(/Blinatumomab/i.test(await page.evaluate(() => (document.querySelector(".db-gen") || {}).textContent || "")), "tapping the Saved chip reopens the drug");

  /* ── Check interactions ─────────────────────────────────────────────────────────────── */
  await page.evaluate(() => document.querySelector(".mp-ixb").click());
  await page.waitForTimeout(1500);
  const ix = await page.evaluate(() => {
    const mi = document.querySelector("#miOverlay"), db = document.querySelector("#dbOverlay");
    const top = document.elementFromPoint(195, 400);
    return {
      on: !!(mi && mi.classList.contains("on")),
      z: mi ? Number(getComputedStyle(mi).zIndex) : 0, dbz: db ? Number(getComputedStyle(db).zIndex) : 0,
      onTop: !!(top && mi && mi.contains(top)),
      inList: (window.MEDLIST ? MEDLIST.getList() : []).some((m) => /blinatumomab/i.test([m.generic, m.name, m.raw].join(" "))),
      txt: mi ? mi.innerText.slice(0, 400) : ""
    };
  });
  ok(ix.on && ix.onTop && ix.z > ix.dbz, "the interactions screen opens on top of the drug page (z " + ix.z + " over " + ix.dbz + ")");
  ok(ix.inList, "the drug is in the medication list");
  ok(/blinatumomab/i.test(ix.txt), "the interactions screen shows the drug");
  await shot(page, "monoplus-interactions.png");
  await page.evaluate(() => document.querySelector("#miClose").click());
  await page.waitForTimeout(800);
  const back = await page.evaluate(() => {
    const top = document.elementFromPoint(195, 400), db = document.querySelector("#dbOverlay");
    return { dbOn: db.classList.contains("on"), onTop: !!(top && db.contains(top)), gen: (document.querySelector(".db-gen") || {}).textContent || "", lifted: document.body.classList.contains("mp-ix-top") };
  });
  ok(back.dbOn && back.onTop && /Blinatumomab/i.test(back.gen) && !back.lifted, "Back from interactions returns to the drug page");
  // A second tap does not add the drug twice.
  await page.evaluate(() => document.querySelector(".mp-ixb").click());
  await page.waitForTimeout(800);
  const twice = await page.evaluate(() => MEDLIST.getList().filter((m) => /blinatumomab/i.test([m.generic, m.name, m.raw].join(" "))).length);
  ok(twice === 1, "opening interactions again does not add the drug twice (" + twice + ")");
  await page.evaluate(() => document.querySelector("#miClose").click());
  await page.waitForTimeout(500);

  /* ── fixture record: screening, infusion, lab calendar ─────────────────────────────── */
  await page.evaluate((fx) => {
    const orig = MEDAPI.structured;
    window.__origStructured = orig;
    MEDAPI.structured = function (n) { return /testumab/i.test(String(n)) ? Promise.resolve({ found: true, data: { gold: JSON.stringify(fx) } }) : orig.apply(this, arguments); };
  }, FIX);
  await open("Testumab", 4000);
  const t = await page.evaluate(() => {
    const m = document.querySelector("#dbMono");
    const grid = m && m.querySelector(".mp-lc-wrap");
    let swiped = null;
    if (grid) { const b0 = grid.scrollLeft; grid.scrollLeft = 400; swiped = { b0, after: grid.scrollLeft, sw: grid.scrollWidth, cw: grid.clientWidth }; }
    const sticky = grid && grid.querySelector("tbody .mp-lc-s");
    const stickyLeft = sticky ? sticky.getBoundingClientRect().left - grid.getBoundingClientRect().left : null;
    if (grid) grid.scrollLeft = 0;
    return {
      secs: [...(m ? m.querySelectorAll(".gd-sec[data-sec]") : [])].map((s) => s.getAttribute("data-sec")),
      screen: m ? m.querySelectorAll('.gd-sec[data-sec="screen"] li').length : 0,
      steps: m ? m.querySelectorAll(".mp-inf > li").length : 0,
      dots: m ? m.querySelectorAll(".mp-lc td.mp-on").length : 0,
      forms: m ? (m.querySelector('.gd-sec[data-sec="forms"]') || {}).innerText || "" : "",
      verify: !!(m && m.querySelector('.gd-sec[data-sec="verify"]')),
      badges: [...document.querySelectorAll(".mp-badge")].map((x) => x.textContent.trim()),
      swiped, stickyLeft, pageOver: document.querySelector("#dbBody").scrollWidth > document.querySelector("#dbBody").clientWidth + 1
    };
  });
  ok(t.screen === 3, "screening checklist shows 3 items");
  ok(t.steps === 3, "infusion timeline shows 3 steps");
  ok(t.dots === 7, "lab calendar marks 7 cells");
  ok(/100 mg\/10 mL/.test(t.forms), "strengths card shows the authored forms");
  ok(t.verify, "unchecked note shown");
  ok(t.badges.includes("IV infusion") && t.badges.includes("Labs needed"), "IV infusion and Labs needed badges: " + t.badges.join(", "));
  const order = ["boxed", "quick", "forms", "dose", "admin", "screen", "infusion", "labcal"].map((k) => t.secs.indexOf(k));
  ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), "cards sit in the planned order: " + t.secs.join(","));
  ok(t.secs.indexOf("verify") === t.secs.indexOf("refs") - 1, "unchecked note sits right before References");
  ok(t.swiped && t.swiped.sw > t.swiped.cw && t.swiped.after > 0, "the lab calendar swipes sideways (" + JSON.stringify(t.swiped) + ")");
  ok(t.stickyLeft !== null && Math.abs(t.stickyLeft) < 3, "the test-name column stays put while the grid scrolls (" + t.stickyLeft + ")");
  ok(!t.pageOver, "the page itself does not scroll sideways");
  await page.evaluate(() => { const s = document.querySelector('#dbMono .gd-sec[data-sec="screen"]'); document.querySelector("#dbBody").scrollTop += s.getBoundingClientRect().top - 140; });
  await page.waitForTimeout(400);
  await shot(page, "monoplus-fixture-screen-infusion.png");
  await page.evaluate(() => { const s = document.querySelector('#dbMono .gd-sec[data-sec="labcal"]'); document.querySelector("#dbBody").scrollTop += s.getBoundingClientRect().top - 140; });
  await page.waitForTimeout(400);
  await shot(page, "monoplus-fixture-labcal.png");

  /* ── flag off: nothing new on the page ─────────────────────────────────────────────── */
  await page.evaluate(() => localStorage.setItem("smd_mono_plus", "0"));
  await open("Blinatumomab");
  const off = await page.evaluate(() => ({
    n: document.querySelectorAll(".mp-badge,.mp-jump,.mp-boxed,.mp-save,.mp-ixb,.mp-head,[data-sec]").length,
    wired: !!document.querySelector(".mp-wired"),
    secs: document.querySelectorAll("#dbMono .gd-h").length
  }));
  ok(off.n === 0 && !off.wired && off.secs >= 8, "with smd_mono_plus=0 none of the new UI is present (" + off.n + " nodes, " + off.secs + " sections)");
  await open("Testumab", 4000);
  const off2 = await page.evaluate(() => document.querySelectorAll("#dbMono .mp-sec,#dbMono .mp-lc").length);
  ok(off2 === 0, "flag off hides the fixture's new cards too");
  await page.evaluate(() => { MEDDB.close && MEDDB.close(); MEDDB.openList(); });
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => !document.querySelector("#dbShelf")), "flag off: no Saved / Recent shelf on the Drugs home");
  await page.evaluate(() => { localStorage.removeItem("smd_mono_plus"); MEDAPI.structured = window.__origStructured; });

  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
} finally {
  if (browser) await browser.close();
  if (serve) serve.kill();
}
console.log(fails ? "\n" + fails + " FAILED" : "\nALL PASS");
process.exit(fails ? 1 : 0);
