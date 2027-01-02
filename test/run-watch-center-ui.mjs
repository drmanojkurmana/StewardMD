import { chromium } from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  for(const width of [320,390,768]) {
    const page=await browser.newPage({viewport:{width,height:820}, reducedMotion:"reduce"});
    const errors=[];
    page.on("pageerror", e=>errors.push(e.message));
    await page.route("https://watch.test/**",r=>r.fulfill({contentType:"text/html",body:'<meta name="viewport" content="width=device-width"><body style="font-family:system-ui">'}));
    await page.goto("https://watch.test/");
    await page.evaluate(w=>{
      if(w===390) document.body.className="dark";
      window.state={supported:true,paired:true,watchAppInstalled:true,reachable:true,receipt:{waiting:true}};
      window.Capacitor={platform:"ios",Plugins:{WatchBridge:{getStatus:async()=>window.state}}};
      window.SMD_APPLE_WATCH_SYNC=async()=>true;
    },width);
    await page.addScriptTag({content:readFileSync(new URL("../watch-settings.js",import.meta.url),"utf8")});
    await page.evaluate(()=>window.SMD_APPLE_WATCH.open());
    const btn=page.getByRole("button",{name:"Sync now"});
    await btn.click();
    assert.match(await page.getByRole("status").innerText(),/Waiting/);
    await page.evaluate(()=>window.state.receipt={received:Date.now(),clinical:Date.now(),history:[Date.now()],pending:0});
    await btn.click();
    await page.getByText("Watch confirmed receipt.",{exact:true}).waitFor({timeout:3000});
    await page.getByRole("switch",{name:"Warnings"}).click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("smd_watch_notif_warning")),"0");
    await page.getByLabel("Home shortcut").selectOption("drugs");
    assert.equal(await page.evaluate(()=>localStorage.getItem("smd_watch_home")),"drugs");
    assert.ok(await page.locator(".smdaw-bd").evaluate(e=>e.scrollWidth<=e.clientWidth));
    await page.locator(".smdaw-bd").evaluate(e=>e.scrollTop=0);
    await page.screenshot({path:"/private/tmp/smd-watch-center-"+width+".png"});
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({state:"detached",timeout:2000});
    await page.evaluate(()=>{
      window.state.reachable=false;
      window.state.receipt={failed:true};
      window.SMD_APPLE_WATCH_SYNC=async()=>false;
      window.SMD_APPLE_WATCH.open();
    });
    await page.getByText("Not connected",{exact:true}).waitFor({timeout:2000});
    await btn.click();
    assert.match(await page.getByRole("status").innerText(),/Could not send/);
    await page.getByRole("button",{name:"Close"}).click();
    await page.evaluate(()=>{
      window.state={supported:true,paired:false};
      window.SMD_APPLE_WATCH.open();
    });
    await page.getByText("No watch paired",{exact:true}).waitFor({timeout:2000});
    assert.ok(await btn.isDisabled());
    assert.deepEqual(errors,[]);
    console.log("Watch Center passed",width);
    await page.close();
  }
} finally {await browser.close();}
