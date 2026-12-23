// Look at the Endoscopy Lab's real view at chosen depths, and push through it without stopping.
// Start the server first: node test/serve.mjs . 8995
// Then: node test/run-endolab-view.mjs [output folder] [depth,depth,...]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] || ".claude-tmp/view", depths = (process.argv[3] || "8.5,12,15,16.5,17.2,18.6,20,21,22.5,24").split(",").map(Number);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } }), errs = [];
p.on("pageerror", e => errs.push(e.message));
await p.addInitScript(() => localStorage.setItem("smd_endolab_view", "real"));   // cases open in 3D otherwise
await p.goto("http://localhost:8995/index.html?endolab=1");
await p.addStyleTag({ content: "#ob2Root,#smdFlowStage,#intro,.splash{display:none!important}" });
await p.waitForFunction(() => window.ENDOLAB && window.ENDOLAB.open, null, { timeout: 20000 });
await p.waitForTimeout(2500);
await p.evaluate(() => window.ENDOLAB.open());
await p.waitForTimeout(1500);
await p.evaluate(() => {
  const s = document.querySelector("#evCase");
  if (s) { s.value = "ogd-photo"; s.dispatchEvent(new Event("change", { bubbles: true })); }
  document.querySelector('[data-act="simulate"]').click();
});
await p.waitForTimeout(1200);
await p.evaluate(() => [...document.querySelectorAll("button")].find(e => /Begin procedure/.test(e.textContent)).click());
await p.waitForTimeout(4000);

// Every frame from 8 to 26 cm: real picture showing, and no sudden change between two frames.
const r = await p.evaluate(async () => {
  const M = ENDOLAB_MODEL, t = ENDOLAB._st.run.s, cv = document.querySelector(".edl-stage canvas"), c = document.createElement("canvas");
  c.width = c.height = 24;
  const g = c.getContext("2d", { willReadFrequently: true }), jumps = [], t0 = performance.now();
  let drawnWall = 0, frames = 0, prev = null;
  while (t.s < 26 && performance.now() - t0 < 30000) {
    const o = M.lumenOffset(t, 1.5);
    M.setTip(t, t.tipX + o.x, t.tipY + o.y);
    M.step(t, { push: 1 }, 0.016);
    await new Promise(requestAnimationFrame);
    frames++;
    if (!ENDOLAB_VIDEO.active(t)) drawnWall++;
    g.drawImage(cv, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    if (prev) {
      let e = 0;
      for (let i = 0; i < d.length; i += 4) e += Math.abs(d[i] - prev[i]);
      if (e / 576 > 18) jumps.push([t.s.toFixed(1), Math.round(e / 576)]);
    }
    prev = d;
  }
  return { end: t.s, frames, drawnWall, jumps };
});
console.log(JSON.stringify(r));
for (const s of depths) {
  const coach = await p.evaluate(s => {
    const M = ENDOLAB_MODEL, t = ENDOLAB._st.run.s;
    t.s = s; t.maxS = Math.max(t.maxS, s); t.comfort = 100;
    const o = M.lumenOffset(t, 1.5);
    M.setTip(t, t.tipX + o.x, t.tipY + o.y);
    return M.coach(t);
  }, s);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/${s}cm.png`, clip: { x: 0, y: 60, width: 390, height: 500 } });
  console.log(s, coach);
}
await b.close();
const ok = r.end >= 26 && !r.drawnWall && !r.jumps.length && !errs.length;
console.log(ok ? "PASS" : "FAIL", "page errors:", errs);
process.exit(ok ? 0 : 1);
