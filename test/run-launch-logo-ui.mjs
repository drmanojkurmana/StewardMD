/* Launch logo (owner 2026-12-07). Headless check of the web half of the native launch logo hand-over.
 * On the phone (window.Capacitor native) a FULL intro plays the live logo formation (owner 2026-12-22:
 * never .sbs-held, strokes draw and fill reveals); only fast opens start from the finished logo (.sbs-held),
 * at exactly the native logo's size and spot (107 px, 64.8 px above centre, out of the Display zoom), and call
 * SmdDevice.launchLogo({up:false}) once it has painted. smd_launch_logo="0" brings the stroke draw back; a
 * non-native page never holds. The native PNGs must be 107 pt / 107 dp at every scale.
 * Run: bash scripts/build-www.sh && node test/run-launch-logo-ui.mjs */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { ({ chromium } = createRequire("/opt/node-tools/node_modules/x.js")("playwright")); }
const repo = new URL("..", import.meta.url).pathname;
const PORT = 9131;
const srv = spawn("node", [join(repo, "test/serve.mjs"), join(repo, "www/"), String(PORT)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 900));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };

function png(f) { const d = readFileSync(join(repo, f)); return [d.readUInt32BE(16), d.readUInt32BE(20), d[25]]; }
for (const [f, px] of [["ios/App/App/Assets.xcassets/LaunchLogo.imageset/LaunchLogo@1x.png", 107], ["ios/App/App/Assets.xcassets/LaunchLogo.imageset/LaunchLogo@2x.png", 214],
  ["ios/App/App/Assets.xcassets/LaunchLogo.imageset/LaunchLogo@3x.png", 321], ["android/app/src/main/res/drawable-mdpi/launch_logo.png", 107],
  ["android/app/src/main/res/drawable-hdpi/launch_logo.png", 161], ["android/app/src/main/res/drawable-xhdpi/launch_logo.png", 214],
  ["android/app/src/main/res/drawable-xxhdpi/launch_logo.png", 321], ["android/app/src/main/res/drawable-xxxhdpi/launch_logo.png", 428]]) {
  const [w, h, ct] = png(f); ok(w === px && h === px && ct === 6, f.split("/").slice(-2).join("/") + " is " + w + "x" + h + " RGBA");
}
const sb = readFileSync(join(repo, "ios/App/App/Base.lproj/LaunchScreen.storyboard"), "utf8");
ok(/image="LaunchLogo"/.test(sb) && /secondAttribute="centerY" constant="-64.8"/.test(sb) && /firstAttribute="width" constant="107"/.test(sb), "LaunchScreen.storyboard: LaunchLogo 107 pt, 64.8 above centre");

const b = await chromium.launch();
async function open({ native = true, kill = false, w = 390, h = 844 } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await p.addInitScript(({ native, kill }) => {
    if (kill) localStorage.setItem("smd_launch_logo", "0");
    window.__ll = []; window.__ss = 0;
    if (native) window.Capacitor = { isNativePlatform: () => true, platform: "ios", Plugins: {
      Preferences: { get: () => Promise.resolve({ value: null }), set: () => Promise.resolve(), remove: () => Promise.resolve(), keys: () => Promise.resolve({ keys: [] }) },
      SplashScreen: { hide: () => { window.__ss++; return Promise.resolve(); } },
      SmdDevice: { launchLogo: (o) => { window.__ll.push({ o, painted: !!window.__smdBootPainted, at: performance.now() }); return Promise.resolve(); },
        setBootSplash: () => Promise.resolve() } } };
  }, { native, kill });
  await p.goto(`http://localhost:${PORT}/index.html`, { waitUntil: "commit" });
  await p.waitForSelector("#smdBootSplash .sbs-logo-stage", { state: "attached" });
  return { ctx, p, errs };
}
const state = (p) => p.evaluate(() => {
  const s = document.getElementById("smdBootSplash"), g = s && s.querySelector(".sbs-logo-stage");
  if (!g) return null;
  const m = g.querySelector(".sbs-mark"), path = g.querySelector(".sbs-logo-trace path"), r = g.getBoundingClientRect();
  return { held: s.classList.contains("sbs-held"), mark: getComputedStyle(m).backgroundColor, dash: parseFloat(getComputedStyle(path).strokeDashoffset),
    w: r.width, cy: r.y + r.height / 2 - innerHeight / 2, zoom: document.documentElement.style.zoom || "", sz: s.style.zoom || "" };
});

