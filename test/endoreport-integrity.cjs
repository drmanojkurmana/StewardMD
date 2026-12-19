const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage();
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto('http://localhost/');
    for(const part of ['model','store','sync','capture','pdf']) await page.addScriptTag({path:'endoreport-'+part+'.js'});
    await page.addScriptTag({path:'vendor-jspdf.js'});
    const jpeg=require('node:fs').readFileSync('assets/endolab/rc-078.jpg').toString('base64');
    await page.evaluate(async jpeg=>{
      const S=window.ENDOREPORT_STORE,M=window.ENDOREPORT_MODEL;
      function check(value){if(!value)throw Error('integrity assertion failed')}
      async function rejects(promise){try{await promise}catch(e){return}throw Error('expected rejection')}
      const c=M.newCase({procedure:'ogd'}), capture=new window.ENDOREPORT_CAPTURE.Pipeline({caseId:c.id});
      const fr={caseId:c.id,t:1000,epoch:1,blob:new Blob([Uint8Array.from(atob(jpeg),x=>x.charCodeAt(0))],{type:'image/jpeg'})};
      const image=await capture.finish(fr);
      const data=new Uint8Array(await image.blob.arrayBuffer());
      check(data.length>1000);
      let send,started,state;
      const tower={
        listSources:async()=>({sources:[{id:'A'},{id:'B'}]}),
        addListener:(name,fn)=>{if(name==="endoFrame")send=fn;else state=fn;return {remove(){}};},
        start:async opts=>{started=opts.id;},stop:()=>{}
      };
      window.Capacitor={isPluginAvailable:()=>true,Plugins:{EndoCapture:tower}};
      const C=window.ENDOREPORT_CAPTURE;
      check((await C.towerSources()).length===2);
      const pipe=new C.Pipeline({caseId:c.id});
      await rejects(pipe.start({kind:'native',deviceId:'missing'}));
      check(!started);
      await pipe.start({kind:'native',deviceId:'B'});
      check(started==='B');
      const received=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('no tower frame')),4000);
        pipe.onFrame=f=>{if(f){clearTimeout(timeout);resolve(f)}};
      });
      send({jpeg});
      const towerFrame=await received;
      check(towerFrame.origin==='digital' && pipe.captureNow()===towerFrame);
      state({state:'lost',reason:'disconnected'});
      check(pipe.captureNow()===null && !pipe.ring.items.length);
      await rejects(pipe.finish(towerFrame));
      pipe.stop();
      capture.switchCase('other');
      await rejects(capture.finish(fr));
      const report=M.reportModel(c),pdf=window.ENDOREPORT_PDF;
      report.figures=[{photoId:'P1',n:1}];
      await rejects(Promise.resolve().then(()=>pdf.build({report,images:{}})));
      const doc=pdf.build({report,images:{P1:{bytes:data,w:image.width,h:image.height}}});
      check(pdf.bytesOf(doc).byteLength>1000);
      await S.createCase(c);
      c.photos=[{caseId:c.id,storeKey:'synthetic',id:'P1'}];
      const stale=structuredClone(c);
      c.status='signed';c.revision++;
      await rejects(S.saveCase(c));
      await S.putBlob(c.id,'synthetic',data,'jpeg');
      await S.saveCase(c);
      await rejects(S.saveCase(stale));
      await rejects(S.deleteBlob(c.id,'synthetic'));
      await rejects(S.putBlob(c.id,'synthetic',data,'jpeg'));
      const original=await S.loadCase(c.id);
      const failed=M.amend(original,{name:'Tester'},'rollback');
      await S.putBlob(c.id,failed.id+'-0',data,'jpeg');
      await rejects(S.createAmendment(original,failed));
      check(!await S.loadCase(failed.id));
      const next=M.amend(original,{name:'Tester'},'correction');
      await S.createAmendment(original,next);
      S.forget();
      const draft=await S.loadCase(next.id);
      check(draft.photos[0].storeKey!=='synthetic');
      check((await S.getBlob(next.id,draft.photos[0].storeKey)).join()===data.join());
      check(!await S.getBlob(next.id,'synthetic'));
      await S.deleteCase(next.id,'test');
      check((await S.getBlob(c.id,'synthetic')).join()===data.join());
      check(JSON.stringify(original)===JSON.stringify(await S.loadCase(c.id)));
    },jpeg);
    console.log('Tower selection and disconnect, signed original, stale save, collision rollback, independent photo copy and deletion passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
