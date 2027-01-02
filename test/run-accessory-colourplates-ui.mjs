/* Colour vision plates (colour-plates/, MIT) inside the bedside tools: it opens, draws a plate, runs to a result, and calls no outside server.
 * USAGE: node test/run-accessory-colourplates-ui.mjs */
import { start } from "./otos-harness.mjs";
const T = await start("acccvp", [9491, 9492], { id: "smdAcc", G: "SMD_ACC", key: "none", files: /accessory|colour-plates/ });
const { ev, until, ok, shot, sleep, size, theme } = T;
const inF = (js) => ev(`var f=document.querySelector("#smdAcc iframe.acc-cvp"); var d=f&&f.contentDocument; if(!d||!d.body) return null; return (function(document,window){${js}})(d,f.contentWindow);`);
await size(390, 844); await T.app("?lazyboot=1"); await until(`return !!window.SMD_ACC;`, 30000);
const before = T.reqs.length;
ok(await ev(`return SMD_ACC.open("colourplates");`) === true, "listed and opens with the eye tools flag");
ok(await until(`var f=document.querySelector("#smdAcc iframe.acc-cvp"); return !!(f&&f.contentDocument&&f.contentDocument.getElementById("start-btn"));`, 15000), "the plates page loads inside the tool");
ok(/not a diagnosis/.test(await ev(`return document.getElementById("smdAcc").textContent;`)), "says it is a screening aid, not a diagnosis");
await shot("cvp-start");
await inF(`document.getElementById("start-btn").click(); return 1;`);
let steps = 0;
for (; steps < 60; steps++) {
  await sleep(150);
  const st = await inF(`var r=document.querySelector("[data-vision-type]"); if(r&&r.offsetParent!==null&&r.dataset.visionType) return "done:"+r.dataset.visionType;
    var c=document.getElementById("cant-see-btn"), n=document.getElementById("next-btn"); var vis=function(e){return e&&e.offsetParent!==null&&!e.disabled;};
    var sk=document.getElementById("calibration-skip"); if(vis(sk)){sk.click(); return "skip";} var cp=document.getElementById("calibration-patches"); if(vis(cp)&&cp.firstElementChild){cp.firstElementChild.click(); return "patch";} if(vis(c)){c.click(); return "cant";} if(vis(n)){n.click(); return "next";} var b=[].slice.call(document.querySelectorAll("button")).filter(vis); if(b.length){b[0].click(); return "btn:"+b[0].textContent.trim().slice(0,20);} return "wait";`);
  if (steps === 3) await shot("cvp-plate");
  if (process.env.DBG) console.log(steps, st); if (String(st).startsWith("done:")) break;
}
ok(steps < 60, "a full run ends with a result");
await shot("cvp-result");
const outside = T.reqs.slice(before).filter((u) => /^https?:/.test(u) && !u.startsWith(T.BASE));
ok(outside.length === 0, "no outside requests " + outside.slice(0, 3).join(" "));
for (const [w, h, d, n] of [[320, 640, true, "320-dark"], [820, 1180, false, "tablet"]]) { await size(w, h); await theme(d); await ev(`SMD_ACC.close(); SMD_ACC.open("colourplates"); return 1;`); await sleep(1500); await shot("cvp-" + n); }
ok(T.errors.length === 0, "no page errors " + T.errors.slice(0, 2).join(" | "));
await T.end();
