/* Launch logo (owner 2026-12-07: "logo showing up on screen immediately on click").
 * Renders the boot splash's finished logo (index.html #smdBootSplash .sbs-logo-stage, dark launch look, every
 * animation at its end state, the same state the phone shows with .sbs-held) on a transparent background, and
 * writes it as the native launch images, so the native launch screen, the native logo view and the web splash
 * show the same pixels at the same spot:
 *   ios/App/App/Assets.xcassets/LaunchLogo.imageset/LaunchLogo@{1,2,3}x.png      (107 pt)
 *   android/app/src/main/res/drawable-{mdpi..xxxhdpi}/launch_logo.png            (107 dp)
 * Run after a change to the splash logo:  bash scripts/build-www.sh && node tools/make-launch-logo.mjs
 * Needs Playwright (headless Chromium). Serves www/ with test/serve.mjs. */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const repo = new URL("..", import.meta.url).pathname;
if (!existsSync(join(repo, "www/index.html"))) { console.error("build www first: bash scripts/build-www.sh"); process.exit(1); }
const PORT = 9097;
const srv = spawn("node", [join(repo, "test/serve.mjs"), join(repo, "www/"), String(PORT)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 900));
const b = await chromium.launch();
const out = [];
try {
  const ios = join(repo, "ios/App/App/Assets.xcassets/LaunchLogo.imageset");
  const and = join(repo, "android/app/src/main/res");
  const targets = [
    [1, join(ios, "LaunchLogo@1x.png")], [2, join(ios, "LaunchLogo@2x.png")], [3, join(ios, "LaunchLogo@3x.png")],
    [1, join(and, "drawable-mdpi/launch_logo.png")], [1.5, join(and, "drawable-hdpi/launch_logo.png")],
    [2, join(and, "drawable-xhdpi/launch_logo.png")], [3, join(and, "drawable-xxhdpi/launch_logo.png")],
    [4, join(and, "drawable-xxxhdpi/launch_logo.png")]
  ];
  for (const [scale, file] of targets) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale });
    const p = await ctx.newPage();
    await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    // as on the phone: native, so the splash is .sbs-held and kept out of the Display zoom (home.js zoomNowD)
    await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, platform: "ios", Plugins: {} }; });
    await p.goto(`http://localhost:${PORT}/index.html`, { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#smdBootSplash .sbs-logo-stage");
    await p.evaluate(() => {
      const s = document.getElementById("smdBootSplash");
      s.classList.add("sbs-dark", "sbs-visible", "sbs-held");
      s.classList.remove("sbs-hide");
      s.style.background = "transparent"; s.style.backgroundImage = "none";
      document.documentElement.style.background = "transparent"; document.body.style.background = "transparent";
      // only the logo: the stage keeps its place, everything else is invisible
      s.querySelectorAll("*").forEach((el) => { if (!el.closest(".sbs-logo-stage") && !el.querySelector(".sbs-logo-stage")) el.style.visibility = "hidden"; });
      const st = document.createElement("style");
      st.textContent = "#smdBootSplash::before,#smdBootSplash::after{display:none!important}body>*:not(#smdBootSplash){visibility:hidden!important}";
      document.head.appendChild(st);
      // whole pixels: the stage sits at a fractional y on the splash, which would make a 108 px capture
      s.querySelector(".sbs-center").style.transform = "none";
      const g = s.querySelector(".sbs-logo-stage"); g.style.position = "fixed"; g.style.left = "0"; g.style.top = "0";
    });
    await p.waitForTimeout(400);
    await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }));
    const stage = await p.$("#smdBootSplash .sbs-logo-stage");
    const box = await stage.boundingBox();
    if (Math.abs(box.width - 107) > 0.5) throw new Error("logo stage is " + box.width + " px, expected 107 (the native views assume 107)");
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, await stage.screenshot({ omitBackground: true, animations: "disabled" }));
    out.push(file.replace(repo, "") + " @" + scale + "x");
    await ctx.close();
  }
  writeFileSync(join(repo, "ios/App/App/Assets.xcassets/LaunchLogo.imageset/Contents.json"), JSON.stringify({
    images: [1, 2, 3].map((s) => ({ filename: `LaunchLogo@${s}x.png`, idiom: "universal", scale: s + "x" })),
    info: { author: "xcode", version: 1 }
  }, null, 2) + "\n");
} finally { await b.close(); srv.kill(); }
console.log("launch logo:\n  " + out.join("\n  "));
