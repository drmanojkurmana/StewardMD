/* Neûron question bank and Bedside tab in the real app. The questions here are made up in the page: the real ones need a
   signed-in account. Files the loader does not name yet are added to its lists first.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-neuron-bank-bedside-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("neuron-bank", [8978, 9478], { id: "smdNeuron", G: "NEURON", key: "smd_neuron_prefs", files: /\/neuron|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
const tab = async (id, lang = "en", level = "mbbs") => { await ev(`NEURON.close(); localStorage.setItem("smd_neuron_prefs", JSON.stringify({v:1,lang:"${lang}",level:"${level}",tab:"${id}"})); return 1;`); await ev(`var st=NEURON._st; if(st){st.prefs.lang="${lang}";st.prefs.level="${level}";st.prefs.tab="${id}";} NEURON.open(); return 1;`); };
await h.size(390, 844); await h.app("?neuron=1&lazyboot=1"); await h.theme(true);
await ev(`var L=NEURON_LOADER; [["neuron-bank.js","neuron-labs.js"],["neuron-bedside.js",null]].forEach(function(x){ if(L.JS.indexOf(x[0])>=0) return; if(x[1]) L.JS.splice(L.JS.indexOf(x[1]),0,x[0]); else L.JS.push(x[0]); }); if(L.CSS.indexOf("neuron-bedside.css")<0) L.CSS.push("neuron-bedside.css");
  window.SMD_PREP_BANK_API="/nrn-made-up/"; var f=window.fetch; window.fetch=function(u){ u=String(u&&u.url||u); function r(o,s){return Promise.resolve(new Response(JSON.stringify(o),{status:s||200}));}
    if(u.indexOf("/api/prep/flag")>=0) return r({ids:["m-3"]}); if(u.indexOf("/api/prep/fix")>=0) return r({mods:{}});
    var m=/nrn-made-up\\/v5\\/ss-neurology\\/mcq\\/([a-z-]+)\\.json/.exec(u); if(m){ var a=[]; for(var i=0;i<12;i++) a.push({id:"m-"+i,q:"Made-up test question "+i+" for the screen?",o:["One","Two","Three","Four"],a:1,exp:"Made-up explanation.",t:m[1],d:1+i%3}); return r({topic:m[1],items:a}); }
    if(u.indexOf("nrn-made-up")>=0) return r({},404); return f.apply(window,arguments); }; return 1;`);
ok(await ev(`return !!MEDCALC.__lazyBoot && !!SMD_KBPROTO.__lazyBoot;`) === true, "calculators and protocols are not loaded yet, as on a phone");
await ev(`localStorage.removeItem("smd_neuron_prefs"); NEURON.open(); return 1;`); await until(`return !!document.querySelector("#smdNeuron [data-t=bedside]");`, 30000); await shot("first"); await tap("[data-t=bedside]"); ok(await until(`return document.querySelectorAll("#smdNeuron [data-act=nbopen]").length===20;`), "Bedside can be chosen on the first-run screen");
await tap("[data-act=tab][data-t=clinic]"); ok(await until(`return !!document.querySelector("#smdNeuron .ol-lab");`), "Labs tab"); await tap("[data-act=tab][data-t=bedside]"); ok(await until(`return document.querySelectorAll("#smdNeuron [data-act=nbopen]").length===20;`), "and the Bedside tab opens by a tap");
if (!ok(await until(`return document.querySelectorAll("#smdNeuron [data-act=nbopen]").length===20;`, 30000), "20 rows on the Bedside tab")) { console.log(await text()); await h.end(); }
await shot("bedside");
const top = () => ev(`return document.querySelector("#smdNeuron .sp-scroll").scrollTop;`), onTop = (sel) => ev(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2); return !!e && !!e.closest(${JSON.stringify(sel)});`), back = () => ev(`SMD_BACK_TEST=NEURON.back(); return 1;`);
await ev(`document.querySelector("#smdNeuron .sp-scroll").scrollTop=300; return 1;`); const t0 = await top();
for (const [id, sel, re] of [["calc-nihss", ".mc-overlay", /NIHSS/], ["calc-aspects", ".mc-overlay", /ASPECTS/], ["proto-stroke", "#sbrefOverlay", /thrombolysis/i], ["proto-sah", "#sbrefOverlay", /subarachnoid/i]]) {
  await tap(`[data-act=nbopen][data-t=${id}]`); ok(await until(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2), o=document.querySelector("${sel}"); return !!e && !!e.closest("${sel}") && ${re}.test(o.innerText);`), id + " opens on top"); await sleep(400); await shot(id);
  await back(); await sleep(350); ok(await onTop("#smdNeuron") === true && await top() === t0, id + ": back shows the same place");
}
await tap("[data-act=nbopen][data-t=calc-gcs]"); await until(`return !!document.querySelector("#mcCvBack");`); await ev(`document.getElementById("mcCvBack").click(); document.getElementById("mcClose").click(); return 1;`); await sleep(400); ok(await onTop("#smdNeuron") === true && await top() === t0, "the calculator's own buttons also end in Neûron");
await ev(`document.querySelector("#smdNeuron .sp-scroll").scrollTop=900; return 1;`); const t1 = await top();
await tap("[data-act=nbopen][data-t=check-gbs-breathing]"); ok(/20\/30\/40/.test(await text()), "a check shows its steps"); await shot("check"); await back(); ok(await top() === t1, "back to the same scroll place " + t1);

await tab("test"); await until(`return !!document.querySelector("#smdNeuron [data-act=bank]");`); await shot("test"); await tap("[data-act=bank]"); ok(await until(`return document.querySelectorAll("#smdNeuron .mcq-topic").length===85;`), "85 topics"); let t = await text();
ok(/2,269 questions/.test(t), "MBBS counts easy and medium"); ok(!/Search/.test(t) && !/crowd/i.test(t), "no search box, honest source line"); await shot("bank");
await tap("[data-act=mcqtopic][data-t=sne-eeg]"); ok(await until(`return /Made-up test question/.test(document.getElementById("smdNeuron").innerText);`, 40000), "a topic starts"); await shot("question");
ok(await ev(`return NEURON._mcq.items["sne-eeg"].map(function(x){return x.id;}).join();`) === "m-0,m-1,m-2,m-4,m-5,m-6,m-7,m-8,m-9,m-10,m-11", "the withdrawn question is out"); ok(await ev(`return NEURON._mcq.run.items.every(function(x){return x.d<3;});`) === true, "MBBS: no hard question");
await tap(".sp-ans"); await sleep(200); ok(await ev(`return JSON.parse(localStorage.getItem("smd_prep_pro_day")).questions;`) === 1, "the answer counts towards the PrepNucleus free limit"); await shot("answer");
await ev(`var c=JSON.parse(localStorage.getItem("smd_prep_pro_day")); c.questions=50; localStorage.setItem("smd_prep_pro_day",JSON.stringify(c)); return 1;`); await back(); await tap("[data-act=mcqtopic][data-t=sne-eeg]"); await sleep(400); t = await text(); ok(/used today's free questions/.test(t) && !/Made-up/.test(t), "at the limit no question shows, and it says why"); await shot("limit");
await tap("[data-act=mcqtopic][data-t=sne-localisation-principles]"); ok(await until(`return /Made-up test question/.test(document.getElementById("smdNeuron").innerText);`), "the first topics stay open");

await ev(`localStorage.removeItem("smd_prep_pro_day"); return 1;`); await back(); await tap("[data-act=mcqmode][data-m=exam]"); await tap("[data-act=mcqstart]"); ok(await until(`return !!document.getElementById("mcqClock");`, 30000), "the timed exam starts");
ok(await ev(`var r=NEURON._mcq.run; return r.exam && r.items.length===30 && r.items.every(function(x){return x.d<3;});`) === true, "MBBS exam: 30 questions, none hard"); await back(); await tap("[data-act=mcqmode][data-m=study]");
for (const [w, hh, dark, hi, n] of [[320, 640, false, "hi", "320hi"], [320, 640, true, "en", "320"], [390, 844, false, "en", "light"], [1024, 1366, true, "hi", "ipad"]]) {
  await h.size(w, hh); await h.theme(dark); await tab("bedside", hi); await until(`return document.querySelectorAll("#smdNeuron [data-act=nbopen]").length===20;`); let bad = await h.wide();
  ok(await ev(`return [].every.call(document.querySelectorAll("#smdNeuron .ln-tabs button"),function(b){return b.scrollWidth<=b.clientWidth+1&&b.offsetHeight>=44;});`) === true, "tabs fit at " + n); await shot("bedside-" + n);
  await tap("[data-act=nbopen][data-t=check-coma]"); bad = bad || await h.wide(); await shot("check-" + n); await back(); await tab("test", hi, "resident"); await tap("[data-act=bank]"); await sleep(300); bad = bad || await h.wide(); await shot("bank-" + n);
  ok(/2,719/.test(await text()), "Resident counts all"); ok(!bad, n + " fits " + (bad || "")); ok(!/[\u2013\u2014]|undefined|NaN/.test(await text()), "clean text " + n);
}
await ev(`NEURON.close(); return 1;`); await sleep(1300); ok(await ev(`return !document.documentElement.classList.contains("nrn-lift");`) === true, "closing Neûron puts the other pages back in their place");
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
