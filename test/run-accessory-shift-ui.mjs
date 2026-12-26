/* Bedside tools in the real app: the frame, tap counters, timers, pulse practice, hand hygiene, Watch notes, Duty card, neonatal and Tokós links.
 * USAGE: node test/run-accessory-shift-ui.mjs (CHROME, CHROME_FLAGS, SHOTS as the other UI tests) */
import { start } from "./otos-harness.mjs";
const T = await start("accshift", [9481, 9482], { id: "smdAcc", G: "SMD_ACC", key: "none", files: /accessory|shift-/ });
const { ev, until, ok, size, shot, sleep, tap } = T;
await size(390, 844); await T.app();
await ev(`localStorage.removeItem("smd_ward_timers"); localStorage.setItem("smd_duty_last", JSON.stringify({start:1,end:43200001,steps:14210,floors:22,maxHr:141})); SMD_ACC.open(); return 1;`);
ok(await until(`return document.querySelectorAll("#smdAcc .acc-row").length >= 8;`), "the list shows every tool that is on");
const fit = `var bad=[]; document.querySelectorAll("#smdAcc button, #smdAcc summary").forEach(function(b){var r=b.getBoundingClientRect(); if(r.width&&(r.height<47.5||r.width<47.5)) bad.push(b.textContent.trim().slice(0,20)+" "+Math.round(r.width)+"x"+Math.round(r.height));}); var B=document.querySelector("#smdAcc .acc-body"); if(B.scrollWidth>B.clientWidth+1) bad.push("sideways"); return bad.join("; ");`;
for (const id of ["rr", "nhr", "drip", "timers", "pulse", "hands", "notes", "duty"]) {
  await ev(`SMD_ACC.close(); SMD_ACC.open("${id}"); return 1;`);
  ok(await until(`return SMD_ACC.current()==="${id}" && !!document.querySelector("#smdAcc .acc-body").innerText.trim();`), id + " opens");
  for (const dark of [false, true]) { await T.theme(dark); await sleep(120); await shot("acc-" + id + (dark ? "-dark" : "")); }
  const f = await ev(fit); ok(!f, id + ": targets at least 48 px, no sideways scroll " + (f || ""));
}
await ev(`SMD_ACC.close(); SMD_ACC.open("rr"); return 1;`); await until(`return SMD_ACC.current()==="rr";`);
{ const n = await ev(`return document.querySelector("#smdAcc .acc-num").textContent;`); ok(/[-\u2013]/.test(n) && !/\d/.test(n), "no number before enough taps: " + n); }
await ev(`var p=document.querySelector("#smdAcc .pad"); for (var i=0;i<6;i++){ p.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true})); await new Promise(function(r){setTimeout(r,500);}); } return 1;`);
const r = parseInt(await ev(`return document.querySelector("#smdAcc .acc-num").innerText;`), 10);
ok(r > 105 && r <= 121, "taps every 500 ms read about 120: " + r);
ok(/Estimate/.test(await T.text()), "a short count is marked as an estimate");
await ev(`document.querySelector('#smdAcc [data-acc="lang"]').click(); return 1;`); ok(/श्वसन/.test(await T.text()), "Hindi");
await ev(`document.querySelector('#smdAcc [data-acc="lang"]').click(); SMD_ACC.close(); SMD_ACC.open("timers"); return 1;`); await until(`return SMD_ACC.current()==="timers";`);
for (let i = 0; i < 3; i++) await ev(`document.querySelector("#tl").value="Bed ${i}"; document.querySelector("#tm").value="0.02"; document.querySelector('#smdAcc [data-a="add"]').click(); return 1;`);
await sleep(1900); ok(await ev(`return document.querySelectorAll("#smdAcc .big.bad").length;`) === 3, "three timers come due");
await ev(`SMD_ACC.close(); SMD_ACC.open("pulse"); return 1;`); await until(`return SMD_ACC.current()==="pulse";`); await tap('[data-a="play"]'); await tap('[data-a="ans"]');
ok(await until(`return !!document.querySelector("#smdAcc .strip svg");`), "the answer shows the app's own rhythm strip");
await ev(`SMD_ACC.close(); SMD_ACC.open("hands"); return 1;`); await until(`return SMD_ACC.current()==="hands";`); await tap('[data-k="rub"]'); for (let i = 0; i < 8; i++) await tap('[data-a="done"]');
ok(/cannot tell if hands are clean/.test(await T.text()), "the coach never says hands are clean");
await ev(`SMD_ACC.close(); await SMD_ACC.load("notes"); await SHIFT_TOOLS.noteIn({id:"n1",at:Date.now(),text:"Bed four, repeat potassium at six"}); SMD_ACC.open("notes"); return 1;`);
ok(await until(`var x=document.querySelector("#wn0"); return !!x && /potassium/.test(x.value);`), "a Watch note waits as a draft");
ok(await ev(`return Object.keys(localStorage).every(function(k){return !/potassium/.test(localStorage.getItem(k)||"");});`), "the note is encrypted on the phone");
await tap('[data-a="add"]'); ok(/No MaiK Scribe notes box/.test(await T.text()), "it says when no Scribe box is open");
await ev(`var b=document.createElement("textarea"); b.id="oeNotesEdit"; document.body.appendChild(b); return 1;`); await tap('[data-a="add"]');
ok(/potassium/.test(await ev(`return document.getElementById("oeNotesEdit").value;`)), "Add puts it in the Scribe notes box");
await ev(`document.getElementById("oeNotesEdit").remove(); SMD_ACC.close(); localStorage.setItem("smd_watch_shift","0"); return 1;`);
ok(await ev(`return SMD_ACC.open("rr")===false;`), "the 0 switch turns the counters off"); await ev(`localStorage.removeItem("smd_watch_shift"); return 1;`);
ok(await ev(`SMD_ACC.open("rr"); await new Promise(function(r){setTimeout(r,300);}); SMD_goBackAll=0; SMD_ACC.back(); return !SMD_ACC.isOpen();`), "Back closes it");
ok(T.errors.length === 0, "no page errors " + T.errors.slice(0, 2).join(" | "));
await T.end();
