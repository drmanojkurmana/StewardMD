/* Calculators search typing must update in place (owner video 2026-12-20): page-motion's
 * inner-swap push mistook each keystroke repaint (Me -> Med, first result changes) for a
 * screen swap, sliding the new results grid in over a ghost of the old one, glass card
 * edge showing as a black bar between them. Typing repaints and same-class list repaints
 * are now excluded in page-motion.js. This harness types Me -> Med -> Meda, clears, then
 * opens CrCl (its own mcPush transition must survive), sampling DURING each update.
 * USAGE: node test/run-calc-search-motion-ui.mjs   (SHOTS=<dir> SHOT_PREFIX=calc-search-fix for screenshots) */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
const repo = new URL('../', import.meta.url).pathname;
const OUT = process.env.SHOTS ? process.env.SHOTS.replace(/\/?$/,'/') : '/tmp/calc-search-shots/';
const CHROME = process.env.CHROME || '/opt/pw-browsers/chromium';
const PORT = 9131 + (process.pid % 400), CDP = 9531 + (process.pid % 400), USER_DIR = `/tmp/calc-search-chrome-${process.pid}`;
const MODE = 'check';
const PREFIX = process.env.SHOT_PREFIX || '';
const TYPES = { '.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.gz':'application/gzip' };
const server = http.createServer((req,res)=>{
  const p = decodeURIComponent(new URL(req.url,'http://x').pathname);
  if (p.startsWith('/api/')) { res.writeHead(404,{'content-type':'application/json'}); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p==='/'?'/index.html':p).replace(/^(\.\.[/\\])+/,'' ));
  readFile(fp,(err,data)=>{ if(err){res.writeHead(404);res.end('404');return;}
    res.writeHead(200,{'content-type':TYPES[extname(fp)]||'application/octet-stream','content-length':data.length}); res.end(data); });
}).listen(PORT);
try { rmSync(USER_DIR,{recursive:true,force:true}); } catch {}
const chrome = spawn(CHROME,['--headless=new','--no-sandbox',`--remote-debugging-port=${CDP}`,`--user-data-dir=${USER_DIR}`,'--no-first-run','--no-default-browser-check','--disable-dev-shm-usage','--mute-audio'],{stdio:['ignore','ignore','pipe']});
let chromeErr=''; chrome.stderr.on('data',d=>{chromeErr+=d;});
let ws,sid,msgId=0; const pending=new Map();
const call=(method,params={})=>new Promise(r=>{const id=++msgId;pending.set(id,r);ws.send(JSON.stringify({id,method,params,sessionId:sid}));});
const ev=async(expr)=>{const r=await call('Runtime.evaluate',{expression:`(() => { try { return (${expr}); } catch(e){ return {__e:String(e&&e.message||e)}; } })()`,returnByValue:true,awaitPromise:true});
  if(r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,500));
  const v=r.result?.result?.value; if(v&&typeof v==='object'&&v.__e) throw new Error(v.__e); return v;};
const until=async(expr,ms=40000)=>{for(let t=0;t<ms;t+=250){try{if(await ev(expr))return true;}catch{} await sleep(250);}return false;};
async function shot(name){ if(!PREFIX) return; await mkdir(OUT,{recursive:true});
  const r=await call('Page.captureScreenshot',{format:'png'});
  if(r.result?.data) await writeFile(join(OUT,`${PREFIX}-${name}.png`),Buffer.from(r.result.data,'base64')); }
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c&&MODE==='check')fails++;};

