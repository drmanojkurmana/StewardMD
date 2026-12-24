/* Otós patient hearing test and the guided audiogram in the real app. A simulated listener sits on the audio output: it
   sees the real tone, ear and gain, and taps the pad only when the tone is above that person's threshold.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-otos-hearcheck-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("otos-hearcheck", [8975, 9475]); const { ok, ev, until, tap, text, shot } = h;
await h.size(390, 844); await h.app(); await h.theme(true);
await ev(`localStorage.removeItem("smd_otos_phones"); window.SMD_OTOS_FAST=25;
  window.EAR={R:{},L:{},log:[],on:false};
  window.AudioContext=window.webkitAudioContext=function(){ window.CTX=this; this.state="suspended"; this.currentTime=0; this.destination={}; this.resume=function(){ var c=this; if(!EAR.broken) setTimeout(function(){ c.state="running"; }, 30); }; this.close=function(){this.state="closed";};
    var self=this; this.createGain=function(){ var g={peak:0,to:null,ch:0,gain:{setValueAtTime:function(v){g.peak=Math.max(g.peak,v);},linearRampToValueAtTime:function(v){g.peak=Math.max(g.peak,v);}},connect:function(m,o,i){g.ch=i;}}; self.g=g; return g; };
    this.createChannelMerger=function(){ return {connect:function(){}}; };
    this.createStereoPanner=function(){ return {pan:{},connect:function(){}}; };
    this.createOscillator=function(){ var o={frequency:{},connect:function(){},stop:function(){},start:function(){ var g=self.g, e=g.ch===1?"R":"L", db=20*Math.log10(g.peak||1e-9); EAR.log.push({f:o.frequency.value,e:e,db:db});
      if(EAR.on && db>=EAR[e][o.frequency.value]) setTimeout(function(){ var b=document.querySelector("#smdOtos .oc-pad"); if(b) b.click(); }, 15); }}; return o; }; };
  return 1;`);
const listener = (base, R, L) => ev(`var z={250:-52,500:-61,1000:-66,2000:-63,4000:-65,8000:-55}, R=${JSON.stringify(R)}, L=${JSON.stringify(L)}; Object.keys(z).forEach(function(f){ EAR.R[f]=z[f]+${base}+(R[f]||0); EAR.L[f]=z[f]+${base}+(L[f]||0); }); EAR.on=true; EAR.log=[]; return 1;`);
if (!ok(await h.labs(), "Otós opens on the Labs tab")) await h.end();
ok(await ev(`return document.querySelector("#smdOtos .ol-lab").getAttribute("data-t")==="check";`), "testing a patient is the first row in Labs"); await shot("c-hub");
await tap("[data-act=olcheck]"); ok(/within 24 hours/.test(await text()) && /screening test/.test(await text()), "warnings and limits are on the first screen"); await shot("c-home");
await tap("[data-act=ocnew]"); await shot("c-kind"); await tap("[data-act=ockind][data-v=p1]"); ok(/press volume up 8 times/.test(await text()), "the volume is set by counting"); await shot("c-ready");
await tap("[data-act=ocside]"); await h.sleep(400); ok(await ev(`return EAR.log[0].e==="R" && EAR.log[0].f===1000;`), "the first check tone is in the right ear"); await shot("c-side");
await tap("[data-act=ocwhere][data-v=both]"); ok(/Mono Audio/.test(await text()), "hearing it in both ears names Mono Audio"); await tap("[data-act=ocwhere][data-v=L]"); ok(/Swap the earbuds/.test(await text()), "swapped sides are caught");
await tap("[data-act=ocwhere][data-v=R]"); await h.sleep(700); ok(await ev(`return EAR.log[EAR.log.length-1].e==="L";`), "then the left ear"); await tap("[data-act=ocwhere][data-v=L]"); await shot("c-give");
// volume too high: the softest tone is still heard
await listener(-40, {}, {}); await tap("[data-act=ocbegin]"); await shot("c-pad"); ok(await until(`return OTOS._st.view==="occd";`, 60000) && /press volume up 5 times, use that count/.test(await text()), "a volume that is too high is refused, with a new count");
// a normal-hearing listener sets zero
await tap("[data-act=ocredo]"); ok(/press volume up 5 times/.test(await text()), "the new count is used"); await tap("[data-act=ocside]"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]");
await listener(0, {}, {}); await tap("[data-act=ocbegin]"); ok(await until(`return OTOS._st.view==="occd";`, 60000) && /Zero is set/.test(await text()), "a normal-hearing listener sets zero"); await shot("c-zero");
// a patient: high-tone loss on the right, normal left
const loss = { 250: 10, 500: 10, 1000: 15, 2000: 30, 4000: 45, 8000: 45 };
await tap("[data-act=octest]"); await tap("[data-act=ocside]"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await shot("c-better"); await tap("[data-act=ocbetter][data-v=L]");
await listener(0, loss, {}); await tap("[data-act=ocbegin]"); await h.sleep(300);
await tap("[data-act=ocpause]"); ok(/Paused/.test(await text()), "the test can be paused"); const n0 = await ev(`return EAR.log.length;`); await h.sleep(300); ok(await ev(`return EAR.log.length;`) === n0, "no tone plays while paused"); await shot("c-paused"); await tap("[data-act=ocresume]");
await h.sleep(200); const before = await ev(`var r=OTOS._check.job().run; EAR.broken=true; CTX.state="interrupted"; if(CTX.onstatechange) CTX.onstatechange(); return JSON.stringify([r.i,r.cur.n,r.points]);`); await h.sleep(700);
ok(/The sound stopped/.test(await text()) && before === await ev(`var r=OTOS._check.job().run; return JSON.stringify([r.i,r.cur.n,r.points]);`), "a call or alarm pauses the test and nothing is recorded as not heard");
await tap("[data-act=ocresume]"); await h.sleep(300); ok(/The sound stopped/.test(await text()) && before === await ev(`var r=OTOS._check.job().run; return JSON.stringify([r.i,r.cur.n,r.points]);`), "continuing without sound pauses again");
await ev(`EAR.broken=false; return 1;`); await tap("[data-act=ocresume]");
ok(await until(`return OTOS._st.view==="oco";`, 90000), "the patient test ends by itself");
const pts = await ev(`return JSON.stringify(OTOS._check.job().pts);`).then(JSON.parse);
ok(Object.keys(loss).every((f) => Math.abs(pts["R:" + f] - loss[f]) <= 5 && Math.abs(pts["L:" + f]) <= 5), "every threshold is within 5 dB of the simulated patient " + JSON.stringify(pts));
ok(await ev(`return EAR.log.every(function(x){return x.db<=-2.9;});`), "no tone is louder than the cap");
const res = await text(); ok(/Worse for high tones/.test(res) && /Refer to ENT/.test(res) && /answers were steady/.test(res), "the result names the shape, the ear difference and how steady it was"); await shot("c-result");
await ev(`document.querySelector("#smdOtos .oc-next").scrollIntoView(); return 1;`); await shot("c-next");
ok(await ev(`return !/dB/.test(JSON.stringify(Object.keys(localStorage).map(function(k){return /otos/.test(k)&&/R:1000/.test(localStorage.getItem(k))?"dB":"";})));`), "the patient's result is not stored");
// adding a listener who does not fit keeps the zero already set
await ev(`OTOS.back(); return 1;`); const kept = await ev(`return localStorage.getItem("smd_otos_phones");`); await tap("[data-act=ocadd]"); await tap("[data-act=ocside]"); await h.sleep(200); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await listener(60, {}, {}); await tap("[data-act=ocbegin]");
ok(await until(`return OTOS._st.view==="occd";`, 60000) && /were not added/.test(await text()) && kept === await ev(`return localStorage.getItem("smd_otos_phones");`), "a listener who does not fit changes neither the volume nor the zero"); await ev(`OTOS.back(); return 1;`);
// a patient who taps all the time
await tap("[data-act=octest]"); await tap("[data-act=ocside]"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await tap("[data-act=ocbetter][data-v=R]"); await listener(0, {}, {});
await ev(`window.TAPPER=setInterval(function(){var b=document.querySelector("#smdOtos .oc-pad"); if(b) b.click();}, 47); return 1;`); await tap("[data-act=ocbegin]"); ok(await until(`return /tap only when a tone is heard/.test(document.getElementById("smdOtos").innerText);`, 20000), "constant tapping pauses the test and says to explain again"); await ev(`clearInterval(TAPPER); return 1;`); await tap("[data-act=ocstop]");
// leaving stops the sound
await tap("[data-act=octest]"); await tap("[data-act=ocside]"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await tap("[data-act=ocbetter][data-v=R]"); await tap("[data-act=ocbegin]"); await h.sleep(200);
await ev(`OTOS.back(); return 1;`); ok(/Stop now/.test(await text()), "back asks before losing a test"); await tap("[data-act=ocstop]"); const n1 = await ev(`return EAR.log.length;`); await h.sleep(300); ok(await ev(`return OTOS._st.view==="occ" && EAR.log.length===${n1};`), "stopping goes home and no tone follows"); await shot("c-home2");
// by hand: tap the chart
await tap("[data-act=ochand]"); await shot("c-hand");
const chartTap = (f, db) => ev(`var g=document.querySelector("#smdOtos .ha-chart"), b=g.getBoundingClientRect(), x=(52+260*Math.log(${f}/250)/Math.log(32))/340, y=(24+288*(${db}+10)/130)/330; g.dispatchEvent(new MouseEvent("click",{bubbles:true,clientX:b.left+x*b.width,clientY:b.top+y*b.height})); return 1;`);
for (const [f, d] of [[500, 60], [1000, 65], [2000, 60], [4000, 70]]) await chartTap(f, d);
ok(await ev(`var p=OTOS._check.job().pts; return p["R:500"]===60&&p["R:1000"]===65&&p["R:2000"]===60&&p["R:4000"]===70;`), "tapping the chart plots the point under the finger");
await tap("[data-act=oche][data-v=L]"); for (const f of [500, 1000, 2000, 4000]) await chartTap(f, 10); await tap("[data-act=ochsee]"); ok(/Moderately severe loss/.test(await text()) && /better ear may have heard/.test(await text()), "the hand-entered result is read, with the other-ear warning"); await tap("[data-act=occopy]"); await h.sleep(100); ok(/Copied|Could not copy/.test(await text()), "copy answers");
await ev(`OTOS.back(); OTOS.back(); OTOS.back(); return 1;`); ok(await until(`return !!document.querySelector("#smdOtos .ol-check");`, 4000), "back returns to Labs");
// the guided audiogram, by the one main button only
await ev(`EAR.on=false; return 1;`); await tap("[data-act=lab][data-t=hearing]"); await until(`return !!document.querySelector("#smdOtos .ol-case");`); await tap('[data-act=ohcase][data-t="mixed-hearing-loss"]'); await tap("[data-act=ohtab][data-v=tones]"); await shot("g-start");
ok(/Step 1 of 3/.test(await text()) && await ev(`return document.querySelectorAll("#smdOtos .oh-panel button").length<=2;`), "the guided test opens with at most two buttons");
let presses = 0; const main = () => ev(`var b=document.querySelector("#smdOtos .oh-play"); if(!b) return "none"; b.click(); return true;`);
await main(); presses++; await shot("g-heard");
for (; presses < 600 && await main() === true; presses++) if (presses === 40) await shot("g-mid");
ok(/audiogram is finished/.test(await text()), `pressing only the main button finishes the audiogram (${presses} presses)`); await shot("g-done");
await tap("[data-act=ohtab][data-v=ans]"); await tap('[data-act=ohans][data-o="mixed-hearing-loss"]'); const sc = /plotted (\d+) points\. (\d+) match/.exec(await text()); ok(sc && +sc[1] === 22 && +sc[2] >= 21, "and the points match the patient's true hearing: " + (sc && sc[0]));
await ev(`OTOS.back(); return 1;`); await tap('[data-act=ohcase][data-t="otosclerosis"]'); await tap("[data-act=ohtab][data-v=tones]"); for (let i = 0; i < 3; i++) await tap("[data-act=ohgrest]"); ok(/audiogram is finished/.test(await text()), "Do the rest for me finishes it in three taps"); await tap("[data-act=ohmode]"); ok(await ev(`return !!document.querySelector("#smdOtos [data-act=ohlv]");`), "Set it myself brings back every control"); await ev(`OTOS.back(); OTOS.back(); return 1;`);
for (const [w, hh, dark, hi, n] of [[320, 640, false, true, "320-hi"], [390, 844, false, false, "light"], [1024, 1366, false, false, "ipad"]]) {
  await h.size(w, hh); await h.theme(dark); if (hi !== (await ev(`return document.getElementById("smdOtos").getAttribute("lang")==="hi";`))) await tap("[data-act=lang]");
  const chk = async (nm) => { await h.sleep(60); const b = await h.wide(), t = await text(); ok(!b && !/undefined|NaN|\{\w\}|[\u2013\u2014]/.test(t), `${w} px ${hi ? "Hindi" : "English"} ${nm}: fits, no broken text` + (b ? " " + b : "")); await shot(n + "-" + nm);
    const small = await ev(`var o=[]; document.querySelectorAll("#smdOtos button,#smdOtos summary").forEach(function(b){var r=b.getBoundingClientRect(); if(r.width&&r.height<41.5) o.push(b.getAttribute("data-act")+" "+Math.round(r.height));}); return o.slice(0,4).join("; ");`); ok(!small, `${w} px ${nm}: touch targets` + (small ? " " + small : "")); };
  await tap("[data-act=olcheck]"); await chk("home"); await tap("[data-act=octest]"); await chk("ready"); await tap("[data-act=ocside]"); await chk("side"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await tap("[data-act=ocbetter][data-v=R]"); await chk("give"); await tap("[data-act=ocbegin]"); await chk("pad"); await tap("[data-act=ocpause]"); await tap("[data-act=ocstop]");
  await tap("[data-act=ochand]"); await chk("hand"); for (const e of ["R", "L"]) { await tap(`[data-act=oche][data-v=${e}]`); for (const f of [500, 1000, 2000, 4000]) await chartTap(f, e === "R" ? 45 : 15); } await tap("[data-act=ochsee]"); await chk("result"); await ev(`OTOS.back(); OTOS.back(); OTOS.back(); return 1;`);
  await tap("[data-act=lab][data-t=hearing]"); await until(`return !!document.querySelector("#smdOtos .ol-case");`); await tap('[data-act=ohcase][data-t="otosclerosis"]'); await tap("[data-act=ohtab][data-v=tones]"); await main(); await chk("guided"); await ev(`OTOS.back(); OTOS.back(); return 1;`);
}
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | "));
await h.end();
