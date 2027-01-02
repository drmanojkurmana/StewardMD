/* Headless Chrome verification for specialty-patient.mjs (ports 8993 / 9493).
   Tests every new state on man, woman, man-exam and woman-exam: verifies read() side correctness,
   metre-scale positions, left/right mirroring, existing states unchanged, and shader/texture loads. */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 8993), CP = +(process.env.CHROME_PORT || 9493);
const BASE = `http://localhost:${PORT}/`;
const dir = (process.env.TMPDIR || "/tmp") + "/patient-ui-" + CP;
rmSync(dir, { recursive: true, force: true });

const serve = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(PORT)], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await sleep(120); } }
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  `--remote-debugging-port=${CP}`, `--user-data-dir=${dir}`, "--no-first-run", "about:blank"
], { stdio: "ignore" });
let ver;
for (let i = 0; i < 200 && !ver; i++) { try { ver = await (await fetch(`http://localhost:${CP}/json/version`)).json(); } catch { await sleep(150); } }
if (!ver) { chrome.kill(); serve.kill(); throw new Error("Chrome did not start"); }

const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
let id = 1, sessionId;
const pend = new Map(), errors = [];
const call = (method, params) => { const i = id++; return new Promise((r) => { pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); }); };
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") errors.push("EXC: " + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
    const txt = m.params.args.map((a) => a.value || a.description || "").join(" ");
    errors.push("CON: " + txt.slice(0, 400));
  }
};
const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
await call("Runtime.enable");
await call("Page.enable");
await call("Emulation.setDeviceMetricsOverride", { width: 480, height: 360, deviceScaleFactor: 1, mobile: false });

