/* Image placement, step 1 of 2 (owner 2026-12-03: "understand content and concept and place them"). Dev-only.
 *
 * Renders every Knowledge Library article, CliniX topic and SurgX chapter with the app's own renderers in headless
 * Chromium and reads the text blocks a picture may follow through SMD_IMGLIB._blocks, the same selection the phone
 * uses, keyed with SMD_IMGLIB._pure.blockKey. PrepNucleus lesson steps come from the lesson files, keyed by step index
 * (only steps without a picture of their own). Step 2, tools/place-images.py, scores bank pictures against them.
 *
 * RUN   node tools/extract-image-blocks.mjs [--only kb|cx|sgx|les] [--limit N]
 * OUT   prep/build/imgplace-blocks.jsonl  one line per screen: {m, s, title, own: [file names], b: [[key, text], ...]}
 *       (prep/build/ is not committed)
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const PURE = require("../image-library.js");
const PROFILES = PURE.PLACE_PROFILES;
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg("--only"), LIMIT = +arg("--limit") || Infinity;
const OUT = path.join(ROOT, "prep/build/imgplace-blocks.jsonl");
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const out = fs.createWriteStream(OUT, { flags: ONLY ? "a" : "w" });
const write = (r) => { if (r.b.length) out.write(JSON.stringify(r) + "\n"); };
const fileOf = (s) => String(s || "").split("?")[0].split("/").pop();
const srcsIn = (obj) => [...JSON.stringify(obj).matchAll(/"(?:src|s)"\s*:\s*"([^"]+\.(?:webp|png|jpe?g|gif|svg))"/gi)].map((m) => fileOf(m[1]));

/* PrepNucleus lessons: straight from the files. */
function lessons() {
  const dir = path.join(ROOT, "prep/lessons/v1");
  let n = 0;
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith(".json") || n >= LIMIT) continue;
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if (!Array.isArray(j.steps)) continue;
    const b = [];
    j.steps.forEach((s, i) => { if (!s.vis && s.tx) b.push([String(i), String(s.tx).replace(/\*\*/g, "")]); });
    write({ m: "les", s: f.slice(0, -5), title: j.title || "", own: srcsIn(j), b });
    n++;
  }
  console.log("les", n);
}

