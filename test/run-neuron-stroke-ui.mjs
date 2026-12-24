/* Neûron Stroke Lab in the real app. The lab is locked, so the test opens it by its own open(). It plays a left clot with a dose, a bleed, the
   coma and the amputee case to the end, in English and Hindi, light and dark, at 320, 390 and 1024, and checks that nothing gives the answer away.
   USAGE: PORT=8991 CHROME_PORT=9491 [SHOTS=dir] node test/run-neuron-stroke-ui.mjs */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { start } from "./otos-harness.mjs";
const C = JSON.parse(readFileSync(new URL("../neuron/stroke/cases.json", import.meta.url), "utf8")).cases, M = createRequire(import.meta.url)("../neuron-models/stroke.js");
const src = readFileSync(new URL("../neuron-stroke.js", import.meta.url), "utf8");
const h = await start("neuron-stroke", [8991, 9491], { id: "smdNeuron", G: "NEURON", key: "smd_neuron_prefs", files: /\/neuron|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
ok(!/[\u2013\u2014]/.test(src), "no en or em dash in the code"); ok(!/=>|`|\b(let|const) [a-z]/i.test(src.replace(/"(\\.|[^"\\])*"/g, '""').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "")), "ES5 only");
await h.size(390, 844); await h.app("?neuron=1"); await h.theme(true); if (!ok(await h.labs(), "Labs tab")) await h.end();
await ev(`if(!document.querySelector('link[href*="neuron-stroke.css"]')){var l=document.createElement("link"); l.rel="stylesheet"; l.href="/neuron-stroke.css"; document.head.appendChild(l);} return 1;`);
ok(/Opens after the stroke and bleed protocols are approved/.test(await text()), "the entry is locked, with its text"); await tap("[data-act=lab][data-t=stroke]"); ok(await ev(`return !!document.querySelector("#smdNeuron .ol-labs");`) === true, "tapping it does not open it");
const bank = new Set(), lang = (hi) => ev(`NEURON.close(); var p=JSON.parse(localStorage.getItem("smd_neuron_prefs")||"{}"); p.lang="${hi ? "hi" : "en"}"; localStorage.setItem("smd_neuron_prefs",JSON.stringify(p)); return 1;`);
const openLab = async () => { await h.labs(); await ev(`NEURON._labs.list.filter(function(l){return l.id==="stroke";})[0].open(); return 1;`); return until(`return document.querySelectorAll("#smdNeuron .ol-case").length===20;`); };
const markup = () => ev(`return document.getElementById("smdNeuron").innerHTML;`), small = () => ev(`return [].filter.call(document.querySelectorAll("#smdNeuron .sp-scroll button"),function(b){var r=b.getBoundingClientRect(); return r.height<44||r.width<44;}).map(function(b){return b.className+" "+b.getBoundingClientRect().height;}).join();`);
async function play(id, o) { // o: {n: shot name, items: shot these, wrong: items to get wrong, hi}
  const c = C.find((x) => x.id === id), l = o.hi ? "hi" : "en", say = (m) => ok(!m.length, `${id} ${o.n}: ${m.length ? m.join(" | ").slice(0, 400) : "clean, fits, nothing given away"}`), bad = [], place = c.place[l];
  const look = async (where, early) => { const w = await h.wide(), t = await text(), m = await markup(); if (w) bad.push(where + " wide " + w); if (/[\u2013\u2014]|undefined|NaN|\{\w+\}/.test(t)) bad.push(where + " text " + /.{0,20}([\u2013\u2014]|undefined|NaN|\{\w+\}).{0,20}/.exec(t)[0]); if (/undefined|NaN/.test(m)) bad.push(where + " markup"); if (early && m.includes(place)) bad.push(where + " gives the place away"); const s = await small(); if (s) bad.push(where + " small target " + s); return t; };
  await tap(`[data-act=nscase][data-t="${id}"]`); let t = await look("story", true); if (c.type === "bleed" && /tell a bleed|bleed और clot/.test(t)) bad.push("story gives the bleed away"); await shot(o.n + "-story"); await tap("[data-act=nsgo]");
  for (const it of M.ITEMS) {
    t = await look(it.id, true); if (!/\S/.test(await ev(`return (document.querySelector("#smdNeuron .ns-see")||{}).innerText||"";`) || "")) bad.push(it.id + " shows nothing");
    const seen = await ev(`return document.querySelector("#smdNeuron .ns-see").innerText;`); if (it.lv.some((v) => seen.includes(v[l]))) bad.push(it.id + " repeats an answer choice");
    if (o.items === "all" || (o.items || []).includes(it.id)) { if (/arm|leg/.test(it.id)) await sleep(o.slow ? 4200 : 900); await shot(`${o.n}-${it.id}`); if (o.scroll) { await ev(`document.querySelector("#smdNeuron .sp-scroll").scrollTop=9999; return 1;`); await shot(`${o.n}-${it.id}-b`); } }
    await tap(`[data-act=nspick][data-v="${(o.wrong || []).includes(it.id) ? (c.nihss[it.id] ? 0 : 1) : c.nihss[it.id]}"]`);
  }
  t = await look("result", true); await shot(o.n + "-result"); const nums = await ev(`return [].map.call(document.querySelectorAll("#smdNeuron .ns-tot dd"),function(d){return +d.textContent;});`); if (nums[1] !== c.nihss.total) bad.push("truth total " + nums); if ((await ev(`return document.querySelectorAll("#smdNeuron .ns-rows tbody tr:not(.grp)").length;`)) !== 15) bad.push("rows");
  if (o.wrong && (await ev(`return document.querySelectorAll("#smdNeuron .ns-rows tbody.no tr:not(.grp)").length;`)) !== o.wrong.length) bad.push("wrong rows");
  await tap("[data-act=nsgo]"); await look("ct"); if (c.type === "bleed" && /tell a bleed|bleed और clot/.test(await text())) bad.push("ct gives the bleed away"); await tap(`[data-act=nsct][data-o="${c.ct.options.find((x) => x.correct).id}"]`); t = await look("ct done"); if (c.type === "bleed" && !/tell a bleed|bleed और clot/.test(t)) bad.push("no reports line"); await shot(o.n + "-ct"); await tap("[data-act=nsgo]");
  for (const st of c.steps) { await look("step"); await tap(`[data-act=nsstep][data-o="${st.options.find((x) => !!x.correct !== !!(o.wrong && st === c.steps[0])).id}"]`); await look("step done"); await shot(o.n + "-" + st.id); await tap("[data-act=nsnextstep]"); }
  if (c.dose) { await look("dose"); await ev(`[].forEach.call(document.querySelectorAll("#smdNeuron [data-act=nsdose]"),function(b){ if(b.textContent.trim()==="${c.dose.mg} mg") b.click(); }); return 1;`); t = await look("dose done"); if (!t.includes("mg/kg")) bad.push("no working"); await shot(o.n + "-dose"); await tap("[data-act=nsgo]"); }
  t = await look("answer"); for (const k of [place, c.why[l], c.trap[l]]) if (!t.includes(k)) bad.push("answer lacks " + k.slice(0, 30)); if (!(await ev(`return !!document.querySelector("#smdNeuron .ol-src");`))) bad.push("no sources"); if (c.dose && !t.includes(c.dose.mg + " mg")) bad.push("no dose");
  await shot(o.n + "-answer"); const rec = await ev(`return NEURON._st.store.neuron.stroke["${id}"];`); if (rec == null) bad.push("not recorded"); say(bad); return rec;
}
const only = process.env.ONLY;
if (!only || only === "main") {
  ok(await openLab(), "20 patients"); await shot("list"); ok(!/M1|M2|\bpons\b|ganglia|cerebell|PICA|basilar|thalam/i.test(await text()), "the list gives no place away");
  ok(await play("s-01", { n: "clot", items: "all", slow: true }) === 1, "all right is recorded, on a case with a dose"); await tap("[data-act=ollesson]"); ok(await until(`return !document.querySelector("#smdNeuron .nl-res");`), "the lesson opens"); await openLab();
  ok(await play("s-03", { n: "bleed", items: ["vis", "sens", "larm"], wrong: ["face", "gaze", "sens", "lang"] }) === 0, "a wrong run is recorded as wrong"); await openLab();
  await play("s-16", { n: "coma", items: "all" }); await openLab(); await play("s-11", { n: "amp", items: ["loc", "lleg", "rleg", "ataxia"] });
}
if (!only || only === "sizes") for (const [w, hh, dark, hi, id, items] of [[320, 640, false, true, "s-02", ["gaze", "face", "sens", "ext", "larm"]], [390, 844, false, true, "s-20", ["ataxia", "sens", "lang"]], [1024, 1366, false, false, "s-01", ["face", "rarm", "vis", "ataxia"]], [1024, 768, true, true, "s-15", ["rleg", "gaze", "locq"]], [320, 640, true, false, "s-12", ["vis", "larm"]]]) {
  await h.size(w, hh); await h.theme(dark); await lang(hi); await openLab(); await play(id, { n: `${w}${dark ? "d" : "l"}${hi ? "hi" : "en"}`, items, hi, scroll: w === 320 });
}
if (!only || only === "all20") { await h.size(390, 844); await h.media(true); for (const hi of [false, true]) { await lang(hi); for (const c of C) { await openLab(); await play(c.id, { n: "all-" + (hi ? "hi" : "en"), hi }); } } await openLab(); await tap('[data-act=nscase][data-t="s-01"]'); await tap("[data-act=nsgo]"); for (const it of M.ITEMS.slice(0, 7)) await tap("[data-act=nspick]"); ok(await ev(`return !document.querySelector("[data-act=nsreplay]") && /10/.test(document.getElementById("nsSec").textContent);`) === true, "reduced motion shows the end position"); }
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
