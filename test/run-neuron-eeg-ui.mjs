/* Neûron EEG Lab in the real app: scroll, mark, name, answer; every record drawn; nothing wider than the screen.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] [ALL=1] node test/run-neuron-eeg-ui.mjs   (ALL also saves a picture of each record) */
import { readFileSync } from "node:fs";
import { start } from "./otos-harness.mjs";
const h = await start("neuron-eeg", [8993, 9493], { id: "smdNeuron", G: "NEURON", key: "smd_neuron_prefs", files: /\/neuron|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
const C = JSON.parse(readFileSync(new URL("../neuron/eeg/cases.json", import.meta.url), "utf8")).cases, of = (id) => C.find((c) => c.id === id), right = (c) => c.ask.options.find((o) => o.correct).id, wrong = (c) => c.ask.options.find((o) => !o.correct).id;
const css = () => ev(`["neuron-eeg.css","neuron-nerve.css"].forEach(function(f){ if(document.querySelector('link[href*="'+f+'"]')) return; var l=document.createElement("link"); l.rel="stylesheet"; l.href=f; document.head.appendChild(l); }); return 1;`); // the loader line is the lead's; until then the test brings the styles
const open = async (id) => { await ev(`NEURON._labs.list.filter(function(l){return l.id==="eeg";})[0].open("${id}"); return 1;`); await until(`return !!document.querySelector("#smdNeuron #neTrace") && NEURON._st.view==="nec";`); await sleep(150); };
const ptr = (list) => ev(`var cv=document.getElementById("neTrace"), r=cv.getBoundingClientRect(), k=r.width/cv.clientWidth; ${JSON.stringify(list)}.forEach(function(p){ cv.dispatchEvent(new PointerEvent(p[0],{clientX:r.left+p[1]*k,clientY:r.top+p[2]*k,pointerId:1,bubbles:true})); }); return 1;`);
const mark = async (t, ch) => { await ev(`NEURON._eeg.at(${t - 2}); return 1;`); const [x, y] = await ev(`return [NEURON._eeg.x(${t}),NEURON._eeg.y("${ch}")];`); await ptr([["pointerdown", x, y], ["pointerup", x, y]]); };
const lang = async (hi) => { await ev(`NEURON.close(); var p=JSON.parse(localStorage.getItem("smd_neuron_prefs")||"{}"); p.lang=${hi ? '"hi"' : '"en"'}; localStorage.setItem("smd_neuron_prefs",JSON.stringify(p)); return 1;`); await h.labs(); };
const top = (sel) => ev(`var e=document.querySelector("#smdNeuron ${sel}"); if(e) e.scrollIntoView({block:"start"}); return 1;`);
await h.size(390, 844); await h.app("?neuron=1"); await h.theme(true); if (!ok(await h.labs(), "Labs tab")) await h.end(); await css(); await sleep(400);

await open("e-03"); const off = (l, t) => ev(`return NEURON._eeg.offset("${l}",${t});`), b = of("e-03").trace.events.find((e) => e.type === "blink").t;
ok(await off("Fp1-F7", b + 0.15) > 12, "a blink points down in Fp1-F7 (negative is up)");
await open("e-09"); const sp = of("e-09").trace.events.find((e) => e.type === "sharp").t + 0.1;
ok(await off("F7-T3", sp) > 12 && await off("T3-T5", sp) < -12, "the T3 spike points down in F7-T3 and up in T3-T5: they meet at T3"); await shot("e09-start");
ok(await ev(`return +document.getElementById("neOv").max===25;`) === true, "a phone shows 5 seconds");
await tap(`[data-act=neans][data-o=${right(of("e-09"))}]`); ok(/First mark the pattern/.test(await text()) && !/\nWhy\n/.test(await text()), "no answer before a mark");
await ptr([["pointerdown", 300, 200], ["pointermove", 200, 202], ["pointerup", 200, 202]]); ok(/^[12]/.test(await ev(`return document.getElementById("nePage").textContent;`)) && !/Marked at/.test(await text()), "a drag scrolls and does not mark");
await ev(`NEURON._internal.KEYS.nec({key:"ArrowRight",preventDefault:function(){}}); return 1;`);
await mark(sp, "F7-T3"); await tap("[data-act=neplace][data-v=T3]"); ok(/Marked at 8\.\d s, T3/.test(await text()), "a tap marks the time and the electrode"); await shot("e09-marked");
await tap(`[data-act=neans][data-o=${right(of("e-09"))}]`); let t = await text(); ok(/Time: right/.test(t) && /Place: right/.test(t) && /Why/.test(t) && /Do not mix it up/.test(t), "right time, right place, then the reason and the trap"); await shot("e09-answer"); await tap("[data-act=nesee]"); await sleep(500); await shot("e09-answer-trace");
ok(await ev(`return JSON.parse(JSON.stringify(NEURON._labs.prog("eeg")))["e-09"]===1;`) === true, "the case is kept as right");
await mark(2, "F3-C3"); ok(!/Marked at/.test(await text()), "a finished record takes no new mark");
await open("e-09"); await mark(25.5, "T3-T5"); await tap(`[data-act=neans][data-o=${right(of("e-09"))}]`); ok(/Time: right/.test(await text()), "a later spike of the same kind is also right");
await open("e-07"); await mark(13, "Fp1-F3"); await tap(`[data-act=neans][data-o=${wrong(of("e-07"))}]`); t = await text(); ok(/this pattern is everywhere/.test(t) && /Not right/.test(t), "a generalised pattern: any channel is the right place, the wrong name is still wrong"); await tap("[data-act=nesee]"); await sleep(500); await shot("e07-answer-trace");
await open("e-01"); await tap(`[data-act=neans][data-o=${right(of("e-01"))}]`); ok(!/Why/.test(await text()), "a normal record also asks for a mark or nothing abnormal"); await tap("[data-act=nenone]"); await tap(`[data-act=neans][data-o=${right(of("e-01"))}]`); ok(/Why/.test(await text()) && /You marked nothing abnormal: right/.test(await text()), "nothing abnormal is right on a normal record");
await open("e-01"); await mark(8, "T5-O1"); await tap(`[data-act=neans][data-o=${right(of("e-01"))}]`); ok(/There was nothing abnormal to mark here/.test(await text()), "a mark on a normal record is wrong");
await open("e-07"); await tap("[data-act=nenone]"); await tap(`[data-act=neans][data-o=${right(of("e-07"))}]`); ok(/There was a pattern to mark/.test(await text()), "nothing abnormal is wrong on an abnormal record");
await open("e-14"); await shot("e14"); await ev(`var x=document.querySelector("[data-ne=sens]"); x.value="30"; x.dispatchEvent(new Event("change",{bubbles:true})); return 1;`); await shot("e14-30uv");
await tap("[data-act=nemont][data-v=average]"); ok(await ev(`return NEURON._eeg.y("O2")>0 && document.querySelector("[data-act=nemont][data-v=average]").getAttribute("aria-pressed")==="true";`) === true, "average montage"); await top(".ne-nav"); await shot("settings");
await ev(`NEURON.back(); return 1;`); ok(await until(`return document.querySelectorAll("#smdNeuron .ol-case").length===24;`), "back to the 24 records"); await shot("list");
for (const [w, hh, dark, hi, n, id, ch] of [[320, 640, false, true, "320", "e-10", "F7-T3"], [390, 844, false, false, "light", "e-24", "Fp1-F3"], [844, 390, true, true, "land", "e-16", "Fz"], [1024, 1366, false, true, "ipad", "e-22", "Cz-C4"], [1024, 768, true, false, "ipadland", "e-05", "F4"]]) {
  await h.size(w, hh); await h.theme(dark); await lang(hi); const c = of(id), m = c.ask.mark; await open(id); let bad = await h.wide(); await shot("start-" + n);
  await mark(m.t0 + 0.4, ch); bad = bad || await h.wide(); await shot("marked-" + n); await tap(`[data-act=neans][data-o=${right(c)}]`); bad = bad || await h.wide(); await shot("answer-" + n); await tap("[data-act=nesee]"); await sleep(500); await shot("answer-trace-" + n);
  t = await text(); ok(!bad, `${w}x${hh}${hi ? " Hindi" : ""}: fits` + (bad ? " " + bad : "")); ok(!/[\u2013\u2014]|undefined|NaN|\{[a-z]\}/.test(t), "clean text at " + w); if (hi) ok(!/\b(awake|asleep|drowsy|sedated|Marked|Whole)\b/.test(t), "no English state or label left in Hindi");
  const small = await ev(`return [].filter.call(document.querySelectorAll("#smdNeuron .ol-wrap button, #smdNeuron .ol-wrap select, #smdNeuron .ol-wrap input"),function(e){return e.getBoundingClientRect().height<43.5;}).map(function(e){return e.className+" "+e.outerHTML.slice(0,90)+" "+e.getBoundingClientRect().height;}).join();`); ok(!small, "44 px targets at " + w + " " + small);
}
if (process.env.ALL) { await h.size(1024, 900, 1); await h.theme(false); await lang(false); for (const c of C) { await open(c.id); const m = c.ask.mark, e = c.trace.events.slice().sort((a, b) => b.dur - a.dur)[0]; await ev(`NEURON._eeg.at(${(m ? m.t0 : e.t) - 1.5}); document.getElementById("neTrace").scrollIntoView({block:"start"}); return 1;`); await shot("all-" + c.id); } }
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