async function rendered() {
  const pw = require("playwright");
  const PORT = 8993, BASE = `http://localhost:${PORT}/`;
  const serve = spawn("node", [path.join(ROOT, "test/serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
  const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await page.goto(BASE + "?imginline=0", { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.SMD_IMGLIB && SMD_IMGLIB._blocks && window.DX && DX.openRef, null, { timeout: 90000 });
    await page.evaluate(() => { ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash", "verifyGate"].forEach((k) => { const e = document.getElementById(k); if (e) e.remove(); }); });
    const grab = (sel, prof) => page.evaluate(([sel, prof]) => {
      const host = document.querySelector(sel);
      if (!host) return [];
      return SMD_IMGLIB._blocks(host, prof).map((b) => [SMD_IMGLIB._pure.blockKey(b.textContent), b.textContent.replace(/\s+/g, " ").trim()]);
    }, [sel, prof]);

    if (!ONLY || ONLY === "kb") {
      const ids = fs.readdirSync(path.join(ROOT, "kb/diseases")).concat(fs.readdirSync(path.join(ROOT, "kb/reference")))
        .filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
      const extra = await page.evaluate(() => Object.keys(window.SYNDROMES || {}).concat((window.DDX_NI || []).map((d) => d.id)));
      const all = [...new Set(ids.concat(extra))].slice(0, LIMIT);
      await page.evaluate(() => DX.openRef("htn_emergency", { standalone: true }));   // the first open loads the reference text
      await page.waitForFunction(() => window.KB_ENRICHMENT && KB_ENRICHMENT.byId && KB_ENRICHMENT.byId.htn_emergency, null, { timeout: 90000 });
      let n = 0;
      for (const id of all) {
        const rec = ["kb/diseases", "kb/reference"].map((d) => path.join(ROOT, d, id + ".json")).find((p) => fs.existsSync(p));
        const own = rec ? srcsIn(JSON.parse(fs.readFileSync(rec, "utf8"))) : [];
        // inline runs right after the reader paints, before the v2 slots fill, so read the blocks at the same moment
        const r = await page.evaluate(([id, prof]) => {
          try { DX.openRef(id, { standalone: true }); } catch (e) { return null; }
          const host = document.querySelector("#dxMgmt .dx-reader-content");
          if (!host) return null;
          const t = document.querySelector("#dxMgmt .dx-mgmt-name");
          return { title: t ? t.textContent : id, b: SMD_IMGLIB._blocks(host, prof).map((b) => [SMD_IMGLIB._pure.blockKey(b.textContent), b.textContent.replace(/\s+/g, " ").trim()]) };
        }, [id, PROFILES.kb]);
        if (r) { write({ m: "kb", s: id, title: r.title, own, b: r.b }); n++; }
        if (n % 250 === 0) console.log("kb", n, "/", all.length);
      }
      console.log("kb", n);
    }

    if (!ONLY || ONLY === "cx") {
      await page.evaluate(() => { window.CLINIX && CLINIX.open(); });
      await page.waitForFunction(() => window.SMD_CLINIX_SCREENS, null, { timeout: 60000 });
      await page.evaluate(() => { if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); } });
      // The topic screen is a menu; the reading text is in each skill's lesson, one turn at a time. Keyed by skill id.
      const skills = new Map();
      for (const f of fs.readdirSync(path.join(ROOT, "clinix/diseases")).filter((f) => f.endsWith(".json")).slice(0, LIMIT)) {
        const id = f.slice(0, -5);
        await page.evaluate((id) => { const h = document.getElementById("clinixScroll"); if (h) h.innerHTML = ""; SMD_CLINIX_SCREENS.openDisease(id); }, id);
        try { await page.waitForSelector("#clinixScroll .cx-rail", { timeout: 15000 }); } catch { continue; }
        const got = await page.evaluate((prof) => {
          const s = SMD_CLINIX_SCREENS._state(), built = s.built, C = window.SMD_CLINIX_CONTENT, res = [];
          const ids = Object.keys(built.skills || {});
          ids.forEach((sid) => {
            let turns; try { turns = C.lessonFor(built, sid, null); } catch (e) { return; }
            if (!turns || !turns.length) return;
            const sk = C.skill(built, sid) || {}, b = [], own = [];
            for (let i = 0; i < turns.length; i++) {
              s.skillId = sid; s.turns = turns; s.turnIndex = i; s.answered = {}; s.revealed = {};
              try { SMD_CLINIX_SCREENS.go("lesson"); } catch (e) { continue; }
              const host = document.querySelector("#clinixScroll .cx-turn");
              if (!host) continue;
              SMD_IMGLIB._blocks(host, prof).forEach((x) => b.push([SMD_IMGLIB._pure.blockKey(x.textContent), x.textContent.replace(/\s+/g, " ").trim()]));
              host.querySelectorAll("img").forEach((im) => own.push((im.getAttribute("src") || "").split("?")[0].split("/").pop()));
              try { SMD_CLINIX_SCREENS.back(); } catch (e) {}
            }
            res.push({ sid, title: sk.title || sid, b, own });
          });
          return res;
        }, PROFILES.cx);
        got.forEach((g) => {
          const cur = skills.get(g.sid) || { m: "cx", s: g.sid, title: g.title, own: [], b: [] };
          const keys = new Set(cur.b.map((x) => x[0]));
          g.b.forEach((x) => { if (!keys.has(x[0])) { keys.add(x[0]); cur.b.push(x); } });
          cur.own = [...new Set(cur.own.concat(g.own))];
          skills.set(g.sid, cur);
        });
      }
      skills.forEach(write);
      console.log("cx skills", skills.size);
      await page.evaluate(() => { try { CLINIX.close && CLINIX.close(); } catch (e) {} });
    }

    if (!ONLY || ONLY === "sgx") {
      await page.evaluate(() => window.SURGX && SURGX.open());
      await page.waitForFunction(() => window.SMD_SURGX_SCREENS, null, { timeout: 60000 });
      let n = 0;
      for (const f of fs.readdirSync(path.join(ROOT, "surgx/procedures")).filter((f) => f.endsWith(".json")).slice(0, LIMIT)) {
        const id = f.slice(0, -5);
        await page.evaluate((id) => SMD_SURGX_SCREENS.go("procedure/" + id), id);
        try { await page.waitForSelector("#surgxRoot .sgx-secnav", { timeout: 20000 }); } catch { continue; }
        const tabs = await page.evaluate(() => [...document.querySelectorAll("#surgxRoot .sgx-secnav [data-sgx=tab]")].map((b) => b.getAttribute("data-id")));
        const title = await page.evaluate(() => (SMD_SURGX_SCREENS._state().proc || {}).title || "");
        const b = [], own = new Set();
        for (const t of tabs) {
          await page.evaluate((t) => { const x = document.querySelector('#surgxRoot .sgx-secnav [data-sgx=tab][data-id="' + t + '"]'); x && x.click(); }, t);
          await sleep(60);
          (await grab("#surgxRoot .sgx-wrap", PROFILES.sgx)).forEach((x) => b.push(x));
          (await page.evaluate(() => [...document.querySelectorAll("#surgxRoot img")].map((i) => (i.getAttribute("src") || "").split("?")[0].split("/").pop()))).forEach((x) => own.add(x));
        }
        write({ m: "sgx", s: id, title, own: [...own], b });
        n++;
        await page.evaluate(() => SMD_SURGX_SCREENS.go("procedures"));
      }
      console.log("sgx", n);
    }
  } finally {
    await browser.close();
    serve.kill();
  }
}

if (!ONLY || ONLY === "les") lessons();
if (ONLY !== "les") await rendered();
out.end();
console.log("wrote", OUT);