// 1. native full intro: live formation (not held), launchLogo after paint
{
  const { ctx, p, errs } = await open();
  const s0 = await state(p);
  ok(s0 && !s0.held, "native full intro: splash is NOT .sbs-held, formation plays");
  ok(s0 && s0.mark !== "rgb(75, 158, 141)", "native full intro: the mark starts unfilled and forms (" + (s0 && s0.mark) + ")");
  ok(s0 && Math.abs(s0.w - 107) < 0.5 && Math.abs(s0.cy + 64.8) < 0.6, "native: logo 107 px, 64.8 above centre at first paint (" + (s0 && s0.w.toFixed(1)) + ", " + (s0 && s0.cy.toFixed(1)) + ")");
  await p.waitForFunction(() => window.__ll.length > 0, null, { timeout: 8000 }).catch(() => {});
  const ll = await p.evaluate(() => window.__ll);
  ok(ll.length === 1 && ll[0].o && ll[0].o.up === false && ll[0].painted, "native: SmdDevice.launchLogo({up:false}) once, after the splash painted");
  ok(await p.evaluate(() => window.__ss >= 1), "native: SplashScreen.hide still called");
  await p.waitForFunction(() => window.SMD_ZOOM, null, { timeout: 15000 }).catch(() => {});
  const s1 = await state(p);
  ok(!s1 || (Math.abs(s1.w - 107) < 0.5 && Math.abs(s1.cy + 64.8) < 0.6), "native: still 107 px at -64.8 after the Display zoom (" + (s1 ? s1.zoom + " / splash " + s1.sz : "splash gone") + ")");
  ok(errs.length === 0, "native: no page errors " + errs.slice(0, 2).join(" | "));
  await ctx.close();
}
// 2. small phone and iPad: same spot (the native constraint is a constant)
for (const [w, h] of [[320, 568], [820, 1180]]) {
  const { ctx, p } = await open({ w, h });
  await p.waitForFunction(() => window.SMD_ZOOM, null, { timeout: 15000 }).catch(() => {});
  const s = await state(p);
  ok(!s || (Math.abs(s.w - 107) < 0.5 && Math.abs(s.cy + 64.8) < 0.6), `native ${w}x${h}: 107 px at -64.8 (` + (s ? s.w.toFixed(1) + ", " + s.cy.toFixed(1) + ", zoom " + s.zoom : "gone") + ")");
  await ctx.close();
}
// 3. kill switch: stroke draw comes back, launchLogo still called (the native logo must go)
{
  const { ctx, p } = await open({ kill: true });
  const s0 = await state(p);
  ok(s0 && !s0.held && s0.mark !== "rgb(75, 158, 141)", "smd_launch_logo=0: no hold, the mark starts unfilled (" + (s0 && s0.mark) + ")");
  await p.waitForFunction(() => window.__ll.length > 0, null, { timeout: 8000 }).catch(() => {});
  ok((await p.evaluate(() => window.__ll.length)) === 1, "smd_launch_logo=0: launchLogo({up:false}) still called");
  await ctx.close();
}
// 4. not native: never held
{
  const { ctx, p } = await open({ native: false });
  const s0 = await state(p);
  ok(s0 && !s0.held, "not native: no hold");
  await ctx.close();
}
await b.close(); srv.kill();
console.log(`# pass ${pass}\n# fail ${fail}`);
console.log(fail ? "FAILED" : "ALL PASS");
process.exit(fail ? 1 : 0);
