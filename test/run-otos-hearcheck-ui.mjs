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
// base: what a normal ear just hears, dBFS. Apple models use the app's own table, so R and L are true dB HL.
const APPLE = (k) => ev(`return JSON.stringify(OTOS_MODELS.hearcheck.apple("${k}"));`).then(JSON.parse), Z = { 500: -61, 1000: -66, 2000: -63, 4000: -65, 8000: -55 };
const listener = (z, off, R, L) => ev(`var z=${JSON.stringify(z)}, R=${JSON.stringify(R)}, L=${JSON.stringify(L)}; Object.keys(z).forEach(function(f){ EAR.R[f]=z[f]+${off}+(R[f]||0); EAR.L[f]=z[f]+${off}+(L[f]||0); }); EAR.on=true; return 1;`);
const lr = async () => { await tap("[data-act=ocside]"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); }, ended = (v) => until(`return OTOS._st.view==="${v}";`, 60000);
if (!ok(await h.labs(), "Otós opens on the Labs tab")) await h.end();
ok(await ev(`return document.querySelector("#smdOtos .ol-lab").getAttribute("data-t")==="check";`), "testing a patient is the first row in Labs"); await shot("c-hub");
// ---- iPhone with AirPods: no listener, one volume
await ev(`localStorage.removeItem("smd_otos_phones_last"); localStorage.setItem("smd_otos_phones", JSON.stringify([{k:"p1",v:5,z:[{250:-52,500:-61,1000:-66,2000:-63,4000:-65,8000:-55}]}])); window.PF="ios"; window.Capacitor=window.Capacitor||{}; window.Capacitor.getPlatform=function(){return window.PF;}; return 1;`);
await tap("[data-act=olcheck]"); ok(/within 24 hours/.test(await text()) && /think of a stroke/.test(await text()) && /screening test/.test(await text()), "warnings and limits are on the first screen"); await shot("c-home");
ok(await ev(`return document.querySelector("#smdOtos [data-act=octest]").disabled && !document.querySelector("#smdOtos [data-v=p1]");`), "nothing starts until a model is chosen, and a setup from the old test is not used");
await tap("[data-act=ockind][data-v=pro2]"); await shot("c-picked"); ok(await ev(`return !document.querySelector("#smdOtos [data-act=octest]").disabled && !document.querySelector("#smdOtos [data-act=ocnew]");`), "AirPods Pro 2 can start at once, with no listener");
await tap("[data-act=octest]"); ok(/volume at half/.test(await text()) && /then up 8 times/.test(await text()) && await ev(`return document.querySelectorAll("#smdOtos .oc-vol i.on").length===8;`), "the volume is shown as half"); await shot("c-ready");
await tap("[data-act=ocside]"); await h.sleep(400); ok(await ev(`return EAR.log[0].e==="R" && EAR.log[0].f===1000;`), "the first check tone is in the right ear"); await shot("c-side");
await tap("[data-act=ocwhere][data-v=both]"); ok(/Mono Audio/.test(await text()), "hearing it in both ears names Mono Audio"); await tap("[data-act=ocwhere][data-v=L]"); ok(/Swap the earbuds/.test(await text()), "swapped sides are caught");
await tap("[data-act=ocwhere][data-v=R]"); await h.sleep(700); ok(await ev(`return EAR.log[EAR.log.length-1].e==="L";`), "then the left ear"); await tap("[data-act=ocwhere][data-v=L]"); await shot("c-give");
const loss = { 500: 15, 1000: 15, 2000: 30, 4000: 45, 8000: 45 }, z2 = await APPLE("pro2"); await listener(z2, 0, loss, {}); await ev(`EAR.log=[]; return 1;`); await tap("[data-act=ocbegin]"); await shot("c-pad"); await h.sleep(300);
ok(/Ear 1 of 2/.test(await text()) && /minutes? left/.test(await text()), "the patient sees which ear and the time left");
await tap("[data-act=ocpause]"); ok(/Paused/.test(await text()), "the test can be paused"); const n0 = await ev(`return EAR.log.length;`); await h.sleep(300); ok(await ev(`return EAR.log.length;`) === n0, "no tone plays while paused"); await shot("c-paused"); await tap("[data-act=ocresume]");
await h.sleep(200); const state = `var r=OTOS._check.job().run; return JSON.stringify([r.i,r.cur.n,r.points]);`, before = await ev(`EAR.broken=true; CTX.state="interrupted"; if(CTX.onstatechange) CTX.onstatechange(); ${state}`); await h.sleep(700);
ok(/The sound stopped/.test(await text()) && before === await ev(state), "a call or alarm pauses the test and nothing is recorded as not heard");
await tap("[data-act=ocresume]"); await h.sleep(300); ok(/The sound stopped/.test(await text()) && before === await ev(state), "continuing without sound pauses again");
await ev(`EAR.broken=false; return 1;`); await tap("[data-act=ocresume]"); ok(await ended("oco"), "the patient test ends by itself");
const pts = await ev(`return JSON.stringify(OTOS._check.job().pts);`).then(JSON.parse), played = await ev(`return EAR.log.length;`);
ok(Object.keys(loss).every((f) => Math.abs(pts["R:" + f] - loss[f]) <= 5) && [500, 1000, 2000, 4000, 8000].every((f) => pts["L:" + f] === 10), "every threshold is within 5 dB of the simulated patient " + JSON.stringify(pts)); ok(played < 80, played + " tones played for both ears (it was about 200)");
ok(await ev(`return EAR.log.every(function(x){return x.db<=-2.9;});`), "no tone is louder than the cap");
const res = await text(); ok(/Worse for high tones/.test(res) && /Refer to ENT/.test(res) && /silent checks were tapped/.test(res) && /10 dB or better/.test(res) && !/same amount in both ears/.test(res), "the result names the shape, the ear difference and how steady it was"); await shot("c-result");
await ev(`document.querySelector("#smdOtos .oc-next").scrollIntoView(); return 1;`); await shot("c-next");
ok(await ev(`return !/R:1000/.test(JSON.stringify(localStorage));`), "the patient's result is not stored");
// the volume left too low makes both ears look worse alike: the result says to check it
await tap("[data-act=octest]"); await lr(); await listener(z2, 25, {}, {}); await tap("[data-act=ocbegin]"); ok(await ended("oco") && /check that the phone volume is still right/.test(await text()), "both ears raised alike asks for a volume check before anything else");
// ---- Android: tables are never used, and the volume changes once at most
await ev(`OTOS.back(); PF="android"; localStorage.removeItem("smd_otos_phones"); localStorage.removeItem("smd_otos_phones_last"); OTOS._check.home(); return 1;`);
ok(await ev(`return !document.querySelector("#smdOtos [data-v=pro2]") && !!document.querySelector("#smdOtos [data-v=p1]");`), "Android offers no Apple loudness table");
await tap("[data-act=ockind][data-v=p1]"); ok(/Once only/.test(await text()), "other headphones explain the one-time setup in place"); await shot("c-other"); await tap("[data-act=ocnew]"); await lr();
await listener(Z, -40, {}, {}); await tap("[data-act=ocbegin]"); ok(await ended("occd") && /Change the volume once/.test(await text()), "a volume that is too high asks for one change"); await shot("c-once");
await tap("[data-act=ocagain]"); await listener(Z, 25, {}, {}); await tap("[data-act=ocbegin]"); ok(await ended("occd") && /Headphones are ready/.test(await text()) && !/Change the volume/.test(await text()), "the owner's loop: too loud, then too quiet, now finishes instead of asking again"); await shot("c-zero");
await tap("[data-act=octest]"); await lr(); await listener(Z, 25, { 500: 20, 1000: 20, 2000: 20, 4000: 20, 8000: 20 }, {}); await tap("[data-act=ocbegin]"); ok(await ended("oco") && await ev(`var p=OTOS._check.job().pts; return [500,1000,2000,4000].every(function(f){return Math.abs(p["R:"+f]-20)<=5;});`), "and that setup reads a patient within 5 dB");
// a listener who hears nothing, twice: told plainly, no third volume
await ev(`OTOS.back(); return 1;`); await tap("[data-act=ocdel]"); await tap("[data-act=ocnew]"); await lr(); await listener(Z, 200, {}, {}); await tap("[data-act=ocbegin]"); await ended("occd"); await tap("[data-act=ocagain]"); await tap("[data-act=ocbegin]"); ok(await until(`return /cannot be used/.test(document.getElementById("smdOtos").innerText);`, 60000) && await ev(`return !document.querySelector("#smdOtos [data-act=ocagain]");`), "after one change that did not help, it stops and says so");
// adding a listener who does not fit keeps the zero already set
await ev(`localStorage.setItem("smd_otos_phones", JSON.stringify([{k:"p1",v:8,z:[${JSON.stringify(Z)}]}])); return 1;`); await tap("[data-act=ochome]"); const kept = await ev(`return localStorage.getItem("smd_otos_phones");`); await tap("[data-act=ocadd]"); await lr(); await tap("[data-act=ocbegin]");
ok(await ended("occd") && /were not added/.test(await text()) && kept === await ev(`return localStorage.getItem("smd_otos_phones");`), "a listener who does not fit changes neither the volume nor the zero"); await tap("[data-act=ochome]");
// a patient who taps all the time
await tap("[data-act=octest]"); await lr(); await listener(Z, 0, {}, {}); await ev(`window.TAPPER=setInterval(function(){var b=document.querySelector("#smdOtos .oc-pad"); if(b) b.click();}, 47); return 1;`); await tap("[data-act=ocbegin]"); ok(await until(`return /tap only when a tone is heard/.test(document.getElementById("smdOtos").innerText);`, 20000), "tapping all the time pauses the test and explains again"); await ev(`clearInterval(TAPPER); return 1;`); await tap("[data-act=ocstop]");
// leaving stops the sound
await tap("[data-act=octest]"); await lr(); await tap("[data-act=ocbegin]"); await h.sleep(200); await ev(`OTOS.back(); return 1;`); ok(/Stop now/.test(await text()), "back asks before losing a test"); await tap("[data-act=ocstop]"); const n1 = await ev(`return EAR.log.length;`); await h.sleep(300); ok(await ev(`return OTOS._st.view==="occ" && EAR.log.length===${n1};`), "stopping ends the sound");
await ev(`PF="ios"; localStorage.setItem("smd_otos_phones_last","pro2"); OTOS._check.home(); return 1;`);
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
  await tap("[data-act=olcheck]"); await chk("home"); await tap("[data-act=octest]"); await chk("ready"); await tap("[data-act=ocside]"); await chk("side"); await tap("[data-act=ocwhere][data-v=R]"); await tap("[data-act=ocwhere][data-v=L]"); await chk("give"); await tap("[data-act=ocbegin]"); await chk("pad"); await tap("[data-act=ocpause]"); await tap("[data-act=ocstop]");
  await tap("[data-act=ochand]"); await chk("hand"); for (const e of ["R", "L"]) { await tap(`[data-act=oche][data-v=${e}]`); for (const f of [500, 1000, 2000, 4000]) await chartTap(f, e === "R" ? 45 : 15); } await tap("[data-act=ochsee]"); await chk("result"); await ev(`OTOS.back(); OTOS.back(); OTOS.back(); return 1;`);
  await tap("[data-act=lab][data-t=hearing]"); await until(`return !!document.querySelector("#smdOtos .ol-case");`); await tap('[data-act=ohcase][data-t="otosclerosis"]'); await tap("[data-act=ohtab][data-v=tones]"); await main(); await chk("guided"); await ev(`OTOS.back(); OTOS.back(); return 1;`);
}
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | "));
await h.end();
