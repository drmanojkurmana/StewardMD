/* Code Blue team sheet, role chip, duplicate choice, recognised tap and interruption report, in headless Chrome.
 * The network is stubbed (codeblue-team.test.mjs runs the real link on a mock relay). USAGE: node test/run-codeblue-team-ui.mjs */
import { start } from "./otos-harness.mjs";
const T = await start("cbteam", [9471, 9472], { id: "cblRoot", G: "CodeBlueLive", key: "none", files: /codeblue/ });
const { ev, until, ok, size, shot, sleep } = T;
await size(390, 844);
await T.call("Page.navigate", { url: T.BASE });
ok(await until(`return !!(window.SMD_showHome && window.CodeBlueLive && window.SMD_LAZY && window.SMD_ACC_FLAGS);`, 40000), "app boots with the accessory flags");
await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); localStorage.removeItem("smd_code_team"); return 1;`);
await ev(`CodeBlueLive.open(); return 1;`);
ok(await until(`return !!(window.CodeBlueTeam && CodeBlueLive._team && document.querySelector('#cblRoot [data-act="recognise"]'));`, 30000), "idle screen offers Arrest recognised");
ok(await ev(`return !!document.querySelector('#cblRoot [data-act="team"]');`), "team button shows");
await ev(`document.querySelector('#cblRoot [data-act="team"]').click(); return 1;`);
for (const dark of [false, true]) {
  await ev(`document.body.classList.toggle("dark", ${dark}); return 1;`); await sleep(150); await shot("cbt-home-" + (dark ? "dark" : "light"));
  { const s = await ev(`return Array.from(document.querySelectorAll("#cbtRoot button")).filter(function(b){var r=b.getBoundingClientRect();return r.height<47.5||r.width<47.5;}).map(function(b){var r=b.getBoundingClientRect();return b.textContent.slice(0,20)+" "+Math.round(r.width)+"x"+Math.round(r.height);}).join("; ");`); ok(!s, "team sheet targets at least 48 px " + s); }
}
await ev(`document.querySelector('#cbtRoot [data-t="lang"]').click(); return 1;`);
ok(await ev(`return /टीम/.test(document.querySelector("#cbtRoot").innerText);`), "Hindi switch");
await ev(`document.querySelector('#cbtRoot [data-t="lang"]').click(); document.querySelector('#cbtRoot [data-t="close"]').click(); return 1;`);
await ev(`document.querySelector('#cblRoot [data-act="recognise"]').click(); return 1;`);
ok(await until(`return !!document.querySelector('#cblRoot [data-act="cpr-started"]');`, 5000), "clock runs from recognition and asks for Compressions started");
ok(await ev(`var x=CodeBlueLive._rt.session().events.map(function(e){return e.kind;}); return x.indexOf("recognised")>=0 && x.indexOf("cprStart")<0;`), "no CPR start is assumed");
await sleep(1600);
await ev(`document.querySelector('#cblRoot [data-act="cpr-started"]').click(); return 1;`);
ok(await ev(`return !document.querySelector('#cblRoot [data-act="cpr-started"]');`), "the button goes once compressions are logged");
/* A lead with one member, a fake link and the real log. */
await ev(`window.__log = CodeBlueTeamCore.createLog("LEAD"); var L=[]; var role="recorder";
  CodeBlueTeamNet.create = function(){ return { host:function(){return Promise.resolve();}, on:function(f){L.push(f);return function(){};}, log:function(){return __log;}, me:function(){return "LEAD";}, side:function(){return "lead";}, role:function(){return role;}, setRole:function(r){role=r;}, drill:function(){return false;}, joined:function(){return true;}, linked:function(){return !window.__cut;}, waiting:function(){return [];}, joinInfo:function(){return {code:"ABC234",qr:"X"};}, note:function(){return "";}, members:function(){return [{dev:"LEAD",role:role,lead:true,linked:true},{dev:"M2",role:"drugs",linked:!window.__cut}];}, changed:function(){L.forEach(function(f){f("log");});}, stop:function(){}, endCode:function(){}, leadState:function(){return null;} }; };
  document.querySelector('#cblRoot [data-act="team"]').click(); document.querySelector('#cbtRoot [data-t="lead"]').click(); return 1;`);
ok(await until(`return !!document.querySelector('#cbtRoot [data-state="code"]');`, 8000), "leading shows the join code");
await ev(`var m=CodeBlueTeamCore.createLog("M2"); __log.add({t:5,kind:"shock",label:"Shock 200 J",role:"defib"}); __log.apply(m.add({t:7,kind:"shock",label:"Shock 200 J",role:"drugs"})); CodeBlueTeam._net().changed(); return 1;`);
ok(await until(`return !!document.querySelector('#cbtRoot [data-state="dups"]');`, 5000), "a double shock is offered, not merged"); await shot("cbt-dups");
await ev(`document.querySelector('#cbtRoot [data-t="dup-same"]').click(); return 1;`);
ok(await until(`return !document.querySelector('#cbtRoot [data-state="dups"]') && CodeBlueLive._rt.session().events.filter(function(e){return e.kind==="shock";}).length===1;`, 5000), "Same event leaves one shock on the code screen");
await ev(`window.__cut=1; document.querySelector('#cbtRoot [data-t="close"]').click(); CodeBlueLive._team.refresh(); return 1;`);
ok(await until(`var c=document.querySelector('[data-state="team-chip"]'); return !!c && /Not linked/.test(c.textContent);`, 5000), "Not linked shows at once");
const a = await ev(`return CodeBlueLive._team.state().elapsed;`); await sleep(1200); ok((await ev(`return CodeBlueLive._team.state().elapsed;`)) > a + 0.8, "the clock keeps running without a link");
{ const w = await ev(`return Array.from(document.querySelectorAll("#cblRoot *")).filter(function(e){return e.getBoundingClientRect().right>innerWidth+1 && !e.closest(".cbl-chips");}).slice(0,4).map(function(e){return e.className+" "+Math.round(e.getBoundingClientRect().right);}).join("; ");`); ok(!w, "no sideways scroll " + w); }
ok(T.errors.length === 0, "no page errors " + T.errors.slice(0, 2).join(" | "));
await T.end();
