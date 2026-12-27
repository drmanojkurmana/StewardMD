/* Ostéon in the real app: Home tile, the five tabs, the main flows, small and large screens, light and dark, English and Hindi.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-osteon-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("osteon", [8983, 9483], { id: "smdOsteon", G: "OSTEON", key: "smd_osteon_prefs", files: /\/osteon|specialty-/ }), { ok, ev, until, tap, text, shot, sleep } = h;
const R = "#smdOsteon", has = (sel, ms) => until(`return !!document.querySelector(${JSON.stringify(R + " " + sel)});`, ms || 15000);
const hub = async (tab, lang = "en") => { await ev(`OSTEON._internal.setPref("lang","${lang}"); OSTEON._p.toHub("${tab}"); return 1;`); await has(`.ln-tabs5 [aria-pressed=true][data-t=${tab}]`); await sleep(150); };
const set = (id, v) => ev(`var e=document.getElementById("${id}"); if(!e) return "none"; e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return true;`);
const back = async () => { await ev(`OSTEON.back(); return 1;`); await sleep(150); };
// Text must reach 4.5 to 1 (3 to 1 from 24px, or 18.7px bold). Reads each text's own colour against the first solid colour behind it.
const contrast = () => ev(`function rgb(s){var m=/rgba?\\(([\\d.]+), ([\\d.]+), ([\\d.]+)(?:, ([\\d.]+))?/.exec(s);return m?[+m[1],+m[2],+m[3],m[4]==null?1:+m[4]]:[0,0,0,0]} function lum(c){return [.2126,.7152,.0722].reduce(function(a,k,i){var v=c[i]/255;return a+k*(v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4))},0)}
  var bad=[]; document.querySelectorAll("${R} .sp-scroll *").forEach(function(e){ if(!e.offsetParent||e.closest("svg")||e.disabled) return; var own=[].some.call(e.childNodes,function(n){return n.nodeType===3&&n.textContent.trim()}); if(!own) return; var st=[],p=e; while(p){var b=rgb(getComputedStyle(p).backgroundColor); if(b[3]>0){st.push(b); if(b[3]===1) break;} p=p.parentElement;} var bg=[0,0,0]; st.reverse().forEach(function(c){bg=[0,1,2].map(function(i){return c[i]*c[3]+bg[i]*(1-c[3])})}); var cs=getComputedStyle(e),f=rgb(cs.color),a=lum(f),b2=lum(bg),r=(Math.max(a,b2)+.05)/(Math.min(a,b2)+.05),px=parseFloat(cs.fontSize),big=px>=24||(px>=18.6&&+cs.fontWeight>=700); if(r<(big?3:4.5)) bad.push(e.className+" "+e.textContent.trim().slice(0,30)+" "+r.toFixed(2)); }); return bad.slice(0,6).join(" | ");`);
const small = () => ev(`return [].filter.call(document.querySelectorAll("${R} .sp-scroll button"),function(b){var r=b.getBoundingClientRect(); return r.width&&(r.height<43.5||r.width<34)&&!b.closest("svg")&&!b.classList.contains("smd-search-clear")}).map(function(b){return b.className+":"+b.textContent.slice(0,20)+" "+Math.round(b.getBoundingClientRect().height)}).slice(0,14).join(" | ");`);

await h.size(390, 844); await h.app("?lazyboot=1"); await h.theme(true);
ok(await ev(`return OSTEON_LOADER.enabled() && /act: "osteon"/.test(await (await fetch("/home.js")).text());`) === true, "Home knows Ostéon"); await shot("00-home");
await ev(`localStorage.removeItem("smd_osteon_prefs"); OSTEON.open(); return 1;`);
if (!ok(await has("[data-act=osos]", 40000), "the first open lands on Duty")) { console.log(String(await text()).slice(0, 600)); await h.end(); }
ok(/draft/i.test(await text()), "the page says it is a draft"); await shot("01-duty");

const on = (n) => !process.env.PART || process.env.PART === String(n); // PART=1 to 4 runs one part, so parts can run side by side
if (on(1)) {
// limb in danger: the plan keeps the order of danger, whatever order it was tapped in
await tap("[data-act=osos]"); await sleep(200); await shot("02-danger"); await tap("[data-act=oflag][data-v=open]"); await tap("[data-act=oflag][data-v=pulse]"); await sleep(200);
ok(await ev(`var t=[].map.call(document.querySelectorAll("${R} .ost-plan h2"),function(x){return x.textContent}); return t.length===2&&/blood back/.test(t[0])&&/open fracture/.test(t[1]);`) === true, "steps in order of danger"); await shot("03-danger-plan");
// a clock from there: open fracture, dirty wound
await tap("[data-act=ostart][data-t=open]"); await sleep(200); ok(await has("#oBed"), "the clock form"); await tap("[data-act=oopt][data-v=high]"); await set("oBed", "B12"); await shot("04-clock-form"); await tap("[data-act=ogo]"); await sleep(200);
ok(/Antibiotic/.test(await text()) && /Skin cover/.test(await text()), "the clock shows its deadlines"); await tap("[data-act=omark][data-t=abx]"); await sleep(150); ok(/done/i.test(await text()), "a deadline is ticked"); await shot("05-clock"); await back(); ok(/B12/.test(await text()), "the clock stays on Duty"); await shot("06-duty-clock");
await tap("[data-act=onew]"); await sleep(150); await tap("[data-act=okind][data-v=comp]"); await sleep(100); await set("oBed", "C3"); await tap("[data-act=ogo]"); await sleep(150); await tap("[data-act=osgn][data-v='1']"); await tap("[data-act=ochk]"); await sleep(150); ok(/Pain on stretch/.test(await text()), "a compartment check is logged"); await shot("07-compartment"); await back();
await hub("bedside"); await set("ostQ", "saddle"); ok(await ev(`return [].filter.call(document.querySelectorAll("#ostGrid > li"),function(x){return !x.hidden}).length===1;`) === true, "search finds one call"); await set("ostQ", "");
for (const c of ["compartment", "open", "pulseless", "dislocated", "pelvis", "necrotising", "joint", "limp", "ces", "spine", "hipfx", "cast", "breathless", "cement", "wound", "footdrop", "nai", "path"]) { await hub("bedside"); await tap(`[data-act=ocall][data-t=${c}]`); await sleep(60); const w = await h.wide(); ok(!w && (await text()).length > 400, "call " + c + " " + (w || "")); if (c === "compartment" || c === "ces") await shot("08-call-" + c); }
await hub("bedside"); await tap("[data-act=ohand]"); await sleep(100); await shot("09-handover");

// fractures: skeleton, child, a card, the position check
await hub("bones"); await until(`var i=document.querySelector("${R} .ost-skel img"); return !!i&&i.naturalWidth>0;`); await sleep(200); await shot("10-skeleton");
ok(await ev(`var b=document.querySelectorAll("${R} .ost-reg"), box=document.querySelector("#obMap").getBoundingClientRect(), prev={}; return b.length===14&&[].every.call(b,function(x){var r=x.getBoundingClientRect(), s=x.classList.contains("l")?"l":"r", good=r.left>=box.left-1&&r.right<=box.right+1&&(prev[s]==null||r.top>=prev[s]-1); prev[s]=r.bottom; return good&&x.scrollWidth<=x.clientWidth+1;});`) === true, "fourteen labels, none cut or overlapping");
await tap("[data-act=oreg][data-t=wrist]"); await sleep(150); await shot("11-region"); await tap("[data-act=ofx][data-t=distal-radius]"); await sleep(400); await shot("12-card");
await ev(`document.querySelector("${R} .ost-lim").scrollIntoView(); return 1;`); await set("ol-t", "15"); ok(/Outside the limits/.test(await text()), "15° of dorsal tilt is outside"); await shot("13-limits"); await set("ol-t", "8"); await set("ol-s", "2"); await set("ol-st", "1"); ok(/Within the limits/.test(await text()), "a good position is within");
await hub("bones"); await tap("[data-act=oage][data-v=c]"); await sleep(150); await tap("[data-act=ofx][data-t=distal-radius-c]"); await sleep(200); await set("ol-a", "14"); ok(/Enter the age/.test(await text()), "a child's limit asks for the age"); await set("ol-age", "4"); ok(/Within/.test(await text()), "14° at 4 years is within"); await set("ol-age", "8"); ok(/Within/.test(await text()), "14° at 8 is within"); await set("ol-age", "12"); ok(/Outside/.test(await text()), "14° at 12 is outside"); await shot("14-child");
ok(await ev(`var bad=[], d=await OSTEON._p.load("fractures.json"); for (var i=0;i<d.cards.length;i++){ OSTEON._p.toHub("bones"); OSTEON._p.go.fx(d.cards[i].id); await new Promise(function(r){setTimeout(r,25)}); var t=document.querySelector("${R} .sp-scroll"); if(!t||t.innerText.length<250||/undefined|NaN|\\[object/.test(t.innerText)||t.scrollWidth>t.clientWidth+1) bad.push(d.cards[i].id);} return bad.length?bad.join(","):true;`) === true, "all 49 cards open");
await ev(`OSTEON._internal.setPref("ostAge","a"); return 1;`);

}
if (on(2)) {
// from a card to the clinic list
await hub("bones"); await tap("[data-act=ofx][data-t=distal-radius]"); await sleep(150); await tap("[data-act=ofxadd]"); ok(await has("#cLab"), "add to the clinic list"); await set("cLab", "OPD 7"); await set("cSt", "2026-12-01"); await shot("15-add"); await tap("[data-act=csave]"); await sleep(500); ok(/OPD 7/.test(await text()) && /X-ray again/.test(await text()), "the patient page has dates"); await shot("16-patient");
await tap("[data-act=cdone]"); await sleep(400); await hub("clinic"); await sleep(300); ok(/OPD 7/.test(await text()), "the list keeps them"); await shot("17-clinic");
ok(await ev(`var v=localStorage.getItem("smd_osteon_clinic_guest")||Object.keys(localStorage).filter(function(k){return /^smd_osteon_clinic_/.test(k)}).map(function(k){return localStorage.getItem(k)}).join(""); return v.length>20&&!/OPD 7/.test(v);`) === true, "the list is encrypted on the phone");
for (const t of ["vte", "fluid", "pji", "inject", "exam", "nerves", "rom", "pirani", "graf", "scol"]) { await hub("clinic"); await tap(`[data-act=ctool][data-t=${t}]`); await sleep(100); const w = await h.wide(); ok(!w && !/undefined|NaN/.test(await text()), "clinic " + t + " " + (w || "")); if (t === "vte") { await tap("[data-act=cvte][data-v=hip]"); ok(/one month/i.test(await text()), "clot prevention answer"); } if (t === "fluid") { await set("cW", "90000"); await set("cP", "92"); ok(/septic/i.test(await text()), "joint fluid answer"); } if (t === "graf") { await set("cAl", "55"); await set("cWk", "20"); ok(/IIb/.test(await text()), "hip scan answer"); } if (t === "pirani") await ev(`["mc:0","mr:0.5","mt:0","hr:0.5","he:0.5","hd:1"].forEach(function(v){document.querySelector('${R} [data-act=cpir][data-v="'+v+'"]').click()}); return 1;`); await shot("18-" + t); }

}
if (on(3)) {
// tools
await hub("tests"); await shot("19-tools");
for (const t of ["angles", "critoe", "screws", "approaches", "traction", "deltap", "abi", "gustilo", "ghois", "gurd", "isncsci", "walk", "cast", "tq", "gonio", "scoliometer"]) { await hub("tests"); await tap(`[data-act=otool][data-t=${t}]`); await sleep(100); const w = await h.wide(); ok(!w && !/undefined|NaN/.test(await text()), "tool " + t + " " + (w || "")); if (t === "deltap") { await set("oD", "70"); await set("oC", "45"); ok(/25\s*mmHg/.test(await text()), "pressure difference"); } if (t === "gustilo") { await tap("[data-act=ogus][data-v=flap]"); ok(/IIIB/.test(await text()), "Gustilo IIIB"); } if (t === "ghois") { for (const v of ["skin:4", "bone:4", "func:4"]) await tap(`[data-act=ogh][data-v="${v}"]`); await tap("[data-act=oghs][data-v='0']"); ok(/14/.test(await text()) && /Salvage/.test(await text()), "Ganga score 14"); } if (t === "tq") { await tap("[data-act=otqgo]"); await sleep(1300); ok(await ev(`return /0:0[1-3]/.test(document.getElementById("oTqT").textContent);`) === true, "the tourniquet clock runs"); } await shot("20-" + t); if (t === "tq") { await tap("[data-act=otqstop]"); await tap("[data-act=otqstop]"); } }
// the ruler on the drawn heel, by touch, and a real picture file
await hub("tests"); await tap("[data-act=otool][data-t=ruler]"); await sleep(100); await shot("21-ruler-start"); await tap("[data-act=ors]"); ok(await has("#orBox"), "the ruler opens a film"); await sleep(400);
const pt = (x, y, up = true) => ev(`var b=document.getElementById("orBox"),r=b.getBoundingClientRect(),o={bubbles:true,cancelable:true,clientX:r.left+r.width*${x},clientY:r.top+r.height*${y},pointerId:1}; b.dispatchEvent(new PointerEvent("pointerdown",o)); if(${up}) b.dispatchEvent(new PointerEvent("pointerup",o)); return 1;`);
await pt(0.12, 0.55); await pt(0.38, 0.4); await shot("22-ruler-1"); await pt(0.62, 0.52, false); await shot("23-ruler-loupe"); await pt(0.62, 0.52); ok(await ev(`var b=document.querySelector("#orOut b"); return !!b&&/^\\d+°$/.test(b.textContent)&&+b.textContent.slice(0,-1)>20;`) === true, "Böhler angle is read"); await shot("24-ruler-result");
await tap("[data-act=orm][data-v=length]"); await sleep(100); for (const p of [[0.1, 0.1], [0.3, 0.1], [0.1, 0.8], [0.7, 0.8]]) await pt(...p); await set("orMm", "10"); ok(/30 mm/.test(await text()), "length against a known size");
// the phone's gravity sensor, fed by hand
await hub("tests"); await tap("[data-act=otool][data-t=gonio]"); await sleep(100); await ev(`window.DeviceMotionEvent=function(){}; return 1;`); await tap("[data-act=ogon]"); await sleep(100);
await ev(`function g(x,y){for(var i=0;i<60;i++){var e=new Event("devicemotion"); e.accelerationIncludingGravity={x:x,y:y,z:0}; window.dispatchEvent(e);}} g(0,9.8); g(9.8*Math.sin(1.0472),9.8*Math.cos(1.0472)); return 1;`); ok(await ev(`return Math.abs(parseInt(document.getElementById("ogN").textContent)-60)<=1;`) === true, "the joint angle tool reads 60°"); await shot("25-gonio");

// learn and quiz
await hub("learn"); ok(await has(".sp-feat[data-t=test]"), "Quiz is reached from Learn"); await sleep(300); await shot("26-learn"); await ev(`OSTEON._internal.ACTIONS.lesson({getAttribute:function(){return "os2-lines"}}); return 1;`); await sleep(900); await shot("27-lesson");
await ev(`OSTEON._p.toHub("test"); return 1;`); await sleep(300); await shot("28-quiz"); await tap("[data-act=clinic][data-t=films]"); ok(await has(".ost-film img"), "a film to name"); await sleep(400); await shot("29-film"); await tap(".ost-opt"); await sleep(200); await shot("30-film-answer");

// other pages open above Ostéon and back returns to it
for (const [k, sel, n] of [["calc", ".mc-overlay", "a score"], ["proto", ".sbref-overlay", "a protocol"], ["kb", "#dxOverlay", "a disease page"], ["op", ".sgx-open", "an operation"]]) {
  await hub("bones"); await ev(`OSTEON._p.go.fx("neck-femur"); return 1;`); await sleep(200); if (k === "kb") { await ev(`OSTEON._p.go.fx("scaphoid"); return 1;`); await sleep(200); }
  await tap(`[data-act=ostgo][data-k=${k}]`); ok(await until(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2); return !!e&&!!e.closest("${sel}");`, 25000), n + " opens on top"); await sleep(500); await shot("31-" + k);
  await ev(`OSTEON.back(); return 1;`); ok(await until(`var e=document.elementFromPoint(innerWidth/2,innerHeight/2); return !!e&&!!e.closest("${R}");`, 6000), "back returns from " + n);
}

}
if (on(4)) for (const [w, hh, dark, lang, n] of [[320, 640, false, "hi", "320-light-hi"], [390, 844, false, "en", "390-light"], [390, 844, true, "hi", "390-dark-hi"], [820, 1180, false, "en", "tablet"]]) {
  await h.size(w, hh); await h.theme(dark);
  for (const t of ["bedside", "bones", "clinic", "tests", "learn"]) {
    await hub(t, lang); const b = await h.wide(), c = await contrast(), s = await small(); ok(!b, `${n} ${t} fits ${b || ""}`); ok(!c, `${n} ${t} contrast ${c || ""}`); ok(!s, `${n} ${t} targets ${s || ""}`); await shot(`${n}-${t}`);
  }
  for (const [t, sel] of [["bedside", "[data-act=osos]"], ["bones", "[data-act=ofx][data-t=distal-radius]"], ["clinic", "[data-act=ctool][data-t=rom]"], ["tests", "[data-act=otool][data-t=ghois]"]]) { await hub(t, lang); await tap(sel); await sleep(200); if (t === "bedside") await tap("[data-act=oflag][data-v=tight]"); const b = await h.wide(), c = await contrast(), s = await small(); ok(!b && !c && !s, `${n} ${t} inner ${b || ""} ${c || ""} ${s || ""}`); await shot(`${n}-${t}-in`); }
  ok(await ev(`return [].every.call(document.querySelectorAll("${R} .ln-tabs button"),function(b){return b.scrollWidth<=b.clientWidth+1});`) === true, n + " tab words are not cut");
}
await ev(`OSTEON.close(); return 1;`); await sleep(300); ok(await ev(`return !OSTEON.isOpen();`) === true, "closes");
ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | ").slice(0, 300)); await h.end();
