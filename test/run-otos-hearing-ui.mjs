/* Otós Hearing Lab in the real app: labs hub, a case from history to diagnosis, masking to a plateau, saved progress.
   USAGE: PORT=<free> CHROME_PORT=<free> [SHOTS=dir] node test/run-otos-hearing-ui.mjs */
import { start } from "./otos-harness.mjs";
const h = await start("otos-hearing", [8971, 9471]); const { ok, ev, until, tap, text, shot } = h;
await h.size(390, 844); await h.app(); await h.theme(true);
if (!ok(await h.labs(), "Otós opens on the Labs tab")) await h.end(); await h.sleep(300); await shot("hub-dark");
ok(await tap("[data-act=lab][data-t=hearing]") === true && await until(`return document.querySelectorAll("#smdOtos .ol-case").length === 24;`), "24 patients are listed");
ok(!/otosclerosis|perforation/i.test(await text()), "the list does not give the diagnoses away"); await shot("h-list");
await tap('[data-act=ohcase][data-t="mixed-hearing-loss"]'); await until(`return !!document.querySelector("#smdOtos .ol-story");`); await shot("h-story");
await tap("[data-act=ohtab][data-v=forks]"); await tap("[data-act=ohfork][data-v=weber]"); ok(/Heard in the left ear/.test(await text()), "Weber goes to the left ear"); await shot("h-forks");
await tap("[data-act=ohtab][data-v=tones]"); await tap("[data-act=ohmode]"); await tap("[data-act=ohplay]"); ok(await ev(`return /Heard|No response/.test(document.querySelector("#smdOtos .oh-lamp").textContent);`) === true, "playing a tone gets an answer");
await tap("[data-act=ohplain]"); await h.sleep(200); await shot("h-tones"); ok(/may belong to the other ear/.test(await text()), "points that need masking are named");
await tap("[data-act=ohgo]"); await tap("[data-act=ohclimb]"); ok(/plateau|dilemma/i.test(await text()), "raising the noise draws the plateau"); await ev(`document.querySelector("#smdOtos .oh-climb").scrollIntoView(); return 1;`); await shot("h-climb");
for (let i = 0; i < 24 && await ev(`return !!document.querySelector("#smdOtos [data-act=ohgo]") || !!document.querySelector("#smdOtos [data-act=ohusepl]");`) === true; i++) { if (await tap("[data-act=ohusepl]") !== true) { await tap("[data-act=ohgo]"); await tap("[data-act=ohclimb]"); if (await ev(`return !document.querySelector("#smdOtos [data-act=ohusepl]");`) === true) break; } }
ok(h.errors.length === 0 && !/undefined|NaN/.test(await text()), "masking every flagged point leaves no broken text"); await shot("h-masked");
await tap("[data-act=ohtab][data-v=tymp]"); await tap("[data-act=ohtype][data-k=L][data-v=B]"); ok(/Type B\./.test(await text()), "the tympanogram type is checked"); await shot("h-tymp");
await tap("[data-act=ohtab][data-v=ans]"); await tap('[data-act=ohans][data-o="mixed-hearing-loss"]'); ok(/match the ear's true hearing/.test(await text()), "the answer shows the true audiogram and the learner's score"); await shot("h-answer");
await ev(`document.querySelector("#smdOtos .oh-after").scrollIntoView(); return 1;`); await shot("h-after");
await tap("[data-act=ollesson]"); ok(await until(`return /^lesson/.test(OTOS._st.view) && OTOS._st.view!=="lesson-load";`), "Read the lesson opens it"); await h.sleep(200); await shot("h-lesson"); await ev(`OTOS.back(); return 1;`); ok(await until(`return OTOS._st.view==="ohc";`, 4000), "and back returns to the lab");
await ev(`OTOS.back(); return 1;`); ok(await until(`return !!document.querySelector("#smdOtos .ol-mark.ok");`), "back shows the solved case in the list");
await h.ev(`OTOS.back(); return 1;`); ok(/1 of 24 cases right/.test(await text()), "the hub counts it");
// narrow phone, Hindi, light, tablet: nothing wider than the screen
for (const [w, hh, dark, hi, n] of [[320, 640, false, true, "h-320-hi"], [390, 844, false, false, "h-light"], [1024, 1366, false, false, "h-ipad"], [1194, 834, true, true, "h-ipad-land"]]) {
  await h.size(w, hh); await h.theme(dark); if (hi !== (await ev(`return document.getElementById("smdOtos").getAttribute("lang")==="hi";`))) await tap("[data-act=lang]");
  await tap("[data-act=lab][data-t=hearing]"); await until(`return !!document.querySelector("#smdOtos .ol-case");`); await tap('[data-act=ohcase][data-t="otosclerosis"]');
  for (const t of ["story", "forks", "tones", "tymp", "ans"]) { await tap(`[data-act=ohtab][data-v=${t}]`); if (t === "tones") { await tap("[data-act=ohmode]"); await tap("[data-act=ohplain]"); await tap("[data-act=ohclimb]"); } await h.sleep(80); const b = await h.wide(); ok(!b, `${w} px ${hi ? "Hindi" : "English"} ${t}: fits` + (b ? " " + b : "")); if (t === "tones") await shot(n); }
  await ev(`OTOS.back(); OTOS.back(); return 1;`);
}
ok(!/[\u2013\u2014]/.test(await text()), "no long dashes"); ok(h.errors.length === 0, "no script errors " + h.errors.slice(0, 2).join(" | "));
await h.end();
