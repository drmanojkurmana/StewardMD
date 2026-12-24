/* Neûron Nerve Lab in the real app: shocks, calipers, the speed sum, repeated shocks, results, answer; fits every screen.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-neuron-nerve-ui.mjs */
import { readFileSync } from "node:fs";
import { start } from "./otos-harness.mjs";
const h = await start("neuron-nerve", [8993, 9493], { id: "smdNeuron", G: "NEURON", key: "smd_neuron_prefs", files: /\/neuron|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
const C = JSON.parse(readFileSync(new URL("../neuron/nerve/cases.json", import.meta.url), "utf8")).cases, of = (id) => C.find((c) => c.id === id), right = (c) => c.ask.options.find((o) => o.correct).id;
const css = () => ev(`["neuron-eeg.css","neuron-nerve.css"].forEach(function(f){ if(document.querySelector('link[href*="'+f+'"]')) return; var l=document.createElement("link"); l.rel="stylesheet"; l.href=f; document.head.appendChild(l); }); return 1;`); // the loader line is the lead's; until then the test brings the styles
const open = async (id) => { await ev(`NEURON._labs.list.filter(function(l){return l.id==="nerve";})[0].open("${id}"); return 1;`); await until(`return !!document.querySelector("#smdNeuron #nnWave") && NEURON._st.view==="nnc";`); await sleep(150); };
const shock = async (site) => { await tap(`.nn-shock[data-site=${site}]`); await sleep(750); };
const cal = (k, v) => ev(`var i=document.querySelector("#smdNeuron [data-cal=${k}]"); i.value="${v}"; i.dispatchEvent(new Event("input",{bubbles:true})); return i.hidden;`);
const lang = async (hi) => { await ev(`NEURON.close(); var p=JSON.parse(localStorage.getItem("smd_neuron_prefs")||"{}"); p.lang=${hi ? '"hi"' : '"en"'}; localStorage.setItem("smd_neuron_prefs",JSON.stringify(p)); return 1;`); await h.labs(); };
const top = (sel) => ev(`document.querySelector("#smdNeuron ${sel}").scrollIntoView({block:"start"}); return 1;`);
await h.size(390, 844); await h.app("?neuron=1"); await h.theme(true); if (!ok(await h.labs(), "Labs tab")) await h.end(); await css(); await sleep(400);

await open("n-01"); const a = of("n-01").studies[0]; let t = await text(); ok(/Right median, motor/.test(t) && /Shock 1: Wrist/.test(t) && /Shock 2: Elbow/.test(t) && /Right arm, palm side/.test(t), "the study, both points and the side have proper names"); await shot("n01-start");
ok(await ev(`return document.querySelector("[data-cal=a]").hidden;`) === true, "no caliper before the shock"); await shock("dist"); await shock("prox");
await cal("a", a.dml); await cal("b", a.proxLat); t = await text(); const v = Math.round(a.distMm / (Math.round((a.proxLat - a.dml) * 10) / 10) * 10) / 10;
ok(t.includes(`${a.distMm} mm ÷`) && t.includes(`= ${v.toFixed(1)} m/s`), "the app shows the subtraction and the speed " + v); await top(".nn-panel"); await shot("n01-measured");
const gap = await ev(`var i=document.querySelector("[data-cal=a]"), r=i.getBoundingClientRect(), v=document.getElementById("nnWave"), c=v.getBoundingClientRect(), k=v.clientWidth/c.width; return [r.height, Math.round((r.left-c.left)*k+25), Math.round((c.right-r.right)*k+25)];`); ok(gap[0] >= 44 && Math.abs(gap[1] - 46) < 1 && Math.abs(gap[2] - 24) < 1, "the 44 px handle runs on the time axis " + gap);
await cal("b", 1); ok(/should start later/.test(await text()), "a caliper in the wrong order says so");
await tap("[data-act=nnstudy][data-v='2']"); ok(await ev(`return document.querySelectorAll("[data-cal]").length===1 && document.querySelectorAll(".nn-shock").length===1;`) === true, "a sensory study has one site");
await top(".nn-table"); await shot("n01-table"); await tap(`[data-act=nnans][data-o=${right(of("n-01"))}]`); t = await text(); ok(/Why/.test(t) && /Do not mix it up/.test(t) && /no limit given/.test(t), "answer, reason, trap; a missing limit is named"); await shot("n01-answer");
ok(await ev(`return NEURON._labs.prog("nerve")["n-01"]===1;`) === true, "the case is kept as right");
await open("n-14"); const ri = of("n-14").studies.findIndex((x) => x.kind === "rns"); await tap(`[data-act=nnstudy][data-v='${ri}']`); await shock("dist"); ok(/% bigger/.test(await text()) && /% smaller/.test(await text()), "repeated shocks: the fall and the growth in percent"); await top(".nn-panel"); await shot("n14-rns");
await open("n-03"); const si = of("n-03").studies.findIndex((x) => x.kind === "sensory" && !x.uv); await tap(`[data-act=nnstudy][data-v='${si}']`); await shock("dist"); ok(/a response is missing/.test(await text()) && await ev(`return document.querySelector("[data-cal=a]").hidden;`) === true, "no response: no caliper and no speed"); ok(/Left arm/.test(await text()), "a left study is on the left arm"); await top(".nn-panel"); await shot("n03-none");
for (const [id, k] of [["n-06", 0], ["n-06", 1], ["n-08", 0], ["n-08", 2], ["n-09", 0], ["n-09", 1], ["n-09", 2], ["n-04", 1], ["n-11", 2], ["n-06", 0]]) { await open(id); await tap(`[data-act=nnstudy][data-v='${k}']`); for (const x of ["dist", "prox"]) if (await ev(`return !!document.querySelector(".nn-shock[data-site=${x}]");`) === true) await shock(x); await top(".nn-panel"); await shot(`limb-${id}-${k}`); }
await ev(`NEURON.back(); return 1;`); ok(await until(`return document.querySelectorAll("#smdNeuron .ol-case").length===16;`), "back to the 16 patients");
for (const [w, hh, dark, hi, n, id] of [[320, 640, false, true, "320", "n-05"], [390, 844, false, false, "light", "n-02"], [844, 390, true, true, "land", "n-09"], [1024, 1366, false, true, "ipad", "n-08"], [1024, 768, true, false, "ipadland", "n-12"]]) {
  await h.size(w, hh); await h.theme(dark); await lang(hi); const c = of(id), x = c.studies[0]; await open(id); let bad = await h.wide(); await shot("start-" + n); await shock("dist"); await shock("prox"); await cal("a", x.dml); await cal("b", x.proxLat); bad = bad || await h.wide(); await top(".nn-panel"); await shot("panel-" + n);
  const small = await ev(`return [].filter.call(document.querySelectorAll("#smdNeuron .ol-wrap button, #smdNeuron .ol-wrap input:not([hidden])"),function(e){return e.getBoundingClientRect().height<43.5;}).map(function(e){return e.className||e.outerHTML.slice(0,60);}).join();`);
  await top(".nn-tables"); await shot("table-" + n); await tap(`[data-act=nnans][data-o=${right(c)}]`); bad = bad || await h.wide(); await shot("answer-" + n);
  t = await text(); ok(!bad, `${w}x${hh}${hi ? " Hindi" : ""}: fits` + (bad ? " " + bad : "")); ok(!/[\u2013\u2014]|undefined|NaN|\{[a-z]\}/.test(t), "clean text at " + w); ok(!small, "44 px targets at " + w + " " + small); if (hi) ok(!/\b(Right|Left|Wrist|Elbow|Speed from)\b/.test(t), "no English names left in Hindi");
}
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
