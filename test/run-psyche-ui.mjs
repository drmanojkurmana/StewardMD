/* Psychē in the real app: Home tile, the five tabs, the main flows, small and large screens, light and dark, English and Hindi.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-psyche-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("psyche", [8979, 9479], { id: "smdPsyche", G: "PSYCHE", key: "smd_psyche_prefs", files: /\/psyche|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
const R = "#smdPsyche", has = (sel, ms) => until(`return !!document.querySelector(${JSON.stringify(R + " " + sel)});`, ms || 15000);
const hub = async (tab, lang = "en") => { await ev(`PSYCHE._internal.setPref("lang","${lang}"); PSYCHE._p.toHub("${tab}"); return 1;`); await has(`.ln-tabs5 [aria-pressed=true][data-t=${tab}]`); await sleep(150); };
const set = (id, v) => ev(`var e=document.getElementById("${id}"); if(!e) return "none"; e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return true;`);
const back = async () => { await ev(`PSYCHE.back(); return 1;`); await sleep(150); };
// Text must reach 4.5 to 1 (3 to 1 from 24px, or 18.7px bold). Reads each text's own colour against the first solid colour behind it.
const contrast = () => ev(`function rgb(s){var m=/rgba?\\(([\\d.]+), ([\\d.]+), ([\\d.]+)(?:, ([\\d.]+))?/.exec(s);return m?[+m[1],+m[2],+m[3],m[4]==null?1:+m[4]]:[0,0,0,0]} function lum(c){return [.2126,.7152,.0722].reduce(function(a,k,i){var v=c[i]/255;return a+k*(v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4))},0)}
  var bad=[]; document.querySelectorAll("${R} .sp-scroll *").forEach(function(e){ if(!e.offsetParent||e.closest("svg")||e.disabled) return; var own=[].some.call(e.childNodes,function(n){return n.nodeType===3&&n.textContent.trim()}); if(!own) return; var st=[],p=e; while(p){var b=rgb(getComputedStyle(p).backgroundColor); if(b[3]>0){st.push(b); if(b[3]===1) break;} p=p.parentElement;} var bg=[0,0,0]; st.reverse().forEach(function(c){bg=[0,1,2].map(function(i){return c[i]*c[3]+bg[i]*(1-c[3])})}); var cs=getComputedStyle(e),f=rgb(cs.color),a=lum(f),b2=lum(bg),r=(Math.max(a,b2)+.05)/(Math.min(a,b2)+.05),px=parseFloat(cs.fontSize),big=px>=24||(px>=18.6&&+cs.fontWeight>=700); if(r<(big?3:4.5)) bad.push(e.className+" "+e.textContent.trim().slice(0,30)+" "+r.toFixed(2)); }); return bad.slice(0,6).join(" | ");`);
const small = () => ev(`return [].filter.call(document.querySelectorAll("${R} .sp-scroll button"),function(b){var r=b.getBoundingClientRect(); return r.width&&(r.height<43.5||r.width<34)&&!b.closest("svg")&&!b.classList.contains("smd-search-clear")}).map(function(b){return b.className+":"+b.textContent.slice(0,20)+" "+Math.round(b.getBoundingClientRect().height)}).slice(0,14).join(" | ");`);

await h.size(390, 844); await h.app("?lazyboot=1"); await h.theme(true); await shot("00-home");
ok(await ev(`return !!document.querySelector('[data-act="psyche"], [data-h-act="psyche"], [data-action="psyche"]') || /Psychē/.test(document.body.innerHTML);`) === true, "Home knows Psychē");
await ev(`localStorage.removeItem("smd_psyche_prefs"); PSYCHE.open(); return 1;`);
if (!ok(await has("[data-act=pagit]", 40000), "the first open lands on Duty")) { console.log(String(await text()).slice(0, 600)); await h.end(); }
ok(/own unit/.test(await text()) && !/draft/i.test(await text()), "no draft label; the unit's own protocol comes first"); await shot("01-duty");

// agitated patient, then a clock
await tap("[data-act=pagit]"); await has(".psy-inj"); ok(/mg/.test(await text()), "choices with doses"); await shot("02-agitated");
await ev(`document.querySelector("${R} .psy-inj").scrollIntoView(); return 1;`); await shot("03-injections"); await back();
await tap("[data-act=pact]"); await sleep(250); await shot("04-act"); await back();
await hub("bedside"); await tap("[data-act=pcall][data-t=nms]"); await sleep(250); ok(/creatine|CK/i.test(await text()), "a ward call opens"); await shot("05-call-nms"); await back();
await tap("[data-act=psafe]"); await sleep(250); await shot("06-safety-plan"); await back();

// clinic: add a made-up patient, a medicine, then keep a test with them
await hub("clinic"); await shot("07-clinic"); await tap("[data-act=cadd]"); await sleep(200); await shot("08-clinic-add");

await hub("tests"); await shot("09-tests");
await tap("[data-act=tpers][data-t=big5]"); await sleep(200); await tap("[data-act=tgo]"); await sleep(200); await shot("10-big5-question");
await ev(`var B=0; for(var i=0;i<50;i++){ document.querySelector('${R} [data-act=tans][data-v="'+(1+(i*7)%5)+'"]').click(); } return 1;`); await sleep(200); ok(/of 50|Extraversion/.test(await text()), "Big Five result"); await shot("11-big5-result");
await hub("tests"); await tap("[data-act=tpers][data-t=ink]"); await sleep(300); await shot("12-inkblot"); await hub("tests"); await tap("[data-act=tpers][data-t=guide]"); await sleep(200); await shot("13-licence-guide");
for (const t of ["trail", "colours", "blocks", "back", "code", "rules", "patterns", "tower", "clock", "gostop", "digits", "words", "tapping"]) {
  await hub("tests"); await tap(`[data-act=ttask][data-t=${t}]`); await sleep(120); if (t === "trail") { await shot("14-task-intro"); await tap("[data-act=kpick][data-v=b]"); }
  await tap("[data-act=kgo]"); await sleep(t === "gostop" ? 1500 : 1000); await shot("15-" + t);
  const w = await h.wide(); ok(!w, t + " fits " + (w || "")); await back();
}
// a whole trail by touch, to its result
await hub("tests"); await tap("[data-act=ttask][data-t=trail]"); await tap("[data-act=kpick][data-v=a]"); await tap("[data-act=kgo]"); await sleep(200);
await ev(`for(var i=0;i<25;i++) document.querySelector('${R} .dot[data-i="'+i+'"]').dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true})); return 1;`); ok(await has(".psy-main"), "a task ends on its result"); await shot("16-result");

await hub("learn"); await shot("17-learn"); await ev(`PSYCHE._internal.ACTIONS.lesson({getAttribute:function(){return "ps1-alcohol"}}); return 1;`); await sleep(700); await shot("18-lesson");
await hub("test"); await shot("19-quiz"); await tap("[data-act=clinic][data-t=mse]"); ok(await has(".psy-quote"), "a mental state case"); await shot("20-mse"); await tap(".psy-opt"); await sleep(200); await shot("21-mse-answer");

// calculators open above Psychē and back returns
await hub("tests"); await tap("[data-act=psygo][data-k=calc]"); ok(await until(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2); return !!e&&!!e.closest(".mc-overlay");`, 20000), "a scale opens on top"); await shot("22-scale"); await back(); await sleep(300); ok(await ev(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2); return !!e&&!!e.closest("${R}");`) === true, "back returns to Psychē");

for (const [w, hh, dark, lang, n] of [[320, 640, false, "hi", "320-light-hi"], [390, 844, false, "en", "390-light"], [390, 844, true, "hi", "390-dark-hi"], [820, 1180, false, "en", "tablet"]]) {
  await h.size(w, hh); await h.theme(dark);
  for (const t of ["bedside", "clinic", "tests", "learn", "test"]) {
    await hub(t, lang); const b = await h.wide(), c = await contrast(), s = await small(); ok(!b, `${n} ${t} fits ${b || ""}`); ok(!c, `${n} ${t} contrast ${c || ""}`); ok(!s, `${n} ${t} targets ${s || ""}`); await shot(`${n}-${t}`);
  }
  await hub("bedside", lang); await tap("[data-act=pagit]"); await sleep(200); const b = await h.wide(), c = await contrast(); ok(!b && !c, `${n} agitated ${b || ""} ${c || ""}`); await shot(`${n}-agitated`);
  ok(await ev(`return [].every.call(document.querySelectorAll("${R} .ln-tabs button"),function(b){return b.scrollWidth<=b.clientWidth+1});`) === true, n + " tab words are not cut");
}
await ev(`PSYCHE.close(); return 1;`); await sleep(300); ok(await ev(`return !PSYCHE.isOpen();`) === true, "closes");
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
