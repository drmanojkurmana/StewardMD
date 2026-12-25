/* Neûron Lesion Lab in the real app: the hub, making a lesion, a patient from bedside to answer, and nothing wider than the
   screen on a small phone (Hindi), a phone and an iPad.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-neuron-lesion-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("neuron-lesion", [8976, 9476], { id: "smdNeuron", G: "NEURON", key: "smd_neuron_prefs", files: /\/neuron|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
await h.size(390, 844); await h.app("?neuron=1"); await h.theme(true); if (!ok(await h.labs(), "Labs tab")) await h.end();
ok(/Stroke Lab/.test(await text()) && !/Opens after/.test(await text()), "the Stroke Lab is listed and open"); await shot("hub");
await tap("[data-act=lab][data-t=stroke]"); ok(await until(`return document.querySelectorAll("#smdNeuron [data-act=nscase]").length===20;`), "tapping it lists 20 patients"); await ev(`NEURON.back(); return 1;`); await until(`return !!document.querySelector("#smdNeuron .ol-labs");`);
await tap("[data-act=lab][data-t=lesion]"); ok(await until(`return document.querySelectorAll("#smdNeuron .ol-case").length===24;`), "24 patients are listed");
ok(!/capsule|Wallenberg|cauda|plexus/i.test(await text()), "the list does not give a diagnosis away"); await shot("list");
await tap("[data-act=nlmake]"); await sleep(500); let t = await text();
ok(/Right arm and leg weak/.test(t) && /Right lower face weak/.test(t) && /Internal capsule, left side/.test(t), "a left capsule lesion weakens the right face, arm and leg"); await shot("make");
await tap("[data-act=nlstage][data-v=early]"); t = await text(); ok(/arm and leg floppy/.test(t) && !/stiff/.test(t), "first hours: floppy"); await tap("[data-act=nlstage][data-v=late]"); ok(/arm and leg stiff/.test(await text()), "weeks later: stiff");
await tap("[data-act=nllevel][data-v=medulla]"); await ev(`document.querySelector('#smdNeuron path[data-act=nlspot][data-o=medulla-lateral][data-s=L]').dispatchEvent(new MouseEvent("click",{bubbles:true})); return 1;`); // an SVG path has no click() t = await text(); ok(/Lateral medulla, left side/.test(t) && /Pinprick lost on the left: face/.test(t) && /Pinprick lost on the right: arm, trunk and leg/.test(t), "a tap on the picture's left-sided zone gives a left lesion with crossed pain loss");
await tap("[data-act=nltab][data-v=feel]"); await sleep(900);
// Red skin sits on the patient's right (the picture's left half) in the front view. Mean red over green of the bare shins, times 100.
const red = () => ev(`var c=document.querySelector('#smdNeuron .np-tall .np-cv canvas'), k=document.createElement("canvas"), n=[0,0], m=[0,0]; k.width=c.width; k.height=c.height; var g=k.getContext("2d"); g.drawImage(c,0,0); var d=g.getImageData(0,Math.round(k.height*0.7),k.width,Math.round(k.height*0.18)).data; for(var i=0;i<d.length;i+=4) if(d[i+3]>200 && d[i]>70 && d[i]>d[i+1]*1.25){ var z=i/4%k.width<k.width/2?0:1; n[z]+=d[i]/Math.max(1,d[i+1]); m[z]++; } return [Math.round(n[0]/Math.max(1,m[0])*100),Math.round(n[1]/Math.max(1,m[1])*100)];`);
const live = () => until(`var c=NEURON_PATIENT.test.cur(); return !!c && !!c.live;`, 40000); await live(); await sleep(600);
const f = await red(); await tap("[data-act=nlturn][data-v=back]"); let b = null; for (let i = 0; i < 40; i++) { await sleep(500); b = await red(); if (b && b[1] > b[0] + 40) break; } // a CI machine without a GPU turns slowly
ok(f && f[0] > f[1] + 40, "front view: the right of the body is red " + f); ok(b && b[1] > b[0] + 40, "back view: mirrored " + b); await shot("feel");
await ev(`NEURON.back(); return 1;`); await tap('[data-act=nlcase][data-t="l-01"]'); ok(/Woke|woke/.test(await text()) && !/capsule/i.test(await text()), "bedside: story without the answer"); await shot("bedside");
for (const x of ["face", "eyes", "power", "jerks", "feel", "move"]) { await tap(`[data-act=nltab][data-v=${x}]`); await sleep(250); await shot("exam-" + x); }
await tap("[data-act=nlgo]"); ok(await ev(`return document.querySelector("#smdNeuron [data-act=nlmark]").disabled;`) === true, "no mark before a place is chosen");
await tap("[data-act=nllevel][data-v=deep]"); await tap("button[data-act=nlspot][data-o=capsule]"); await tap("[data-act=nlside][data-v=R]"); await shot("mark"); await tap("[data-act=nlmark]");
t = await text(); ok(/Level: right/.test(t) && /Side: the other side/.test(t) && /Place: right/.test(t), "right place on the wrong side is marked as exactly that"); ok(/It would not explain/.test(t), "and the difference is shown"); await shot("answer");
ok(await ev(`return !!document.querySelector("#smdNeuron [data-act=ollesson]");`) === true, "a lesson is linked"); await tap("[data-act=ollesson]"); ok(await until(`return /Cortex or capsule/.test(document.getElementById("smdNeuron").innerText);`), "the lesson opens"); await sleep(500); await shot("lesson");
await ev(`NEURON.back(); return 1;`); ok(await until(`return !!document.querySelector("#smdNeuron .nl-res");`), "back returns to the answer");
await tap("[data-act=nlcase][data-t=l-02]"); await tap("[data-act=nlgo]"); await tap("[data-act=nllevel][data-v=cortex]"); await tap("button[data-act=nlspot][data-o=mca-sup]"); await tap("[data-act=nlside][data-v=L]"); await tap("[data-act=nlmark]"); ok(/You found it/.test(await text()), "a right answer is right");
await ev(`NEURON.back(); return 1;`); ok(await until(`return !!document.querySelector("#smdNeuron .ol-mark.ok") && !!document.querySelector("#smdNeuron .ol-mark.no");`), "both results are kept on the list");
// The 3D brain: it takes the place of the drawing, a tap on it chooses a place on the patient's side, and the kill switch brings the drawing back.
await tap("[data-act=nlmake]"); await tap("[data-act=nllevel][data-v=cortex]"); await tap("[data-act=nlside][data-v=R]"); ok(await until(`return !!document.querySelector("#smdNeuron .nl-pic.nb.live canvas");`, 60000), "the 3D brain is live");
const poke = async (x, y) => { await sleep(300); await until(`return document.querySelector("#smdNeuron .nb-cv").hasAttribute("data-rest");`, 60000); // a tap takes what is under the finger, so the view must have stopped turning
  await ev(`var c=document.querySelector("#smdNeuron .nb-cv"), r=c.getBoundingClientRect(), o={bubbles:true,pointerId:7,isPrimary:true,clientX:r.left+r.width*${x},clientY:r.top+r.height*${y}}; c.dispatchEvent(new PointerEvent("pointerdown",o)); c.dispatchEvent(new PointerEvent("pointerup",o)); return 1;`); await sleep(400); return ev(`var p=document.querySelector("#smdNeuron button[data-act=nlspot][aria-pressed=true]"), d=document.querySelector("#smdNeuron [data-act=nlside][aria-pressed=true]"); return (p?p.getAttribute("data-o"):"")+" "+(d?d.getAttribute("data-v"):"");`); };
let hit = await poke(0.74, 0.36); ok(hit === "mca-sup R", "a tap on the frontal lobe chooses the upper division, right: " + hit); await shot("brain-tap");
await tap("[data-act=nllevel][data-v=cord]"); hit = await poke(0.25, 0.50); ok(hit === "cord-hemi R", "a tap on the left edge of the cut cord is the patient's right half: " + hit);
await tap("[data-act=nllevel][data-v=nerve]"); await until(`return !!document.querySelector("#smdNeuron .nl-pic.nb.live[data-level=nerve]");`, 60000); hit = await poke(0.385, 0.80); ok(hit === "peroneal R", "a tap on the shin of the 3D man chooses the right common peroneal nerve: " + hit); await until(`return document.querySelector("#smdNeuron .nb-cv").hasAttribute("data-rest");`, 60000); await shot("nerve-tap");
await tap("[data-act=nllevel][data-v=root]"); await sleep(500); ok(!/undefined|NaN/.test(await text()), "roots draw");
await ev(`localStorage.setItem("smd_neuron_brain","0"); return 1;`); await tap("[data-act=nllevel][data-v=pons]"); ok(await ev(`return !document.querySelector("#smdNeuron .nb-cv") && !!document.querySelector("#smdNeuron .nl-pic.sec svg.sec-pons");`), "switched off: the drawing is back"); await ev(`localStorage.removeItem("smd_neuron_brain"); return 1;`);
for (const [w, hh, dark, hi, n] of [[320, 640, false, true, "320"], [390, 844, false, false, "light"], [844, 390, true, false, "land"], [1024, 1366, false, false, "ipad"], [1194, 834, true, true, "ipadland"]]) {
  await h.size(w, hh); await h.theme(dark); await ev(`NEURON.close(); var p=JSON.parse(localStorage.getItem("smd_neuron_prefs")||"{}"); p.lang=${hi ? '"hi"' : '"en"'}; localStorage.setItem("smd_neuron_prefs",JSON.stringify(p)); return 1;`); await h.labs();
  await tap("[data-act=lab][data-t=lesion]"); await until(`return !!document.querySelector("#smdNeuron .ol-case");`); let bad = await h.wide();
  await tap("[data-act=nlmake]"); await sleep(400); bad = bad || await h.wide(); await shot("make-" + n);
  for (const x of ["eyes", "power", "jerks", "feel"]) { await tap(`[data-act=nltab][data-v=${x}]`); await sleep(200); bad = bad || await h.wide(); }
  for (const l of ["cortex", "visual", "midbrain", "pons", "medulla", "cerebellum", "cord", "root", "plexus", "nerve"]) { await tap(`[data-act=nllevel][data-v=${l}]`); await sleep(60); bad = bad || await h.wide(); }
  ok(!bad, `${w}x${hh}${hi ? " Hindi" : ""}: fits` + (bad ? " " + bad : "")); ok(!/[\u2013\u2014]|undefined|NaN/.test(await text()), "clean text at " + w);
}
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