// State of the results region right now: ghost copies, running transform animations on the
// list/grid, horizontal offset of the first card, counts, focus.
const STATE = `(() => {
  var list=document.getElementById('mcList'), grid=list&&list.querySelector('.mc-grid');
  var ghosts=[].slice.call(document.querySelectorAll('[data-pm-ghost]'));
  var anims=[];
  [list,grid].forEach(function(el){ if(el) el.getAnimations().forEach(function(a){
    var k=a.effect.getKeyframes(); anims.push({el:el.className,from:(k[0]&&k[0].transform)||'',play:a.playState}); }); });
  var si=document.getElementById('mcSearch'), wrap=si&&si.closest('.smd-search-wrap');
  var cx=wrap&&wrap.querySelector('.smd-search-clear'), ccs=cx&&getComputedStyle(cx);
  var cbefore=cx&&getComputedStyle(cx,'::before'), cxr=cx&&cx.getBoundingClientRect();
  var clearX=cx?{bg:ccs.backgroundColor,beforeContent:cbefore.content,beforeBg:cbefore.backgroundColor,
    w:Math.round(cxr.width),h:Math.round(cxr.height),opacity:ccs.opacity,color:ccs.color,
    label:cx.getAttribute('aria-label'),text:cx.textContent}:null;
  var field=si&&(si.closest('.mc-sbox')||wrap), fr=field&&field.getBoundingClientRect();
  var fcs=field&&getComputedStyle(field);
  var svg=field&&field.querySelector('svg'), sr=svg&&svg.getBoundingClientRect();
  var bb=null; try{ bb=svg&&svg.getBBox(); }catch(e){}
  var iconCx=(sr&&bb)?sr.left+(bb.x+bb.width/2)/24*sr.width:null;
  var iconCy=(sr&&bb)?sr.top+(bb.y+bb.height/2)/24*sr.height:null;
  var xr=null; if(cx&&cx.firstChild){ var rg=document.createRange(); rg.selectNodeContents(cx); xr=rg.getBoundingClientRect(); }
  var xCx=xr?xr.left+xr.width/2:null, xCy=xr?xr.top+xr.height/2:null;
  var bl=fcs?parseFloat(fcs.borderLeftWidth)||0:0, brd=fcs?parseFloat(fcs.borderRightWidth)||0:0;
  var ir=si&&si.getBoundingClientRect(), ics=si&&getComputedStyle(si);
  var geom=fr?{fieldL:+fr.left.toFixed(2),fieldR:+fr.right.toFixed(2),fieldW:+fr.width.toFixed(2),
    iconCx:iconCx&&+iconCx.toFixed(2),xCx:xCx&&+xCx.toFixed(2),
    leftInset:iconCx&&+(iconCx-(fr.left+bl)).toFixed(2),
    rightInset:xCx&&+((fr.right-brd)-xCx).toFixed(2),
    iconCyOff:iconCy&&+(iconCy-(fr.top+fr.height/2)).toFixed(2),
    xCyOff:xCy&&+(xCy-(fr.top+fr.height/2)).toFixed(2),
    inputCyOff:ir&&+((ir.top+ir.height/2)-(fr.top+fr.height/2)).toFixed(2),
    xGlyphW:xr&&+xr.width.toFixed(2),xBtnL:cxr&&+cxr.left.toFixed(2),xBtnR:cxr&&+cxr.right.toFixed(2),
    inputR:ir&&+ir.right.toFixed(2),padR:ics&&parseFloat(ics.paddingRight),
    textRightEdge:ir&&ics?+(ir.right-(parseFloat(ics.paddingRight)||0)).toFixed(2):null,
    xGlyphL:xr&&+xr.left.toFixed(2)}:null;
  var card=list&&list.querySelector('.mc-card'), cr=card&&card.getBoundingClientRect();
  var gr=grid&&grid.getBoundingClientRect();
  return { ghosts:ghosts.length, ghostText:ghosts.map(function(g){return g.textContent.replace(/\\s+/g,' ').slice(0,40);}),
    anims:anims, gridLeft:gr?Math.round(gr.left):null, cardLeft:cr?Math.round(cr.left):null,
    header:(list&&list.querySelector('.mc-grp-h')||{}).textContent||'',
    cards:list?list.querySelectorAll('.mc-card').length:0,
    empty:!!(list&&list.querySelector('.mc-empty')),
    lists:document.querySelectorAll('#mcList').length,
    focus:document.activeElement&&document.activeElement.id, clearX:clearX, geom:geom,
    cats:document.getElementById('mcCats').style.display,
    gridShadow:grid?getComputedStyle(grid).boxShadow:'', gridBorder:grid?getComputedStyle(grid).borderLeftWidth+' '+getComputedStyle(grid).borderLeftColor:'',
    ghostStyle:ghosts.map(function(g){var cs=getComputedStyle(g);return {bg:cs.backgroundColor,shadow:cs.boxShadow,clip:cs.clipPath,rect:Math.round(g.getBoundingClientRect().left)+','+Math.round(g.getBoundingClientRect().width)};}) };
})()`;
const type = async (val) => ev(`(() => { var si=document.getElementById('mcSearch'); si.focus(); si.value=${JSON.stringify(val)}; si.dispatchEvent(new Event('input',{bubbles:true})); return si.value; })()`);

