/* Otós Vertigo, Ear and Scope labs in the real app: each lab from its list to a saved answer, the 3D view drawing,
   and nothing wider than the screen on a small phone (Hindi), a phone and an iPad. LAB=vertigo|ear|scope runs one.
   USAGE: LAB=ear PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-otos-labs-ui.mjs */
import { start } from "./otos-harness.mjs";
const LAB = process.env.LAB || "vertigo,ear,scope", h = await start("otos-labs-" + LAB, [8972, 9472]), { ok, ev, until, tap, text, shot, sleep } = h, has = (x) => LAB.split(",").includes(x);
// The 3D canvas holds a picture, not one flat colour.
const drawn = (id) => ev(`var c=document.getElementById(${JSON.stringify(id)}); if(!c||!c.width) return "no canvas"; var t=document.createElement("canvas"); t.width=t.height=24; var p=document.getElementById("olPlate"); if(p) p.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft"})); return await new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(function(){ var g=t.getContext("2d"); g.drawImage(c,0,0,24,24); var d=g.getImageData(0,0,24,24).data,s={}; for(var i=0;i<d.length;i+=4) s[(d[i]>>4)+","+(d[i+1]>>4)+","+(d[i+2]>>4)]=1; r(Object.keys(s).length>8); });});});`);
await h.size(390, 844); await h.app(); await h.theme(true); if (!ok(await h.labs(), "Labs tab")) await h.end();
ok(await ev(`return document.querySelectorAll("#smdOtos .ol-lab[data-act=lab]").length;`) === 4, "four labs are listed"); await shot("hub");
const lab = async (id, n) => { await tap(`[data-act=lab][data-t=${id}]`); return ok(await until(`return document.querySelectorAll("#smdOtos .ol-case").length===${n};`), `${id}: ${n} cases listed`); };
if (has("vertigo")) {
  await lab("vertigo", 20); await shot("v-list"); await tap('[data-act=ovcase][data-t="v-01"]'); await tap("[data-act=ovtab][data-v=tests]"); await sleep(1500);
  await tap('[data-act=ovtest][data-v="dixhallpike-R"]'); await sleep(7500); await tap("[data-act=ovsay]"); await shot("v-tests");
  ok(/Fast beats up\. The top of the eye turns towards the patient's right ear/.test(await text()), "right Dix-Hallpike: up, top of the eye to the right ear");
  ok(await ev(`var c=document.getElementById("ovEyes"); return c.width<2000 && c.height<1200;`) === true && await drawn("ovEyes") === true, "eyes are drawn at a stable size");
  // The 3D patient: position, which way the eyes really move, and that he is visible.
  const seen = () => ev(`var c=document.getElementById("ovPatient"); if(!c||+getComputedStyle(c).opacity<0.9) return "hidden"; var g=c.getContext("2d").getImageData(0,0,c.width,c.height).data, n=0; for(var i=3;i<g.length;i+=40) if(g[i]>200) n++; return n/(g.length/40)>0.08;`);
  const read = async () => JSON.parse(await ev(`return JSON.stringify(OTOS._vertigo.view().read());`));
  const still = () => until(`return !OTOS._vertigo.view().read().moving;`, 20000);
  await still(); let r = await read(); ok(r.nose[1] > 0.4 && r.nose[2] > 0.4 && r.crown[1] < -0.15 && !r.moving, "right Dix-Hallpike: face up and to the patient's right, crown below level " + JSON.stringify([r.nose, r.crown].map((v) => v.map((x) => +x.toFixed(2)))));
  // The quick phase from the values the 3D eyes are given (screen axes: x right, y down, rot clockwise), sampled finely.
  const quick = async () => JSON.parse(await ev(`var b=[0,0,0],p=null; for(var t=8;t<11;t+=0.004){ var e=OTOS._vertigo.eyes(t).R, q=[-e.x,-e.y,-e.rot]; if(p) for(var k=0;k<3;k++) if(Math.abs(q[k]-p[k])>Math.abs(b[k])) b[k]=q[k]-p[k]; p=q; } return JSON.stringify(b);`));
  let f = await quick(); ok(f[1] > 0.005 && f[2] > 0.005, "the quick phase is up and turns the top of the eye to the patient's right " + JSON.stringify(f.map((x) => +x.toFixed(3)))); ok(await seen() === true, "the patient on the couch is visible");
  await tap('[data-act=ovtest][data-v="dixhallpike-L"]'); await still(); r = await read(); ok(r.nose[2] < -0.4 && r.crown[1] < -0.15, "left Dix-Hallpike: the mirror image");
  await tap('[data-act=ovtest][data-v="impulse-R"]'); await tap("[data-act=ovsay]"); ok(/HINTS does not apply/.test(await text()), "HINTS is refused for brief positional vertigo");
  await tap("[data-act=ovtab][data-v=ans]"); await tap('[data-act=ovans][data-o="pc-canal-R"]'); await tap("[data-act=ovtab][data-v=treat]"); await tap('[data-act=ovtx][data-o="epley-R"]'); await shot("v-treat");
  await tap("[data-act=ovdo]"); await sleep(1200); for (let i = 0; i < 5; i++) { await tap("[data-act=ovnext]"); await sleep(i === 1 ? 2200 : 250); if (i === 1) { await shot("v-man"); ok(await seen() === true, "the patient is visible while the manoeuvre is practised"); await still(); ok((await read()).crown[1] < -0.15, "and lies with the head hanging in step 2"); ok(await until(`var c=document.getElementById("ovCanal"), f=c&&c.parentNode; return !!f && f.classList.contains("ready") && OTOS._vertigo.view().canalState().k>=1;`, 25000), "the 3D inner ear shows the crystals " + await ev(`return JSON.stringify(OTOS._vertigo.view().canalState());`)); await ev(`document.getElementById("ovCanal").scrollIntoView({block:"end"}); return 1;`); await sleep(500); await shot("v-canal"); await ev(`document.querySelector("#smdOtos .sp-scroll").scrollTop=0; return 1;`); } }
  ok(/The debris has left the canal/.test(await text()), "Epley on the right side clears the canal"); await sleep(1700); await shot("v-man-end");
  await tap("[data-act=ovear][data-v=L]"); for (let i = 0; i < 5; i++) { await tap("[data-act=ovnext]"); await sleep(120); } ok(/still in the canal/.test(await text()), "Epley on the wrong side does not");
  await ev(`OTOS.back(); OTOS.back(); return 1;`); ok(await until(`return !!document.querySelector("#smdOtos .ol-mark.ok");`), "the solved case is marked");
}
if (has("ear")) {
  if (has("vertigo")) await ev(`OTOS.back(); return 1;`); await lab("ear", 25); await tap('[data-act=oecase][data-t="aom_bulging"]'); await sleep(2200); await shot("e-bent"); ok(await drawn("olView") === true, "the otoscope view draws");
  await tap("[data-act=oepull][data-v=up]"); ok(/Try the other way/.test(await text()), "pulling a toddler's pinna up is wrong"); await tap("[data-act=oepull][data-v=down]"); await until(`return !!document.querySelector("#smdOtos [data-act=oeans]");`); await sleep(1500); await shot("e-case");
  await tap("[data-act=oepuff]"); ok(/does not move/.test(await text()), "a bulging drum does not move"); ok(await ev(`return !/Hawke/.test(document.getElementById("smdOtos").textContent);`) === true, "no credit before the answer"); ok(await until(`return !!document.querySelector("#smdOtos [data-act=srview][data-k=ear]");`), "the real picture button is there"); await tap("[data-act=srview][data-k=ear]"); ok(await until(`var f=document.querySelector("#smdOtos .sr-frame"); return !!f && f.getAttribute("data-state")==="ok";`), "the real photograph loads before the answer"); await shot("e-real"); await tap("[data-act=oeans][data-o=aom_bulging]"); ok(/Credit: Michael Hawke MD/.test(await text()) && /spokes of a wheel/.test(await text()), "after the answer it has its words, credit and licence"); await shot("e-real-ans"); await tap("[data-act=srview][data-k=ear]"); ok(await until(`return !!document.querySelector("#smdOtos .ol-opt.ok");`), "the finding is named and explained"); await sleep(900); await shot("e-answer");
  await ev(`OTOS.back(); return 1;`); await tap("[data-act=oemarks]"); await sleep(2200);
  // tap the middle of the drum: the umbo is there on both ears
  const hit = async () => ev(`var p=document.getElementById("olPlate"), r=p.getBoundingClientRect(), n=0, x, y; for(y=0.40;y<0.62&&!document.querySelector("#smdOtos [data-act=oenext]");y+=0.03) for(x=0.44;x<0.60&&!document.querySelector("#smdOtos [data-act=oenext]");x+=0.05){ var o={pointerId:1,clientX:r.left+r.width*x,clientY:r.top+r.height*y,bubbles:true}; p.dispatchEvent(new PointerEvent("pointerdown",o)); p.dispatchEvent(new PointerEvent("pointerup",o)); break; } return !!document.querySelector("#smdOtos [data-act=oenext]");`);
  ok(await hit() === true, "a tap on the drum is judged"); await shot("e-marks"); ok(await ev(`return !document.getElementById("olDot").hidden;`) === true, "and the right place is shown");
  await ev(`OTOS.back(); return 1;`);
}
if (has("scope")) {
  if (has("vertigo") || has("ear")) await ev(`OTOS.back(); return 1;`); await lab("scope", 31); await shot("s-list");
  await tap("[data-act=osroute][data-t=nose-middle]"); await sleep(3200); await shot("s-walk"); ok(await drawn("olView") === true, "the nose draws"); await tap("[data-act=osnext]"); await sleep(2600); await shot("s-walk2"); ok(await ev(`return !document.getElementById("olDot").hidden;`) === true, "the stop is marked");
  await ev(`OTOS.back(); return 1;`); await tap("[data-act=oscase][data-t=left_rln_palsy]"); await sleep(3000); await shot("s-palsy"); ok(await drawn("olView") === true, "the larynx draws");
  await tap("[data-act=osview][data-v=theatre]"); ok(/on your right/.test(await text()), "theatre view: the patient's right cord is on the right"); await tap("[data-act=osview][data-v=camera]"); await tap("[data-act=osmode][data-v=say]"); await tap("[data-act=osslow]"); await sleep(900); await shot("s-say");
  await tap("[data-act=osans][data-o=left_rln_palsy]"); ok(await until(`return !!document.querySelector("#smdOtos .ol-opt.ok");`), "the palsy is named and explained");
  await ev(`OTOS.back(); return 1;`); await tap("[data-act=oscase][data-t=supraglottitis]"); ok(await ev(`return !document.getElementById("olView");`) === true, "supraglottitis is not scoped before the airway question"); await tap("[data-act=osgate][data-o=scope]"); ok(/Stop\. Touching/.test(await text()), "scoping it in clinic is stopped"); await shot("s-gate");
  await tap(".ol-go[data-act=osgate]"); ok(await until(`return !!document.getElementById("olView");`), "with the airway team the view opens"); await ev(`OTOS.back(); return 1;`);
}
ok(h.errors.length === 0, "no script or shader errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300));
const views = { vertigo: ['[data-act=ovcase][data-t="v-06"]', "[data-act=ovtab][data-v=tests]", "[data-act=ovtest][data-v=skew]"], ear: ["[data-act=oecase][data-t=wax]", "[data-act=oepull][data-v=up]"], scope: ["[data-act=oscase][data-t=vocal_nodules]"] };
for (const [w, hh, dark, hi, n] of [[320, 640, false, true, "320"], [390, 844, false, false, "light"], [844, 390, true, false, "land"], [1024, 1366, false, false, "ipad"], [1194, 834, true, true, "ipadland"]]) for (const l of Object.keys(views).filter(has)) {
  await h.size(w, hh); await h.theme(dark); await ev(`OTOS.close(); return 1;`); await ev(`var p=JSON.parse(localStorage.getItem("smd_otos_prefs")||"{}"); p.lang=${hi ? '"hi"' : '"en"'}; p.tab="clinic"; localStorage.setItem("smd_otos_prefs",JSON.stringify(p)); return 1;`); await h.labs();
  await tap(`[data-act=lab][data-t=${l}]`); await until(`return !!document.querySelector("#smdOtos .ol-case");`); let b = await h.wide(); for (const t of views[l]) { await tap(t); await sleep(700); b = b || await h.wide(); } await sleep(1600); ok(!b, `${l} at ${w}x${hh}${hi ? " Hindi" : ""}: fits` + (b ? " " + b : "")); await shot(l[0] + "-" + n);
}
ok(!/[\u2013\u2014]|undefined|NaN/.test(await text()), "clean text"); ok(h.errors.length === 0, "no errors at any size " + h.errors.slice(0, 1).join("").slice(0, 300)); await h.end();