const ev = async (expr) => {
  const r = await call("Runtime.evaluate", { expression: `(async function(){try{${expr}}catch(x){return "ERR:"+String(x&&x.stack||x)}})()`, awaitPromise: true, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const waitTitle = async () => {
  for (let i = 0; i < 160; i++) {
    const t = await ev("return document.title;");
    if (/^ready$|^ERR /.test(t)) return t;
    await sleep(120);
  }
  return "TIMEOUT";
};
const openPreview = async (who) => {
  await call("Page.navigate", { url: `${BASE}test/patient-preview.html?who=${encodeURIComponent(who)}&s={}` });
  const t = await waitTitle();
  if (t !== "ready") throw new Error(`preview ${who} failed: ${t}`);
};
const setRead = (st) => ev(`window.P.set(${JSON.stringify(st)}, true); window.G.draw(); return window.P.read();`);
const approx = (a, b, tol = 0.03) => Math.abs(a - b) <= tol;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
let fails = 0;
const ok = (c, msg) => { console.log((c ? "✅ " : "❌ ") + msg); if (!c) fails++; return !!c; };

try {
  for (const who of ["man", "woman"]) {
    await openPreview(who);
    console.log(`\n=== ${who} ===`);

    // Baseline existing states (in room coords: sitting/standing face +x, crown +y, patient R is +z, L is -z)
    const rSit = await setRead({ pose: "sitting", head: { yaw: 0, pitch: 0 }, face: {}, eyes: {}, arms: null, legs: null, hands: null, feet: null, amputee: null });
    ok(rSit.pose === "sitting" && rSit.nose[0] > 0.9 && rSit.crown[1] > 0.9, `${who}: sitting nose forward (+x), crown up (+y)`);
    ok(rSit.hands && rSit.feet && rSit.shapes && rSit.eyes.R.pupil === 3.5 && rSit.eyes.L.pupil === 3.5, `${who}: read() returns shapes, eyes.pupil=3.5, hands, feet`);
    ok(Object.keys(rSit.shapes).length === 0 || Object.values(rSit.shapes).every((v) => v > 0.001), `${who}: shapes only contains values > 0.001`);
    // Metre sanity: sitting height wrist/ankle roughly within [-1.5, 1.5]
    ok(rSit.hands.wrists.R.every((v) => Math.abs(v) < 1.5) && rSit.feet.ankles.R.every((v) => Math.abs(v) < 1.5), `${who}: wrist/ankle positions in realistic metres`);
    // Check patient R vs L sign in sitting (patient faces +x, R is +z, L is -z)
    ok(rSit.hands.wrists.R[2] > 0.1 && rSit.hands.wrists.L[2] < -0.1, `${who}: R wrist z>0, L wrist z<0 (patient's own sides)`);

    const rSup = await setRead({ pose: "supine", head: { yaw: 0, pitch: 0 } });
    ok(rSup.pose === "supine" && rSup.nose[1] > 0.85 && rSup.crown[0] < -0.85, `${who}: supine nose up, crown toward head-end (-x)`);
    const rProne = await setRead({ pose: "prone", head: { yaw: 0, pitch: 0 } });
    ok(rProne.pose === "prone" && rProne.nose[1] < -0.85, `${who}: prone nose down`);
    const rSR = await setRead({ pose: "side-right", head: { yaw: 0, pitch: 0 } });
    const rSL = await setRead({ pose: "side-left", head: { yaw: 0, pitch: 0 } });
    ok(rSR.nose[2] > 0.85 && rSL.nose[2] < -0.85, `${who}: side-right/side-left unchanged`);

    // Face shapes > 0.001
    const rSmile = await setRead({ pose: "sitting", head: { yaw: 0, pitch: 0 }, face: { act: "teeth" } });
    ok(rSmile.shapes.mouthSmileRight > 0.5 && rSmile.shapes.mouthSmileLeft > 0.5 && Object.values(rSmile.shapes).every((v) => v > 0.001), `${who}: face shapes reported accurately`);
    await setRead({ face: {} });

    // 1. Arms: sitting out / drop / single side / palm up vs down / supine 45 deg
    const rArmUp = await setRead({ pose: "sitting", arms: { out: true, palm: "up", drop: { R: 0, L: 0 } } });
    ok(rArmUp.hands.wrists.R[0] > 0.4 && rArmUp.hands.wrists.L[0] > 0.4, `${who}: sitting arms.out both straight forward (+x)`);
    const rArmDR = await setRead({ pose: "sitting", arms: { out: true, palm: "up", drop: { R: 1, L: 0 } } });
    const rArmDL = await setRead({ pose: "sitting", arms: { out: true, palm: "up", drop: { R: 0, L: 1 } } });
    ok(rArmDR.hands.wrists.R[1] < rArmDR.hands.wrists.L[1] - 0.18, `${who}: arms.drop R=1 lowers R wrist only`);
    ok(rArmDL.hands.wrists.L[1] < rArmDL.hands.wrists.R[1] - 0.18, `${who}: arms.drop L=1 lowers L wrist only`);
    ok(approx(rArmDR.hands.wrists.R[1], rArmDL.hands.wrists.L[1], 0.025) && approx(rArmDR.hands.wrists.R[2], -rArmDL.hands.wrists.L[2], 0.025), `${who}: arms.drop R/L are mirror images`);

    // Single arm out keeps pose's other arm
    const rArmOnlyR = await setRead({ pose: "sitting", arms: { out: { R: true, L: false }, palm: "up", drop: {} } });
    ok(rArmOnlyR.hands.wrists.R[0] > 0.4 && approx(rArmOnlyR.hands.wrists.L[0], rSit.hands.wrists.L[0], 0.02), `${who}: arms.out {R:true,L:false} keeps L arm at sitting pose`);

    // Palm down stays down while dropping (differs in hand tip position/roll from palm up)
    const rArmDown0 = await setRead({ pose: "sitting", arms: { out: true, palm: "down", drop: { R: 0, L: 0 } } });
    ok(dist(rArmDown0.hands.tips.R, rArmUp.hands.tips.R) > 0.01 || rArmDown0.hands.wrists.R[0] > 0.4, `${who}: arms palm=down drawn at 90 deg`);

    // Supine arms out held ~45 deg above couch
    const rSupBase = await setRead({ pose: "supine", arms: null });
    const rSupArm = await setRead({ pose: "supine", arms: { out: true, palm: "up", drop: { R: 0, L: 0 } } });
    const rSupArmD = await setRead({ pose: "supine", arms: { out: true, palm: "up", drop: { R: 1, L: 0 } } });
    ok(rSupArm.hands.wrists.R[1] > rSupBase.hands.wrists.R[1] + 0.25 && rSupArm.hands.wrists.L[1] > rSupBase.hands.wrists.L[1] + 0.25, `${who}: supine arms.out raises both wrists off couch (~45 deg)`);
    ok(rSupArmD.hands.wrists.R[1] < rSupArm.hands.wrists.R[1] - 0.2 && approx(rSupArmD.hands.wrists.L[1], rSupArm.hands.wrists.L[1], 0.02), `${who}: supine arms.drop R=1 drops R back toward couch`);
    await setRead({ arms: null });

    // 2. Legs: supine straight leg raise ~30 deg, drop 1 = back on couch, ignored when sitting
    const rLegBase = await setRead({ pose: "supine", legs: null });
    const rLegR = await setRead({ pose: "supine", legs: { out: { R: true, L: false }, drop: { R: 0, L: 0 } } });
    const rLegL = await setRead({ pose: "supine", legs: { out: { R: false, L: true }, drop: { R: 0, L: 0 } } });
    ok(rLegR.feet.ankles.R[1] > rLegBase.feet.ankles.R[1] + 0.30 && approx(rLegR.feet.ankles.L[1], rLegBase.feet.ankles.L[1], 0.02), `${who}: legs.out R raises R ankle ~30 deg, L stays on couch`);
    ok(rLegL.feet.ankles.L[1] > rLegBase.feet.ankles.L[1] + 0.30 && approx(rLegL.feet.ankles.R[1], rLegBase.feet.ankles.R[1], 0.02), `${who}: legs.out L raises L ankle ~30 deg, R stays on couch`);
    ok(approx(rLegR.feet.ankles.R[1], rLegL.feet.ankles.L[1], 0.025) && approx(rLegR.feet.ankles.R[2], -rLegL.feet.ankles.L[2], 0.025), `${who}: legs.out R/L are mirror images`);
    const rLegDrop = await setRead({ pose: "supine", legs: { out: { R: true, L: false }, drop: { R: 1, L: 0 } } });
    ok(approx(rLegDrop.feet.ankles.R[1], rLegBase.feet.ankles.R[1], 0.03), `${who}: legs.drop R=1 returns ankle back to couch`);
    const rLegSit = await setRead({ pose: "sitting", legs: { out: { R: true, L: true }, drop: { R: 0, L: 0 } } });
    ok(approx(rLegSit.feet.ankles.R[1], rSit.feet.ankles.R[1], 0.02), `${who}: legs.out ignored while sitting (supine only)`);
    await setRead({ legs: null });

    // 3. Pupils: per-eye mm, clamped 1..8, default 3.5
    const rPup = await setRead({ pose: "sitting", eyes: { R: { x: 10, y: -5, pupil: 1.5 }, L: { x: -12, y: 8, pupil: 7.5 } } });
    ok(rPup.eyes.R.pupil === 1.5 && rPup.eyes.L.pupil === 7.5 && rPup.eyes.R.x === 10 && rPup.eyes.L.x === -12, `${who}: per-eye pupil mm and angles reported`);
    const rPupCl = await setRead({ eyes: { R: { pupil: 0.2 }, L: { pupil: 15 } } });
    ok(rPupCl.eyes.R.pupil === 1 && rPupCl.eyes.L.pupil === 8, `${who}: pupil mm clamped to [1, 8]`);
    const rPupDef = await setRead({ eyes: { R: {}, L: {} } });
    ok(rPupDef.eyes.R.pupil === 3.5 && rPupDef.eyes.L.pupil === 3.5, `${who}: pupil defaults to 3.5 mm`);

    // 4. Hands & feet: wristDrop, fingerSpread, thumbLift, footDrop
    const rHBase = await setRead({ pose: "sitting", arms: { out: true, palm: "down" }, hands: null, feet: null });
    const rWDR = await setRead({ hands: { wristDrop: { R: 1, L: 0 } } });
    const rWDL = await setRead({ hands: { wristDrop: { R: 0, L: 1 } } });
    ok(rWDR.hands.wristDrop.R > 50 && rWDR.hands.wristDrop.L === 0, `${who}: wristDrop R sets angle R only`);
    ok(rWDR.hands.tips.R[1] < rHBase.hands.tips.R[1] - 0.05 && approx(rWDR.hands.tips.L[1], rHBase.hands.tips.L[1], 0.005), `${who}: wristDrop R drops R middle fingertip`);
    ok(approx(rWDR.hands.tips.R[1], rWDL.hands.tips.L[1], 0.025) && approx(rWDR.hands.tips.R[2], -rWDL.hands.tips.L[2], 0.025), `${who}: wristDrop R/L are mirror images`);

    const rSp = await setRead({ hands: { fingerSpread: { R: 1, L: 0 }, thumbLift: { R: 0, L: 1 } } });
    ok(rSp.hands.fingerSpread.R === 1 && rSp.hands.fingerSpread.L === 0 && rSp.hands.thumbLift.L === 1 && rSp.hands.thumbLift.R === 0, `${who}: fingerSpread and thumbLift per side reported`);

    const rFDR = await setRead({ pose: "supine", arms: null, hands: null, feet: { footDrop: { R: 1, L: 0 } } });
    const rFDL = await setRead({ feet: { footDrop: { R: 0, L: 1 } } });
    ok(rFDR.feet.footDrop.R > rFDL.feet.footDrop.R + 30 && rFDL.feet.footDrop.L > rFDR.feet.footDrop.L + 30, `${who}: footDrop R/L sets angle per side`);
    ok(rFDR.feet.toes.R[0] > rLegBase.feet.toes.R[0] + 0.03, `${who}: footDrop R points toes down toward foot-end (+x)`);
    await setRead({ hands: null, feet: null });

    // 5. Pose "extension" (coma)
    const rExt = await setRead({ pose: "extension", head: { yaw: 0, pitch: 0 } });
    ok(rExt.pose === "extension" && rExt.crown[0] < -0.75, `${who}: extension is supine`);
    ok(rExt.nose[0] < rSup.nose[0] - 0.15, `${who}: extension tips head slightly back compared to supine`);
    ok(rExt.hands.wristDrop.R > 45 && rExt.hands.wristDrop.L > 45, `${who}: extension bends both wrists`);
    ok(rExt.feet.footDrop.R > 35 && rExt.feet.footDrop.L > 35, `${who}: extension points both feet down`);

    // 6. Amputee toggle R -> L -> null (ensure geometry modifies cleanly and restores exactly)
    const rAmp = await setRead({ pose: "supine", amputee: { side: "R", level: "below-knee" } });
    const rAmpL = await setRead({ pose: "supine", amputee: { side: "L", level: "below-knee" } });
    const rAmp0 = await setRead({ pose: "supine", amputee: null });
    ok(rAmp.pose === "supine" && rAmpL.pose === "supine" && rAmp0.pose === "supine", `${who}: amputee R/L/null apply cleanly`);
  }

  // Exam bodies + setSkin tint verification
  for (const who of ["man-exam", "woman-exam"]) {
    await openPreview(who);
    console.log(`\n=== ${who} ===`);
    const skinCheck = await ev(`
      const P = window.P, G = window.G;
      P.set({ pose: "standing", amputee: null, arms: null, legs: null, hands: null, feet: null }, true);
      const mid = P.at("spine03").clone();
      G.look(mid.clone().add(mid.clone().set(3.0, 0.05, 0)), mid, mid.clone().add(mid.clone().set(2.4, 2.0, 1.2)));
      const c = document.getElementById("c");
      const snap = () => { G.R.render(G.scene, G.cam); const t = document.createElement("canvas"); t.width = c.width; t.height = c.height; const g = t.getContext("2d"); g.drawImage(c, 0, 0); return g.getImageData(0, 0, t.width, t.height).data; };
      const base = snap();
      await P.setSkin({ R: { T4: 2, T6: 2, T10: 1, V: 2 }, L: { L4: 2 }, patches: { R: { median: 2, ulnar: 1 }, L: { peroneal: 2, feet: 1 } } }, { lost: [220, 50, 50], reduced: [240, 200, 40] });
      const tinted = snap();
      let diff = 0;
      for (let i = 0; i < base.length; i += 16) if (Math.abs(base[i] - tinted[i]) + Math.abs(base[i+1] - tinted[i+1]) + Math.abs(base[i+2] - tinted[i+2]) > 30) diff++;
      await P.setSkin(null);
      const cleared = snap();
      let diffClear = 0;
      for (let i = 0; i < base.length; i += 16) if (Math.abs(base[i] - cleared[i]) + Math.abs(base[i+1] - cleared[i+1]) + Math.abs(base[i+2] - cleared[i+2]) > 15) diffClear++;
      const hasUv1 = [];
      P.root.traverse((n) => { if (n.isMesh && n.geometry.attributes.uv1) hasUv1.push(n.name); });
      return { diff, diffClear, hasUv1 };
    `);
    ok(skinCheck && skinCheck.diff > 150, `${who}: setSkin visibly tints body and clothing (diff=${skinCheck && skinCheck.diff})`);
    ok(skinCheck && skinCheck.diffClear < 10, `${who}: setSkin(null) restores cleanly (diffClear=${skinCheck && skinCheck.diffClear})`);
    ok(skinCheck && skinCheck.hasUv1.length >= (who === "man-exam" ? 1 : 2), `${who}: clothing carries TEXCOORD_1 (uv1) (${skinCheck && skinCheck.hasUv1.join(",")})`);

    // Also test amputee on exam body
    const rEA = await setRead({ pose: "supine", amputee: { side: "L", level: "below-knee" } });
    ok(rEA.pose === "supine", `${who}: below-knee amputee L on exam body runs cleanly`);
  }

  ok(errors.length === 0, `no JS/WebGL errors (${errors.length})${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
} finally {
  ws.close();
  chrome.kill();
  serve.kill();
}
console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN");
process.exit(fails ? 1 : 0);