try {
  let ver; for(let i=0;i<80;i++){ try{ ver=await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; }catch{ await sleep(250);} }
  if(!ver) throw new Error('chrome did not start: '+chromeErr.slice(-400));
  ws=new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  ws.onmessage=(e)=>{const m=JSON.parse(e.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}};
  const {result:{targetId}}=await call('Target.createTarget',{url:'about:blank'});
  const {result:{sessionId}}=await call('Target.attachToTarget',{targetId,flatten:true}); sid=sessionId;
  await call('Runtime.enable'); await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await call('Page.navigate',{url:`http://localhost:${PORT}/`});
  ok(await until(`!!(window.MEDCALC && MEDCALC.openList && window.SMD_MOTION)`),'app boots, MEDCALC + SMD_MOTION present');
  await sleep(3400); // page-motion ignores swaps in first 2.5s; wait past it like a real session
  await ev(`(() => { ["introPoster","splash","accountGate","introOverlay","smdBootSplash","harrisonQuotePopup"].forEach(function(k){var e=document.getElementById(k); if(e)e.remove();}); MEDCALC.openList(); return 1; })()`);
  await sleep(900); // overlay entrance settles
  await ev(`(() => { document.getAnimations().forEach(function(a){try{a.finish();}catch(e){}}); return 1; })()`);
  await sleep(150);

  // Type Me -> Med -> Meda, sampling DURING each update (60ms after input).
  for (const [val,label] of [['Me','me'],['Med','med'],['Meda','meda']]) {
    await type(val);
    await sleep(60);
    const s=await ev(STATE);
    console.log(`[${val} @60ms]`, JSON.stringify(s));
    if (label==='med') { await shot('plainx-light-v3');
      ok(s.clearX&&/rgba\(0, 0, 0, 0\)|transparent/.test(s.clearX.bg), `Med: clear X background transparent (${s.clearX&&s.clearX.bg})`);
      ok(s.clearX&&(s.clearX.beforeContent==='none'||/rgba\(0, 0, 0, 0\)|transparent/.test(s.clearX.beforeBg)),
        `Med: clear X has no disc ::before (content=${s.clearX&&s.clearX.beforeContent} bg=${s.clearX&&s.clearX.beforeBg})`);
      ok(s.clearX&&s.clearX.w>=44&&s.clearX.h>=44, `Med: clear X tap target ${s.clearX&&s.clearX.w}x${s.clearX&&s.clearX.h}`);
      ok(s.clearX&&s.clearX.label==='Clear search', 'Med: clear X aria-label unchanged');
      console.log('[Med geom]', JSON.stringify(s.geom));
      ok(s.geom&&Math.abs(s.geom.leftInset-s.geom.rightInset)<=1,
        `Med: X symmetric with search icon, left inset ${s.geom&&s.geom.leftInset}px vs right inset ${s.geom&&s.geom.rightInset}px (rendered)`);
      ok(s.geom&&Math.abs(s.geom.xCyOff-s.geom.iconCyOff)<=1&&Math.abs(s.geom.xCyOff)<=1.5,
        `Med: X vertically centred with icon/field, xCyOff ${s.geom&&s.geom.xCyOff} iconCyOff ${s.geom&&s.geom.iconCyOff}`);
      await ev(`(() => { document.body.classList.add('dark','v3-dark'); return 1; })()`);
      await sleep(350); await shot('plainx-dark-v3');
      const dx=await ev(STATE);
      console.log('[Med dark clearX]', JSON.stringify(dx.clearX));
      ok(dx.clearX&&/rgba\(0, 0, 0, 0\)|transparent/.test(dx.clearX.bg), 'Med dark: clear X background transparent');
      await ev(`(() => { document.body.classList.remove('dark','v3-dark'); return 1; })()`);
      await sleep(350); }
    if (label==='meda') await shot('nomatch-v1');
    ok(s.ghosts===0, `${val}: no ghost copy of previous results`);
    ok(s.anims.length===0, `${val}: no transform animation on results list/grid`);
    ok(s.lists===1, `${val}: single results list in DOM`);
    ok(s.focus==='mcSearch', `${val}: focus stays in search field`);
    if (val==='Med') { ok(/36/.test(s.header)&&s.cards===36, `Med: count correct (${s.header.trim()} / ${s.cards} cards)`);
      ok(s.gridLeft!==null&&s.gridLeft<=20, `Med: grid in place, left=${s.gridLeft} (no slide offset)`); }
    if (val==='Meda') ok(s.empty===true, 'Meda: no-match empty state shown, no overlap');
    await sleep(700);
  }
  // Clear search: browse view back, in place.
  await type('');
  await sleep(60);
  const c=await ev(STATE);
  console.log('[clear @60ms]', JSON.stringify(c));
  ok(c.ghosts===0&&c.anims.length===0,'clear: no ghost, no slide');
  ok(c.cats!=='none','clear: category chips back');
  await sleep(700);
  await shot('cleared-v1');

  // Long query text must never run under the X glyph.
  await type('medical research council grading scale');
  await sleep(60);
  const lq=await ev(STATE);
  console.log('[long query @60ms] geom', JSON.stringify(lq.geom));
  ok(lq.ghosts===0&&lq.anims.length===0,'long query: no ghost, no slide');
  ok(lq.geom&&lq.geom.textRightEdge<=lq.geom.xGlyphL-4,
    `long query: text edge ${lq.geom&&lq.geom.textRightEdge} clears X glyph left ${lq.geom&&lq.geom.xGlyphL}`);
  await sleep(500);

  // Clear / collapse / Esc behaviour intact.
  const cxClick=await ev(`(() => { var si=document.getElementById('mcSearch');
    var cx=si.closest('.smd-search-wrap').querySelector('.smd-search-clear'); cx.click();
    return {value:si.value, focus:document.activeElement&&document.activeElement.id}; })()`);
  console.log('[X click clears]', JSON.stringify(cxClick));
  ok(cxClick.value===''&&cxClick.focus==='mcSearch','X click clears query, focus back in field');
  // Plain X is shared: every other enhanced search field gets the same transparent X.
  const other=await ev(`(() => { var all=[].slice.call(document.querySelectorAll('.smd-search-clear'));
    var others=all.filter(function(b){ var w=b.closest('.smd-search-wrap'); var i=w&&w.querySelector('input');
      return i&&i.id!=='mcSearch'; });
    var b=others[0], cs=b&&getComputedStyle(b), before=b&&getComputedStyle(b,'::before');
    var inp=b&&b.closest('.smd-search-wrap').querySelector('input');
    var ir2=inp&&inp.getBoundingClientRect(), br2=b&&b.getBoundingClientRect();
    var xr2=null; if(b&&b.firstChild){ var rg2=document.createRange(); rg2.selectNodeContents(b); xr2=rg2.getBoundingClientRect(); }
    var host=inp&&(inp.closest('label,.sp-input-wrap')||inp.parentElement);
    var svg2=host&&host.querySelector('svg,.sp-icon'), sr2=svg2&&svg2.getBoundingClientRect();
    var bb2=null; try{ bb2=svg2&&svg2.getBBox&&svg2.getBBox(); }catch(e){}
    var field2=(svg2&&host)?host:inp, fr2=field2&&field2.getBoundingClientRect();
    var fcs2=field2&&getComputedStyle(field2);
    var iconCx2=sr2?(bb2?sr2.left+(bb2.x+bb2.width/2)/24*sr2.width:sr2.left+sr2.width/2):null;
    return {total:all.length, others:others.length, id:inp&&(inp.id||inp.getAttribute('aria-label')||inp.placeholder),
      bg:cs&&cs.backgroundColor, beforeContent:before&&before.content,
      targetW:br2&&Math.round(br2.width),
      xRightInset:(fr2&&xr2)?+((fr2.right-(parseFloat(fcs2.borderRightWidth)||0))-(xr2.left+xr2.width/2)).toFixed(2):null,
      iconLeftInset:(fr2&&iconCx2)?+(iconCx2-(fr2.left+(parseFloat(fcs2.borderLeftWidth)||0))).toFixed(2):null,
      fieldW:fr2&&Math.round(fr2.width)}; })()`);
  console.log('[other search fields]', JSON.stringify(other));
  ok(other.others>0&&/rgba\(0, 0, 0, 0\)|transparent/.test(other.bg)&&other.beforeContent==='none',
    `plain X shared: ${other.others} other search fields, e.g. ${other.id}`);
  if (other.iconLeftInset!==null&&other.xRightInset!==null)
    ok(Math.abs(other.iconLeftInset-other.xRightInset)<=1.5,
      `other field ${other.id}: X symmetric, icon left inset ${other.iconLeftInset}px vs X right inset ${other.xRightInset}px`);

  // Opening a calculator still transitions (mcPush), and no black edge ghost is left.
  await type('CrCl'); await sleep(500);
  const opened=await ev(`(() => { var b=document.querySelector('#mcList [data-open]'); if(!b) return 'no-row'; b.click(); return b.getAttribute('data-open'); })()`);
  await sleep(80);
  const cv=await ev(`(() => { var v=document.getElementById('mcCalcView'); var r=v.getBoundingClientRect();
    return {hidden:v.hidden, cls:v.className, left:Math.round(r.left), title:(v.querySelector('h2')||{}).textContent||'',
      anims:v.getAnimations().map(function(a){return a.animationName||a.id||'waapi';}),
      ghosts:document.querySelectorAll('[data-pm-ghost]').length}; })()`);
  console.log('[open CrCl @80ms]', opened, JSON.stringify(cv));
  await shot('open-crcl-v1');
  ok(cv.hidden===false&&/CrCl/.test(cv.title),'opening calculator shows its screen');
  await sleep(600);
  const settled=await ev(`(() => { var v=document.getElementById('mcCalcView'); var r=v.getBoundingClientRect();
    return {left:Math.round(r.left), ghosts:document.querySelectorAll('[data-pm-ghost]').length}; })()`);
  console.log('[open settled]', JSON.stringify(settled)); await shot('open-crcl-settled-v1');
  ok(settled.left===0&&settled.ghosts===0,'calculator screen settled flush, no ghost left');
  await ev(`(() => { MEDCALC.openList(); return 1; })()`); await sleep(700);
  await type('Med'); await sleep(400);
  const cxClear2=await ev(`(() => { var si=document.getElementById('mcSearch');
    si.closest('.smd-search-wrap').querySelector('.smd-search-clear').click();
    return {value:si.value, focus:document.activeElement&&document.activeElement.id}; })()`);
  ok(cxClear2.value===''&&cxClear2.focus==='mcSearch','reopened: X click clears, focus in field');
  await sleep(300);
  const cxCollapse=await ev(`(() => { var si=document.getElementById('mcSearch');
    var wrap=si.closest('.smd-search-wrap');
    wrap.querySelector('.smd-search-clear').click();
    return {value:si.value, open:wrap.classList.contains('smd-search-open'),
      focus:document.activeElement&&document.activeElement.id}; })()`);
  console.log('[X click again collapses]', JSON.stringify(cxCollapse));
  ok(cxCollapse.value===''&&cxCollapse.open===false&&cxCollapse.focus!=='mcSearch',
    'X click on empty collapses (wrap closed, blurred)');
  await type('Med'); await sleep(400);
  const esc=await ev(`(() => { var si=document.getElementById('mcSearch');
    si.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    var wrap=si.closest('.smd-search-wrap');
    return {value:si.value, open:wrap.classList.contains('smd-search-open'),
      focus:document.activeElement&&document.activeElement.id}; })()`);
  console.log('[Esc collapses]', JSON.stringify(esc));
  ok(esc.value===''&&esc.open===false&&esc.focus!=='mcSearch','Esc clears and collapses');
  await sleep(400);


  console.log(fails===0?'\nALL GREEN':'\n'+fails+' FAILED');
} catch(e){ console.error('HARNESS ERROR:',e.message); fails++; }
finally { try{ws&&ws.close();}catch{} chrome.kill(); server.close(); try{rmSync(USER_DIR,{recursive:true,force:true});}catch{} process.exit(MODE==='check'&&fails?1:0); }
