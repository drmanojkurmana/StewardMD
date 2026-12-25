// The Endoscopy Lab's 3D models in the real app screens, phone size: a colon run (real view, then 3D), the Paris quiz, the Therapy lab
// and Cold snare. Fails on a page error, an empty 3D canvas or the wrong engine. No server is needed: files are handed to the browser.
//   node test/run-endolab-models.mjs [output folder] [old]      old: with smd_endolab_models "0", the engine from before
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)), out = process.argv[2] || ".claude-tmp/models", old = process.argv[3] === "old";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: (process.env.CHROME_FLAGS || "--use-angle=swiftshader --enable-unsafe-swiftshader").split(" ") });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 }), errs = [], fails = [];
p.on("pageerror", (e) => { if (/endolab/.test(e.stack || "")) errs.push(e.message); });   // the rest of the app is offline here p.on("console", (m) => { if (/endolab/.test(m.text()) && /warn|error/.test(m.type())) errs.push(m.text()); });
await p.route("**/*", (q) => {
  const u = new URL(q.request().url()), f = join(root, decodeURIComponent(u.pathname));
  if (u.hostname !== "app.test" || u.pathname.startsWith("/api/") || !existsSync(f) || !extname(f)) return q.fulfill({ status: 404, body: "" });
  return q.fulfill({ contentType: TYPES[extname(f)] || "application/octet-stream", body: readFileSync(f) });
});
if (old) await p.addInitScript(() => localStorage.setItem("smd_endolab_models", "0"));
await p.goto("https://app.test/index.html?endolab=1", { waitUntil: "domcontentloaded" });
await p.addStyleTag({ content: "#ob2Root,#smdFlowStage,#intro,.splash{display:none!important}" });
await p.waitForFunction(() => window.ENDOLAB && window.ENDOLAB.open, null, { timeout: 20000 });
await p.evaluate(() => window.ENDOLAB.open());
await p.waitForSelector("#evCase", { state: "attached", timeout: 20000 });
const act = (a) => p.evaluate((a) => { const e = document.querySelector('[data-act="' + a + '"]'); if (!e) throw new Error("no " + a); e.click(); }, a);
const shot = async (n) => { await p.waitForTimeout(700); await p.screenshot({ path: join(out, n + ".png") }); };
// What the stage shows, measured on a picture of it (a still WebGL canvas cannot be read back): mean brightness and spread.
const check = async (n) => {
  const box = await p.locator("#edlStage").boundingBox(), png = await p.screenshot({ clip: box });
  const r = await p.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d"); g.drawImage(im, 0, 0, 32, 32); const d = g.getImageData(6, 6, 20, 20).data; let m = 0, s = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 765; m += y; s += y * y; } m /= 400; return { mean: m, sd: Math.sqrt(Math.max(0, s / 400 - m * m)), gl: !!document.getElementById("edlGL") }; }, "data:image/png;base64," + png.toString("base64"));
  if (!(r.mean > 0.12 && r.mean < 0.9 && r.sd > 0.03) || !r.gl) fails.push(n + " " + JSON.stringify(r));
  console.log(n.padEnd(16), "brightness", r.mean.toFixed(2), "spread", r.sd.toFixed(2));
};
await p.evaluate(() => document.querySelector('[data-act="route"][data-id="colon"]').click()); await p.waitForTimeout(300);
await p.evaluate(() => { const s = document.querySelector("#evCase"); s.value = "colon-polyps"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await act("simulate");
await p.waitForFunction(() => window.ENDOLAB._st.run, null, { timeout: 15000 });
await p.waitForTimeout(800); await p.evaluate(() => { const e = [...document.querySelectorAll("button")].find((x) => /Begin procedure/.test(x.textContent)); if (e) e.click(); }); await p.waitForTimeout(3000);
await p.evaluate(() => { const M = ENDOLAB_MODEL, t = ENDOLAB._st.run.s, f = t.findings.find((x) => !x.hidden) || t.findings[0]; f.hidden = false; f.cls = "Ip"; f.sizeMm = 12; t.s = f.at - 2.1; t.maxS = Math.max(t.maxS, t.s); for (let i = 0; i < 20; i++) { const q = M.project(t, f.at, f.clock, 0.85); if (q) M.setTip(t, t.tipX + q.x * 0.15, t.tipY + q.y * 0.15); } });
const medium = () => p.evaluate(() => ENDOLAB._st.run.s.medium), want = async (n, re) => { const m = await medium(); console.log(n.padEnd(16), m); if (!re.test(m)) fails.push(n + " shows " + m); };
await p.waitForTimeout(1500); await shot("run-3d"); await check("run-3d"); await want("opens in 3D", /^3D/);
await act("realview"); await shot("run-real"); await check("run-real"); await want("Real view", /Video/);
await p.evaluate(() => ENDOLAB.close()); await p.evaluate(() => ENDOLAB.open()); await p.waitForSelector("#evCase", { state: "attached" });
await act("simulate"); await p.waitForTimeout(1500); await want("remembered", /Video|clip|AI/); await act("realview"); await p.waitForTimeout(500); await want("back to 3D", /^3D/);
await p.evaluate(() => { ENDOLAB.close(); ENDOLAB.open(); }); await p.waitForSelector('[data-act="therapy"]', { state: "attached" });
await act("therapy"); await p.waitForTimeout(2500); await shot("therapy"); await check("therapy-1");
await p.evaluate(() => { const e = document.querySelector('[data-axis="x"], #evWork input[type=range]'); if (e) { e.value = 4.6; e.dispatchEvent(new Event("input", { bubbles: true })); } });
await p.evaluate(() => { const e = [...document.querySelectorAll("#evWork button")].find((x) => /Simulate lift/.test(x.textContent)); if (e) e.click(); }); await p.waitForTimeout(900); await shot("therapy-lift"); await check("therapy-2");
await p.evaluate(() => { ENDOLAB.close(); ENDOLAB.open(); }); await p.waitForSelector('[data-act="snare"]', { state: "attached" });
await act("snare"); await p.waitForTimeout(2500); await shot("cold-snare"); await check("cold-snare");
const engine = await p.evaluate(() => { const g = window.ENDOLAB_GL, o = window.ENDOLAB_GL1; return { both: !!(g && o) }; }); if (!engine.both) fails.push("one engine did not load");
await b.close();
console.log(errs.length || fails.length ? "FAIL" : "PASS", errs.slice(0, 5), fails);
process.exit(errs.length || fails.length ? 1 : 0);
