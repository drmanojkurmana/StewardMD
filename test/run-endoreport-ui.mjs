/* Endoscopy Clinical Reporting: headless-browser replay test of the real app (CDP, like run-abx-ui.mjs).
 *
 * A synthetic "endoscopy tower" is drawn on a canvas in the page: a dark room, a tilted monitor, and on it a round
 * endoscopic view whose picture changes between scenes, with sensor noise (flicker bands on request). Its stream stands in for
 * the phone camera (getUserMedia is pointed at the canvas in this harness only). Speech is replayed as utterances with
 * measured timing, because this app build's Whisper gives no timing (the native change is in the draft PR).
 * Nothing here is patient data: the names and numbers are made up for the test.
 *
 * Checks, in the real app: the flag keeps everything off by default; the Endoscopy Lab hub card appears only with the
 * flag; the module loads; a case is created; live capture runs on the replayed video with the 30-second buffer;
 * a finding spoken while the lesion was on screen is linked (as a proposal) to a frame from before the scope moved;
 * a correction and a second lesion are handled; untimed typing offers a choice instead of guessing; capture and
 * previous view keep photographs; storage holds no readable patient name; a second case cannot read the first one's
 * photographs; review blocks signing until resolved; preview, A4 PDF build; signing needs the app-lock step and a
 * preview of the current revision; a validation-build marking is on the signed report; crash recovery asks for the
 * patient check; and the Endoscopy Lab simulator still opens.
 *
 * USAGE: CHROME=/path/to/chrome BASE=http://localhost:8994/ node test/run-endoreport-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8994/").replace(/\/?$/, "/");
const PORT = 9391, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/endoreport-ui-chrome-" + process.pid;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8994"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=430,932"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(async function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const waitFor = async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`return !!(${expr});`) === true) return true; await sleep(150); } return false; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return false; b.click(); return true;`);

async function attach(url) {
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.navigate", { url });
  const up = await waitFor("window.ENDOREPORT_LOADER && window.SMD_ENDOREPORT_FLAGS && window.ENDOLAB", 30000);
  await ev(`["introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  return up;
}

// The synthetic tower, installed in the page. Scenes: "lesion" (a pale ulcer on pink mucosa) and "away" (folds, no ulcer).
const TOWER = `
  if (window.__tower) return 1;
  var W = 960, H = 540, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  var scr = document.createElement("canvas"); scr.width = 400; scr.height = 300;
  var g = cv.getContext("2d"), s = scr.getContext("2d"), frame = 0, scene = "lesion", flick = 0;
  // the monitor: an affine (sheared, rotated) placement of the 400x300 screen
  var A = { a: 1.25, b: 0.08, c: -0.10, d: 1.20, e: 230, f: 70 };
  function corner(x, y) { return { x: A.a * x + A.c * y + A.e, y: A.b * x + A.d * y + A.f }; }
  var quad = [corner(0, 0), corner(400, 0), corner(400, 300), corner(0, 300)];
  function drawScreen() {
    s.fillStyle = "#000"; s.fillRect(0, 0, 400, 300);
    s.save(); s.beginPath(); s.arc(200, 150, 135, 0, Math.PI * 2); s.clip();
    // a scope move shifts where the light falls and where the dark lumen sits, as on a real tower
    var gx = scene === "lesion" ? 200 : 130, gy = scene === "lesion" ? 150 : 100;
    var grd = s.createRadialGradient(gx, gy, 10, gx, gy, 190);
    grd.addColorStop(0, scene === "lesion" ? "#e8a08a" : "#d07f6c"); grd.addColorStop(1, "#5a2018");
    s.fillStyle = grd; s.fillRect(0, 0, 400, 300);
    s.strokeStyle = "rgba(120,30,30,0.55)"; s.lineWidth = 3;
    for (var i = 0; i < 14; i++) { s.beginPath(); var yy = 30 + i * 18 + (scene === "away" ? 9 : 0); s.moveTo(60, yy); s.bezierCurveTo(140, yy + (scene === "lesion" ? 25 : -30), 260, yy - 20, 340, yy + 10); s.stroke(); }
    if (scene === "lesion") { s.fillStyle = "#f4efe2"; s.beginPath(); s.ellipse(225, 140, 28, 20, 0.3, 0, Math.PI * 2); s.fill(); s.strokeStyle = "#a0302a"; s.lineWidth = 5; s.stroke(); }
    else { s.fillStyle = "rgba(20,4,4,0.9)"; s.beginPath(); s.ellipse(270, 200, 34, 26, 0.5, 0, Math.PI * 2); s.fill(); s.fillStyle = "rgba(255,255,255,0.8)"; s.beginPath(); s.arc(120, 90, 9, 0, Math.PI * 2); s.fill(); }
    s.restore();
  }
  function draw() {
    frame++;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#1c1d20"; g.fillRect(0, 0, W, H);
    drawScreen();
    g.setTransform(A.a, A.b, A.c, A.d, A.e, A.f); g.drawImage(scr, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // sensor noise, and mains-like flicker bands only when a check asks for them (window.__tower.flicker = true):
    // since EndoScribe ERP8 a frame with flicker bands (banding > 0.35) is never proposed automatically, it goes to
    // the clinician to choose, so the default scene is a clean view like a good capture.
    flick = (flick + 1) % 3;
    if (window.__tower && window.__tower.flicker) { g.fillStyle = "rgba(0,0,0,0.05)"; for (var y = (frame * 7) % 40; y < H; y += 40) g.fillRect(0, y, W, 14); }
    var id = g.getImageData(0, 0, W, H), d = id.data;
    for (var k = 0; k < d.length; k += 4 * 37) { var n = ((k * 13 + frame * 7) % 9) - 4; d[k] += n; d[k + 1] += n; d[k + 2] += n; }
    g.putImageData(id, 0, 0);
  }
  draw();
  var timer = setInterval(draw, 1000 / 15);
  var stream = cv.captureStream(15);
  window.__tower = { setScene: function (x) { scene = x; draw(); }, scene: function () { return scene; }, quad: quad, stream: stream, canvas: cv,
    stop: function () { clearInterval(timer); stream.getTracks().forEach(function (t) { t.stop(); }); } };
  // Harness only: the "camera" is the tower canvas.
  navigator.mediaDevices.getUserMedia = function () { return Promise.resolve(window.__tower.stream); };
  return 1;`;

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

  /* ---- 1. flag off: nothing changes ---- */
  ok(await attach(BASE), "app boots with the clinical flag off");
  ok(await ev(`return window.SMD_ENDOREPORT_FLAGS.bool("smd_endoreport");`) === false, "clinical flag is off by default");
  ok(await ev(`return window.ENDOREPORT.open();`) === false, "opening the clinical module does nothing while the flag is off");
  ok(await ev(`return [...document.scripts].some(function(s){return /endoreport-model\\.js/.test(s.src);});`) === false, "no module code is loaded while the flag is off");
  await ev(`window.ENDOLAB.open(); return 1;`);
  ok(await waitFor(`document.querySelector('.ev-home [data-act="simulate"]') && document.querySelectorAll('#evCase option').length > 0`, 20000), "Endoscopy Lab simulator hub opens");
  ok(await ev(`return !document.querySelector('[data-act="clinical"]');`) === true, "the simulator hub shows no clinical entry while the flag is off");
  await ev(`window.ENDOLAB.close && window.ENDOLAB.close(); return 1;`);

  /* ---- 2. flag on (per device, by query), module loads from the simulator hub ---- */
  ok(await attach(BASE + "?endoreport=1"), "app boots with ?endoreport=1");
  await ev(TOWER);
  await ev(`return window.ENDOREPORT_LOADER.load().then(function(){ return 1; });`);
  ok(await ev(`return !!(window.ENDOREPORT_MODEL && window.ENDOREPORT_STORE && window.ENDOREPORT_PDF && window.ENDOREPORT_CAPTURE);`) === true, "module files load on demand");
  await ev(`return ENDOREPORT_STORE.wipe().then(function(){ return ENDOREPORT_STORE.setSetting("calibration", { camera: { quad: window.__tower.quad } }); }).then(function(){ return 1; });`);
  // with no app PIN set, the real identity step refuses
  ok(await ev(`return window.SMD_APPLOCK && SMD_APPLOCK.confirmIdentity ? SMD_APPLOCK.confirmIdentity("x","").then(function(r){ return r && r.ok === false; }) : false;`) === true, "with no app lock set, identity confirmation refuses");
  await ev(`window.ENDOLAB.open(); return 1;`);
  ok(await waitFor(`document.querySelector('[data-act="clinical"]')`, 20000), "the simulator hub shows the clinical entry with the flag on");
  await click('[data-act="clinical"]');
  ok(await waitFor(`document.querySelector('.erp-overlay.on [data-act="new"]')`), "clinical reporting hub opens from the simulator hub");
  ok(await ev(`return /not validated for clinical use|validation build/i.test(document.querySelector('.erp-overlay').textContent);`) === true, "the not-validated notice is on screen");

  /* ---- 3. new OGD case, live capture on the replayed tower ---- */
  await click('[data-act="new"][data-id="ogd"]');
  ok(await waitFor(`document.getElementById("erpNewForm")`), "new case form opens");
  ok(await ev(`return !document.querySelector('input[name=source][value=capture]');`) === true, "no capture-device choice when the app build has no capture component");
  await ev(`var f=document.getElementById("erpNewForm"); f.name.value="Harness Alpha"; f.mrn.value="TEST-0001"; f.id2.value="IP-TEST-1"; f.ageSex.value="50 M"; f.endoscopist.value="Dr Test"; f.querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`document.getElementById("erpStage") && ENDOREPORT._state().pipe && ENDOREPORT._state().pipe.status.state==="live"`), "live capture starts on the replayed video");
  ok(await waitFor(`ENDOREPORT._state().pipe.ring.items.length >= 12`, 15000), "frames enter the buffer");
  const st0 = await ev(`var p=ENDOREPORT._state().pipe; return JSON.stringify({ q: !!p.quad, w: p.status.warnings, last: p.ring.items[p.ring.items.length-1].metrics });`);
  console.log("   frame check:", st0);
  ok(JSON.parse(st0).q === true, "calibrated screen corners are in use");
  ok(await ev(`var m=ENDOREPORT._state().pipe.ring.items.slice(-1)[0].metrics; return !m.blank && !m.occluded && m.score > 0;`) === true, "the replayed endoscopic view passes the image checks");

  /* ---- 4. a finding spoken while the lesion is on screen, then the scope moves ---- */
  await sleep(3000);                                                  // the lesion is held on screen
  const onset = await ev(`return JSON.stringify(ENDOREPORT._state().pipe.now());`);
  await sleep(1200);                                                  // still speaking
  await ev(`window.__tower.setScene("away"); return 1;`);
  const moveT = await ev(`return ENDOREPORT._state().pipe.now().t;`);
  await sleep(800);
  const on = JSON.parse(onset);
  await ev(`ENDOREPORT._state().voice.feed("Antrum, single eight millimetre ulcer, clean base.", { t0: ${on.t}, epoch: ${JSON.stringify(on.epoch)}, t1: ${on.t + 1800} }); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().c.links.some(function(l){return l.origin==="auto";})`, 8000), "the spoken finding gets a proposed photograph automatically");
  const link = JSON.parse(await ev(`var c=ENDOREPORT._state().c, l=c.links.filter(function(x){return x.origin==="auto";})[0], p=c.photos.filter(function(x){return x.id===l.photoId;})[0]; return JSON.stringify({ status: l.status, t: p.t, origin: p.source, crop: p.crop });`));
  console.log("   auto link:", JSON.stringify(link), "scope moved at", moveT);
  ok(link.t < moveT, "the proposed photograph is from before the scope moved");
  ok(link.status === "proposed", "an automatic link is only a proposal until confirmed");
  ok(link.crop && link.crop.w > 0 && link.crop.h > 0, "the photograph was cropped to the flattened screen");

  /* ---- 5. correction, second lesion, untimed typing, commands ---- */
  await ev(`ENDOREPORT._state().voice.feed("Correction, ten millimetre."); return 1;`);
  ok(await ev(`var f=ENDOREPORT_MODEL.liveFindings(ENDOREPORT._state().c)[0]; return f && f.size && f.size.value===10;`) === true, "a spoken correction changes the size");
  await ev(`window.__tower.setScene("lesion"); return 1;`); await sleep(600);
  await ev(`var i=document.getElementById("erpTypeIn"); i.value="Duodenal bulb, ulcer Forrest 2a."; document.getElementById("erpType").querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`ENDOREPORT_MODEL.liveFindings(ENDOREPORT._state().c).length===2`), "typed second lesion is recorded");
  ok(await waitFor(`ENDOREPORT._state().tray.length>=1 && document.querySelector('[data-act="pickframe"]')`, 5000), "untimed typing offers recent views to choose from instead of guessing");
  await click('[data-act="pickframe"]');
  ok(await waitFor(`ENDOREPORT._state().c.links.filter(function(l){return l.status!=="removed";}).length>=2`, 6000), "the chosen view is linked to the second finding");
  await ev(`ENDOREPORT._state().voice.feed("Capture."); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().c.photos.length>=3`, 6000), "the spoken capture command keeps a photograph");
  console.log("   scenes in buffer:", await ev(`var p=ENDOREPORT._state().pipe, n=p.now(), fr=p.ring.window(n.t-30000,n.t,n.epoch); var sc=ENDOREPORT_SYNC.scenes(fr); return JSON.stringify({ frames: fr.length, scenes: sc.map(function(x){return [x.frames.length, x.hash];}), hd: fr.length>1 ? fr.map(function(f,i){ return i? ENDOREPORT_SYNC.hamming64(f.metrics.dhash, fr[i-1].metrics.dhash):0; }).join(",") : "" });`));
  await click('[data-act="prevview"]');
  ok(await waitFor(`ENDOREPORT._state().c.photos.length>=4`, 6000), "previous view keeps a photograph from earlier in the buffer");
  await ev(`ENDOREPORT._state().voice.feed("Sign the report."); return 1;`);
  ok(await ev(`return ENDOREPORT._state().c.status !== "signed";`) === true, "the report is never signed by voice");

  /* ---- 6. storage: encrypted, nothing readable about the patient ---- */
  await ev(`return ENDOREPORT_STORE.saveCase(ENDOREPORT._state().c).then(function(){return 1;});`);
  const raw = await ev(`return new Promise(function(res){ var rq=indexedDB.open("smd_endoreport"); rq.onsuccess=function(){ var db=rq.result, out=[], names=[].slice.call(db.objectStoreNames), left=names.length; if(!left) res(""); names.forEach(function(n){ var r=db.transaction(n).objectStore(n).getAll(); r.onsuccess=function(){ r.result.forEach(function(v){ out.push(JSON.stringify(v, function(k,x){ if (x instanceof ArrayBuffer) return new TextDecoder("latin1").decode(new Uint8Array(x)); if (ArrayBuffer.isView(x)) return new TextDecoder("latin1").decode(x); return x; })); }); if(--left===0) res(out.join("\\n")); }; }); }; rq.onerror=function(){res("");}; });`);
  ok(raw && raw.length > 100, "the store holds the case");
  ok(!/Harness Alpha|TEST-0001|IP-TEST-1|ulcer/i.test(raw), "the store has no readable patient name, ID or findings");

  /* ---- 7. a second case cannot read the first case's photographs ---- */
  const iso = await ev(`var a=ENDOREPORT._state().c, p=a.photos[0]; var b=ENDOREPORT_MODEL.newCase({ procedure:"colon", patient:{ name:"Harness Beta", mrn:"TEST-0002", id2:"IP-TEST-2" } });
    return ENDOREPORT_STORE.createCase(b).then(function(){ return ENDOREPORT_STORE.getBlob(b.id, p.storeKey); }).then(function(x){ var r1 = !x; var added = ENDOREPORT_MODEL.addPhoto(b, Object.assign({}, p, { caseId: a.id })); return ENDOREPORT_STORE.deleteCase(b.id).then(function(){ return JSON.stringify({ blobRefused: r1, photoRefused: !added || added.ok === false }); }); });`);
  console.log("   isolation:", iso);
  ok(JSON.parse(iso).blobRefused, "another case cannot read this case's photographs");
  ok(JSON.parse(iso).photoRefused, "a photograph from another case cannot be added");

  /* ---- 8. review, preview, PDF, sign ---- */
  await click('.erp-finish[data-act="toreview"]');
  ok(await waitFor(`ENDOREPORT._state().view==="review" && document.getElementById("erpImp")`), "review opens");
  ok(await ev(`return /to resolve before signing/.test(document.querySelector('.erp-overlay').textContent);`) === true, "review lists what blocks signing");
  // resolve: confirm links and findings, document every site, fill the required details, write the impression
  await ev(`var c=ENDOREPORT._state().c; c.links.forEach(function(l){ if(l.status==="proposed") ENDOREPORT_MODEL.confirmLink(c, l.photoId, l.findingId); }); return 1;`);
  for (let i = 0; i < 4; i++) { if (!(await click('[data-act="fconfirm"]'))) break; await sleep(300); }
  await ev(`document.querySelectorAll('select[data-site]').forEach(function(s){ if (s.value==="undocumented") { s.value = (s.getAttribute("data-site")==="antrum"||s.getAttribute("data-site")==="bulb") ? "abnormal" : "normal"; s.dispatchEvent(new Event("change",{bubbles:true})); } }); return 1;`);
  await ev(`document.querySelectorAll('input[data-field]').forEach(function(i){ if(!i.value){ i.value = i.getAttribute("data-field")==="indication" ? "Dyspepsia" : "Recorded in test"; i.dispatchEvent(new Event("change",{bubbles:true})); } }); return 1;`);
  await ev(`document.getElementById("erpImp").value="Antral ulcer, clean base [F01]\\nDuodenal bulb ulcer [F02]"; document.getElementById("erpRec").value="Proton pump inhibitor and review."; return 1;`);
  await click('[data-act="saveimp"]'); await sleep(400);
  const blocks = await ev(`return JSON.stringify(ENDOREPORT_MODEL.blockers(ENDOREPORT._state().c).map(function(x){return x.text;}));`);
  console.log("   remaining blockers:", blocks);
  ok(JSON.parse(blocks).length === 0, "every blocker can be resolved on the review screen");
  await click('[data-act="preview"]');
  ok(await waitFor(`ENDOREPORT._state().view==="preview"`), "preview opens");
  ok(await ev(`return /Fig\\. 1/.test(document.querySelector('.erp-paper').textContent);`) === true, "photographs appear as numbered figures in the preview");
  const pdf = await ev(`var st=ENDOREPORT._state(), c=st.c, r=ENDOREPORT_MODEL.reportModel(c), imgs={};
    return ENDOREPORT_PDF.load().then(function(){ return Promise.all(r.figures.map(function(f){ var p=ENDOREPORT_MODEL.photoById(c,f.photoId); return ENDOREPORT_STORE.getBlob(c.id,p.storeKey).then(function(b){ imgs[p.id]={bytes:b,w:p.crop.w,h:p.crop.h}; }); })); })
    .then(function(){ var doc=ENDOREPORT_PDF.build({ report:r, header:{ name:"Harness Alpha", id1:"TEST-0001", id2:"IP-TEST-1", date:"2026-12-16", endoscopist:"Dr Test" }, brand:{ name:"Test Hospital", unit:"Endoscopy" }, images:imgs, validated:false });
      var b=ENDOREPORT_PDF.bytesOf(doc), head=String.fromCharCode.apply(null, b.slice(0,5)); return JSON.stringify({ head: head, size: b.length, pages: doc.getNumberOfPages(), figs: r.figures.length, name: ENDOREPORT_PDF.fileName(r) }); });`);
  console.log("   pdf:", pdf);
  const P = JSON.parse(pdf);
  ok(P.head === "%PDF-" && P.size > 5000, "an A4 PDF is built with the photographs");
  ok(!/Harness|TEST-0001/.test(P.name), "the PDF file name carries no patient details");
  await click('[data-act="tosign"]');
  ok(await waitFor(`ENDOREPORT._state().view==="sign"`), "sign screen opens");
  ok(await ev(`return /needs the app lock/.test(document.querySelector('.erp-overlay').textContent);`) === true, "signing is refused while no app lock is set");
  // Harness only: stand in for an app PIN that the tester has set. The real step is SMD_APPLOCK.confirmIdentity.
  await ev(`SMD_APPLOCK.method = function(){ return "pin"; }; SMD_APPLOCK.confirmIdentity = function(){ return Promise.resolve({ ok: true }); }; return 1;`);
  // a change after preview must force a new preview
  await ev(`var c=ENDOREPORT._state().c; ENDOREPORT_MODEL.setRecommendations(c, "Proton pump inhibitor and review in clinic."); return 1;`);
  await click('[data-act="back"]'); await sleep(300); await click('[data-act="tosign"]'); await sleep(300);
  if (await ev(`return !!document.querySelector('[data-act="tosign"]');`)) { await click('[data-act="tosign"]'); await sleep(300); }
  ok(await ev(`return /changed after you last previewed/.test(document.querySelector('.erp-overlay').textContent) || ENDOREPORT._state().view !== "sign" || !document.getElementById("erpIdOk");`) === true, "a change after preview means previewing again before signing");
  await click('[data-act="preview"]'); await waitFor(`ENDOREPORT._state().view==="preview"`); await click('[data-act="tosign"]');
  ok(await waitFor(`document.getElementById("erpIdOk")`), "after a fresh preview the signing form shows");
  await click('[data-act="dosign"]'); await sleep(300);
  ok(await ev(`return ENDOREPORT._state().c.status !== "signed";`) === true, "signing needs the patient confirmation ticked");
  await ev(`document.getElementById("erpIdOk").checked=true; document.getElementById("erpSigName").value="Dr Test"; document.getElementById("erpPin").value="0000"; return 1;`);
  await click('[data-act="dosign"]');
  ok(await waitFor(`ENDOREPORT._state().c && ENDOREPORT._state().c.status==="signed"`, 6000), "the report is signed after the identity step");
  ok(await ev(`return !!ENDOREPORT._state().c.signature.validationBuild;`) === true, "the signature is marked as a validation-build signature");
  ok(await ev(`return /not for clinical use/i.test(document.querySelector('.erp-overlay').textContent);`) === true, "the signed preview says not for clinical use");
  ok(await ev(`return ENDOREPORT_MODEL.addUtterance(ENDOREPORT._state().c, { text: "Antrum, erosion." }).utterance === null;`) === true, "a signed report takes no more dictation");
  ok(await ev(`return !ENDOREPORT._state().pipe && !ENDOREPORT._state().voice;`) === true, "camera and dictation stop after signing");

  /* ---- 9. crash recovery: a draft left open asks for the patient check ---- */
  await click('[data-act="back"]'); await sleep(300); await click('[data-act="back"]'); await sleep(300);
  await ev(`while (ENDOREPORT.isOpen()) { if (!ENDOREPORT.back()) break; } return 1;`);
  await ev(`ENDOREPORT.open(); return 1;`);
  await waitFor(`document.querySelector('[data-act="new"][data-id="colon"]')`);
  await click('[data-act="new"][data-id="colon"]');
  await waitFor(`document.getElementById("erpNewForm")`);
  await ev(`var f=document.getElementById("erpNewForm"); f.name.value="Harness Gamma"; f.mrn.value="TEST-0003"; f.id2.value="IP-TEST-3"; f.querySelector('input[name=source][value=none]').checked=true; f.querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().c && ENDOREPORT._state().c.patient.mrn==="TEST-0003"`), "a dictation-only case starts");
  await ev(`ENDOREPORT._state().voice.feed("Lower oesophagus, Los Angeles grade B oesophagitis."); return ENDOREPORT_STORE.saveCase(ENDOREPORT._state().c).then(function(){return 1;});`);
  await ev(`window.__tower.stop(); return 1;`);
  ok(await attach(BASE + "?endoreport=1"), "the app restarts (simulated crash)");
  await ev(`window.ENDOREPORT.open(); return 1;`);
  ok(await waitFor(`document.querySelector('[data-act="recover"]')`, 15000), "the hub offers to carry on with the draft that was left open");
  await click('[data-act="recover"]');
  ok(await waitFor(`document.querySelector('[data-act="checkyes"]')`), "carrying on asks to confirm the patient first");
  ok(await ev(`return /Harness Gamma/.test(document.querySelector('.erp-overlay').textContent);`) === true, "the patient check names the patient");
  await click('[data-act="checkyes"]');
  ok(await waitFor(`ENDOREPORT._state().view==="review" && ENDOREPORT_MODEL.liveFindings(ENDOREPORT._state().c).length===1`), "the recovered draft has its finding");
  await ev(`while (ENDOREPORT.isOpen()) { if (!ENDOREPORT.back()) break; } return 1;`);
  ok(await ev(`return ENDOREPORT_STORE.listCases().then(function(r){ return r.length === 2 && r.every(function(x){ return !x.unreadable; }); });`) === true, "both reports are listed and readable after restart");
  ok(await ev(`return ENDOREPORT_STORE.wipe().then(function(){ return ENDOREPORT_STORE.listCases(); }).then(function(r){ return r.length === 0; });`) === true, "wiping removes every report from the device");

  /* ---- 9b. dictation on Whisper: the recording bar shows state, download, words as heard, pause and retry ---- */
  // Stand-ins: the native bridge's Whisper (the engine that writes the report) and the plugin's Apple live recogniser,
  // which must NOT be used while Whisper is present (it is less accurate on medical words).
  await ev(`var subs={}; window.__live={ starts:0, fire:function(e,d){ (subs[e]||[]).slice().forEach(function(f){ f(d); }); } };
    window.__wh={ runs:0, opts:null, stops:0 }; window.__natSaved = window.SMD_NATIVE;
    window.SMD_NATIVE = Object.assign({}, window.SMD_NATIVE || {}, {
      transcribeWhisper:function(o){ window.__wh.runs++; window.__wh.opts=o; return function(){}; },
      whisperCanFlush:function(){ return true; }, flushWhisper:function(){}, stopWhisper:function(){ window.__wh.stops++; }, cancelWhisper:function(){} });
    window.Capacitor = window.Capacitor || {}; window.Capacitor.Plugins = window.Capacitor.Plugins || {};
    window.Capacitor.Plugins.Whisper = { addListener:function(e,f){ (subs[e]=subs[e]||[]).push(f); return { remove:function(){} }; },
      liveStart:function(){ window.__live.starts++; return Promise.resolve({ok:true}); }, liveStop:function(){ return Promise.resolve({ok:true}); } };
    ENDOREPORT.close(); ENDOREPORT.open(); return 1;`);
  await waitFor(`document.querySelector('[data-act="new"][data-id="ogd"]')`);
  await click('[data-act="new"][data-id="ogd"]');
  await waitFor(`document.getElementById("erpNewForm")`);
  await ev(`var f=document.getElementById("erpNewForm"); f.name.value="Harness Delta"; f.mrn.value="TEST-0004"; f.id2.value="IP-TEST-4"; f.querySelector('input[name=source][value=none]').checked=true; f.querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`document.getElementById("erpRec") && window.__wh.runs===1`), "English dictation starts Whisper");
  ok(await ev(`return window.__live.starts===0 && /endoscop|oesophag|duoden/i.test(window.__wh.opts.initialPrompt||"");`) === true, "Apple live recognition is not used, and Whisper gets the endoscopy vocabulary");
  ok(await ev(`return document.getElementById("erpRecLab").textContent;`) === "Starting microphone", "the bar says the microphone is starting");
  await ev(`window.__wh.opts.onStateChange("downloading"); window.__wh.opts.onDownloadProgress(0.42); return 1;`);
  ok(await ev(`return document.getElementById("erpRecLab").textContent;`) === "Getting speech ready 42%", "first use shows the speech model download with a percent");
  await ev(`window.__wh.opts.onStateChange("recording"); return 1;`);
  ok(await ev(`return document.getElementById("erpRecLab").textContent==="Recording" && document.getElementById("erpRec").classList.contains("erp-rec-on");`) === true, "while recording the bar says Recording with the red dot");
  ok(await ev(`return /Speak now/.test(document.getElementById("erpLive").textContent);`) === true, "before any words the bar tells the doctor to speak");
  await ev(`window.__wh.opts.onPartial("antrum single eight millimetre"); return 1;`);
  ok(await ev(`return document.querySelector("#erpLive .erp-rec-now").textContent==="antrum single eight millimetre";`) === true, "words Whisper has heard show on screen before the sentence ends");
  await ev(`window.__wh.opts.onFlush("Antrum, single 8 mm ulcer, clean base.", {}); return 1;`);
  ok(await waitFor(`ENDOREPORT_MODEL.liveFindings(ENDOREPORT._state().c).length===1`), "a finished sentence becomes a finding");
  ok(await ev(`return /8 mm ulcer/.test(document.getElementById("erpLive").textContent);`) === true, "the live line keeps the last settled words");
  ok(await ev(`return document.getElementById("erpRec").getBoundingClientRect().width <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth;`) === true, "the bar fits the phone width with no sideways scroll");
  { await ev(`["splash","smdBootSplash"].forEach(function(id){ var sp=document.getElementById(id); if (sp) sp.style.display="none"; }); var ov=document.querySelector(".erp-overlay"); if (ov) ov.style.zIndex="2147483647"; return 1;`); const s = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync((process.env.CLAUDE_JOB_DIR || "/tmp") + "/endoscribe-recording.png", Buffer.from((s.result || s).data, "base64")); }
  await click('#erpPause');
  ok(await ev(`return document.getElementById("erpRecLab").textContent==="Paused" && window.__wh.stops>=1 && /Resume/.test(document.getElementById("erpPause").textContent);`) === true, "Pause stops Whisper and the bar says Paused");
  await click('#erpPause');
  ok(await waitFor(`window.__wh.runs===2`), "Resume starts Whisper again");
  await ev(`window.__wh.opts.onStateChange("recording"); window.__wh.opts.onError("mic-permission-denied"); return 1;`);
  ok(await ev(`return document.getElementById("erpRecLab").textContent==="Microphone stopped" && document.getElementById("erpPause").getAttribute("data-act")==="retryvoice";`) === true, "a failure says the microphone stopped and offers Try again");
  await click('#erpPause');
  ok(await waitFor(`window.__wh.runs===3`), "Try again starts dictation again");
  await ev(`ENDOREPORT.close(); delete window.Capacitor.Plugins.Whisper; window.SMD_NATIVE = window.__natSaved; return ENDOREPORT_STORE.wipe().then(function(){return 1;});`);

  /* ---- 9c. phone camera: the monitor is found by itself, only the screen is kept, instructions are on the picture ---- */
  await ev(TOWER);
  await ev(`ENDOREPORT.close(); ENDOREPORT.open(); return 1;`);
  await waitFor(`document.querySelector('[data-act="new"][data-id="ogd"]')`);
  await click('[data-act="new"][data-id="ogd"]');
  await waitFor(`document.getElementById("erpNewForm")`);
  await ev(`var f=document.getElementById("erpNewForm"); f.name.value="Harness Epsilon"; f.mrn.value="TEST-0005"; f.id2.value="IP-TEST-5"; f.querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().pipe && ENDOREPORT._state().pipe.status.state==="live"`), "the camera starts with no screen corners saved");
  ok(await ev(`return !ENDOREPORT._state().pipe.quad && /Point the camera at the endoscopy monitor|Monitor found/.test(document.getElementById("erpGuide").textContent);`) === true, "before the monitor is found, the picture says where to point the phone");
  ok(await waitFor(`ENDOREPORT._state().pipe.quad`, 12000), "the monitor screen is found by itself");
  const tq = await ev(`var p=ENDOREPORT._state().pipe, t=window.__tower.quad, q=p.quad, v=p.video; return JSON.stringify(q.map(function(pt,i){ return Math.max(Math.abs(pt.x-t[i].x)/v.videoWidth, Math.abs(pt.y-t[i].y)/v.videoHeight); }));`);
  console.log("   corner error (fraction of frame):", tq);
  ok(JSON.parse(tq).every((e) => e < 0.05), "the found corners sit on the real monitor corners");
  ok(await waitFor(`/Recording the monitor screen only|Hold the phone still|Glare|Blurred|Too dark|Flicker/.test(document.getElementById("erpGuide").textContent)`), "the picture says what is being recorded, or the one thing to fix");
  ok(await ev(`return !document.getElementById("erpVfRec").hidden && !!document.querySelector("#erpQuad .erp-qdim") && !!document.querySelector("#erpQuad .erp-qpoly:not(.erp-qcand)");`) === true, "REC shows, the monitor is outlined and the rest of the room is dimmed");
  ok(await waitFor(`(function(){ var it=ENDOREPORT._state().pipe.ring.items.slice(-1)[0], v=ENDOREPORT._state().pipe.video; return it && it.crop.bb.w < v.videoWidth * 0.95 && it.crop.bb.h < v.videoHeight * 0.95; })()`, 5000), "kept frames are cut to the screen, not the whole camera picture");
  ok(await ev(`var s=document.getElementById("erpStage"), v=ENDOREPORT._state().pipe.video, r=s.getBoundingClientRect(); return Math.abs(r.width/r.height - v.videoWidth/v.videoHeight) < 0.03;`) === true, "the picture keeps the camera's shape (not stretched)");
  ok(await ev(`var b=document.querySelector('.erp-shutter').getBoundingClientRect(); return b.width >= 64 && b.height >= 64 && b.bottom <= window.innerHeight;`) === true, "the capture button is large and on screen without scrolling");
  { await ev(`["splash","smdBootSplash"].forEach(function(id){ var sp=document.getElementById(id); if (sp) sp.style.display="none"; }); var ov=document.querySelector(".erp-overlay"); if (ov) ov.style.zIndex="2147483647"; return 1;`); await sleep(400); const s = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync((process.env.CLAUDE_JOB_DIR || "/tmp") + "/endoscribe-camera.png", Buffer.from((s.result || s).data, "base64")); }
  await click('[data-act="calibrate"]'); await waitFor(`document.querySelector('[data-act="clearcorners"]')`);
  await click('[data-act="clearcorners"]'); await sleep(400);
  ok(await ev(`return !ENDOREPORT._state().pipe.quad && /whole picture/.test(document.getElementById("erpGuide").textContent);`) === true, "Use the whole picture says so on the picture and stops the search");
  await sleep(1200);
  ok(await ev(`return !ENDOREPORT._state().pipe.quad;`) === true, "the search stays off after choosing the whole picture");
  await click('[data-act="calibrate"]'); await waitFor(`document.querySelector('[data-act="redetect"]')`);
  await click('[data-act="redetect"]');
  ok(await waitFor(`ENDOREPORT._state().pipe.quad`, 12000), "Find the screen again finds the monitor again");
  await ev(`ENDOREPORT.close(); window.__tower.stop && window.__tower.stop(); return ENDOREPORT_STORE.wipe().then(function(){return 1;});`);

  /* ---- 10. the simulator still works with the flag on ---- */
  await ev(`window.ENDOLAB.open(); return 1;`);
  ok(await waitFor(`document.querySelector('.ev-home [data-act="simulate"]') && document.querySelectorAll('#evCase option').length > 0`, 20000), "the Endoscopy Lab simulator still opens with its own cases");

  /* ---- 11. capture device through the native component's JavaScript contract ----
     Harness only: a stand-in for Capacitor.Plugins.EndoCapture that sends JPEG frames of the synthetic tower, the
     same events the iOS component sends. This checks the app side of the contract, not the native code. */
  ok(await attach(BASE + "?endoreport=1"), "the app boots again for the capture-device check");
  await ev(TOWER);
  await ev(`
    var C = window.Capacitor = window.Capacitor || {}; C.Plugins = C.Plugins || {};
    var prev = C.isPluginAvailable; var subs = [], timer = null, calls = { start: 0, stop: 0 };
    C.isPluginAvailable = function (n) { return n === "EndoCapture" ? true : (prev ? prev.call(C, n) : false); };
    C.Plugins.EndoCapture = {
      listSources: function () { return Promise.resolve({ supported: true, sources: [{ id: "h1", name: "Harness capture" }] }); },
      addListener: function (ev, fn) { var h = { ev: ev, fn: fn, remove: function () { subs = subs.filter(function (x) { return x !== h; }); } }; subs.push(h); return h; },
      start: function () { calls.start++; var sm = document.createElement("canvas"); sm.width = 640; sm.height = 360;
        timer = setInterval(function () { sm.getContext("2d").drawImage(window.__tower.canvas, 0, 0, 640, 360);
          var b64 = sm.toDataURL("image/jpeg", 0.8).split(",")[1];
          subs.forEach(function (h) { if (h.ev === "endoFrame") h.fn({ jpeg: b64, width: 640, height: 360, uptimeMs: performance.now() }); }); }, 160);
        return Promise.resolve({ ok: true, width: 640, height: 360 }); },
      stop: function () { calls.stop++; clearInterval(timer); timer = null; return Promise.resolve({ ok: true }); },
      pauseFrames: function () { clearInterval(timer); timer = null; },
      calls: calls, subs: function () { return subs.length; }
    };
    return window.ENDOREPORT_LOADER.load().then(function () { return ENDOREPORT_STORE.wipe(); }).then(function () { return 1; });`);
  await ev(`window.ENDOREPORT.open(); return 1;`);
  await waitFor(`document.querySelector('[data-act="new"][data-id="colon"]')`);
  await click('[data-act="new"][data-id="colon"]');
  ok(await waitFor(`document.querySelector('input[name=source][value=capture]')`), "the capture-device choice shows when the component is present");
  await ev(`var f=document.getElementById("erpNewForm"); f.name.value="Harness Delta"; f.mrn.value="TEST-0004"; f.id2.value="IP-TEST-4"; var r=f.querySelector('input[name=source][value=capture]'); r.checked=true; r.dispatchEvent(new Event("change", { bubbles: true })); return 1;`);
  // since EndoScribe ERP9 a capture case needs the video input chosen; with one connected device it is preselected
  ok(await waitFor(`document.getElementById("erpTower") && !document.getElementById("erpTowerBox").hidden && document.getElementById("erpTower").value==="h1"`, 6000), "the one connected capture device is listed and chosen");
  await ev(`document.getElementById("erpNewForm").querySelector('button[type=submit]').click(); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().pipe && ENDOREPORT._state().pipe.status.state==="live"`), "the capture device starts");
  ok(await ev(`return ENDOREPORT._state().pipe.status.origin;`) === "digital", "frames from a capture device are labelled digital, not monitor photographs");
  ok(await waitFor(`ENDOREPORT._state().pipe.ring.items.length >= 8`, 15000), "capture-device frames enter the 30-second buffer");
  const nat = await ev(`var p=ENDOREPORT._state().pipe, m=p.ring.items[p.ring.items.length-1].metrics; return JSON.stringify({ w: p.video.videoWidth, h: p.video.videoHeight, blank: m.blank, frozen: m.frozen });`);
  console.log("   capture device:", nat);
  ok(JSON.parse(nat).w === 640 && JSON.parse(nat).blank === false, "capture-device frames are full size and not blank");
  await ev(`Capacitor.Plugins.EndoCapture.pauseFrames(); return 1;`);
  ok(await waitFor(`ENDOREPORT._state().pipe.status.state==="lost"`, 6000), "when frames stop, the screen says the feed is lost");
  // Back from live capture asks before leaving; leaving stops the source.
  await ev(`ENDOREPORT.back(); return 1;`); await sleep(300);
  if (await ev(`return !!document.querySelector('[data-act="leaveyes"]');`)) await click('[data-act="leaveyes"]');
  await sleep(300);
  ok(await waitFor(`Capacitor.Plugins.EndoCapture.calls.stop >= 1 && Capacitor.Plugins.EndoCapture.subs() === 0`, 6000), "leaving stops the capture device and drops its listener");
  await ev(`return ENDOREPORT_STORE.wipe().then(function(){ return 1; });`);

  console.log(fails === 0 ? "\nALL GREEN: endoscopy clinical reporting replay test passed" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
