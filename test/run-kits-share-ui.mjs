// Real-browser test of wave 2 (kits-share.js) end to end: the full app in headless Chrome at 390px
// against a local server that runs the REAL /api/kits handlers (functions/_kits_share.js) over an
// in-memory Firestore (test/helpers/kits-share-world.mjs). Two verified doctors, Dr Asha (uA, owner
// of City Hospital) and Dr Bala (uB), take turns: the Bearer token is simply the uid here.
//   referral from the OPD consult -> Bala's inbox -> accept with a reply -> Asha sees it
//   handover -> read-back required -> acknowledged
//   case room from a kit (de-identified) -> invite -> reply
//   the hospital's version of a kit: publish, shown inside the kit, its order set queues tests
//   the patient's kit history: save a visit, show the antenatal card
//   review desk: send decisions to StewardMD
//   flag off: no Colleagues card, no Send buttons
//   node test/run-kits-share-ui.mjs      (CHROME=/path/to/chrome to override the browser)
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ENV, CLAIMS, world } from './helpers/kits-share-world.mjs';
const K = await import('../functions/_kits_share.js');
const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
const PORT = 9073, CDP = 9473;
const W = world();
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
let now = Date.now();
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
  if (p.startsWith('/api/kits/')) {
    let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', async () => {
      const uid = String(req.headers.authorization || '').replace(/^Bearer\s+/, '');
      const send = (st, b) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
      const route = p.slice('/api/kits/'.length);
      if (!CLAIMS[uid]) return send(401, { error: 'auth_required' });
      const h = K.ROUTES[req.method + ' ' + route];
      if (!h) return send(404, { error: 'not_found' });
      let body = {}; if (req.method === 'POST') { try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: 'bad_json' }); } } else url.searchParams.forEach((v, k) => { body[k] = v; });
      try { now += 1000; const r = await h({ env: ENV, uid, claims: Object.assign({ sub: uid }, CLAIMS[uid]), deps: W.deps, now, waitUntil: null }, body); send(r.status, r.body); }
      catch (e) { send(500, { error: 'server_error', m: String(e.message) }); }
    });
    return;
  }
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => { if (err) { res.writeHead(404); res.end('404'); return; } res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' }); res.end(data); });
}).listen(PORT);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/kxshare-chrome-${process.pid}`, '--no-first-run', '--disable-gpu'], { stdio: 'ignore' });
let ws, sid, id = 0, failures = 0; const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => { const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails)); return r.result?.result?.value; };
const ok = (pass, label) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { if (await ev(expr)) return true; await sleep(100); } return false; };
const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
const setVal = (sel, v) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;if(el.type==='checkbox')el.checked=!!${JSON.stringify(v)};else el.value=${JSON.stringify(v)};el.dispatchEvent(new Event(el.tagName==='SELECT'||el.type==='checkbox'?'change':'input',{bubbles:true}));return true})()`);
const armToasts = () => ev(`window.__toasts=[];if(!window.toast||!window.toast.__rec){const t0=window.toast;const f=function(m){window.__toasts.push(String(m));try{return t0&&t0.apply(this,arguments)}catch(e){}};f.__rec=1;window.toast=f;}1`);
const toastHas = (re) => until(`window.__toasts.some(t=>${re}.test(t))`);
const as = (uid) => ev(`window.SMD_IDTOKEN=function(){return ${JSON.stringify(uid)}};1`);
const topIs = (sel) => ev(`(()=>{const e=document.elementFromPoint(innerWidth/2,innerHeight/2);return !!(e&&e.closest(${JSON.stringify(sel)}))})()`);
// Sheets slide in over 300 ms (a Web Animation): check a sheet that has just opened once it has settled.
const topSoon = (sel) => until(`(()=>{const e=document.elementFromPoint(innerWidth/2,innerHeight/2);return !!(e&&e.closest(${JSON.stringify(sel)}))})()`, 3000);
const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
async function shot(name) { await sleep(250); await mkdir('/tmp/stewardmd-kxshare', { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); await writeFile(`/tmp/stewardmd-kxshare/${name}.png`, Buffer.from(r.result.data, 'base64')); }
const pickKit = async (root, kid) => { if (!await ev(`!!document.querySelector('${root} .kit-chips [data-kit-act="kit:${kid}"]')`)) { await click(`${root} [data-kit-act="picker"]`); await until(`!!document.querySelector('${root} [data-kit-picker] [data-kit-act="kit:${kid}"]')`); } await click(`${root} [data-kit-act="kit:${kid}"]`); return until(`document.querySelector('${root} .kit-chip.on')?.dataset.kitAct==='kit:${kid}'`); };
const R = '#smdOpdEmr';
try {
  // City Hospital (org1, owned by Asha) already has version 1 of the O&G kit.
  await K.unitPublish({ env: ENV, uid: 'uA', claims: Object.assign({ sub: 'uA' }, CLAIMS.uA), deps: W.deps, now: now++ }, { orgId: 'org1', kitId: 'obgyn', reason: 'seed',
    content: { notes: 'PPH trolley is in labour room 2.', contacts: ['On-call obstetrician: ext 2345'], investigations: [{ label: 'Hb (lab code H1)' }], orderSets: [{ label: 'City pre-eclampsia panel', tests: ['CBC', 'LFT', 'Urine protein creatinine ratio'] }] } });

  let version; for (let i = 0; i < 60; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(version.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call('Target.createTarget', { url: 'about:blank' }); sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Page.navigate', { url: `http://localhost:${PORT}/` });
  ok(await until('!!(window.SMD_SHARE&&window.SMD_KITS&&window.OPDEMR&&window.SMD_DOCS&&window.SMD_REVIEW)', 25000), 'app loaded with kits sharing');
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());document.body.classList.remove('dark');1`);
  ok(await ev('SMD_SHARE.on()'), 'sharing is on by default (no flag set)');
  // Home starts with a role starter set (tool-groups.js, 2026-10-13); Colleagues is always in All tools.
  ok(await until(`SMD_HOME_TOOLS().some(t=>t.act==='kxinbox')`, 8000), 'the Colleagues tool is available by default (All tools)');
  await as('uA');

  /* ---- the hospital's version inside the kit, kit history ---- */
  await ev(`OPDEMR.openProfile({patientId:'MR-KX-1',name:'Lakshmi Devi',age:'28',sex:'Female',noStore:true});1`);
  await until(`!!document.querySelector('${R}.on [data-oe-act="tab:kit"]')`);
  await click(`${R} [data-oe-act="tab:kit"]`);
  await pickKit(R, 'obgyn');
  ok(await until(`/City Hospital/.test(document.querySelector('${R} [data-kit-unit="obgyn"]')?.textContent||'')&&/PPH trolley is in labour room 2/.test(document.querySelector('${R} [data-kit-unit="obgyn"]').textContent)`), "the kit shows City Hospital's version: notes, contacts, tests");
  ok(await ev(`/Edit City Hospital's version/.test(document.querySelector('${R} [data-kit-unit="obgyn"]').textContent)`), 'the hospital owner can edit it');
  await armToasts(); await click(`${R} [data-kit-act="unitos:0:0"]`);
  ok(await until(`OPDEMR._state().tab==='inv'&&['CBC','LFT'].every(t=>(OPDEMR._state().dictatedInv||[]).includes(t))`), "the hospital's order set queues its tests on the Investigations tab");
  await click(`${R} [data-oe-act="tab:kit"]`); await until(`!!document.querySelector('${R} .kit')`);
  await setVal(`${R} [data-kit-f="f:gravida"]`, '2'); await setVal(`${R} [data-kit-f="f:living"]`, '1');
  await armToasts(); await click(`${R} [data-kit-act="histsave"]`);
  ok(await toastHas(/Saved to the patient's kit history \(1 visit\)/), 'a visit is saved to the patient kit history');
  await click(`${R} [data-kit-act="histshow"]`);
  ok(await until(`/Gravida/.test(document.querySelector('${R} [data-kit-hist]')?.textContent||'')&&(()=>{const c=[...document.querySelectorAll('${R} [data-kit-hist] tbody td')].map(td=>td.textContent);return c.includes('2')&&c.includes('1')})()`), 'the antenatal card shows the saved visit: gravida 2, living 1');
  ok(await ev(`[...document.querySelectorAll('${R} [data-kit-act="histshow"]')].some(b=>/Antenatal card/.test(b.textContent))`), 'O&G calls it the antenatal card');
  const stored = JSON.stringify([...W.docs.entries()].filter(([k]) => k.startsWith('kx_hist/')));
  ok(!/MR-KX-1|Lakshmi/.test(stored), 'the server stored neither the record number nor the name in the clear');
  await ev(`document.querySelector('${R} .oe-canvas').scrollTop=0`); await shot('kit-share-card');

  /* ---- referral from Documents ---- */
  await click(`${R} [data-kit-act="docs"]`); await until(`document.querySelector('#smdDocs.on')`);
  await click('#smdDocs [data-dl-act="type:referral"]'); await until(`!!document.querySelector('#smdDocs [data-dl-f="reason"]')`);
  await setVal('#smdDocs [data-dl-f="reason"]', 'Severe pre-eclampsia at 34 weeks, BP 170/112'); await setVal('#smdDocs [data-dl-f="question"]', 'Please admit and plan delivery');
  await setVal('#smdDocs [data-dl-f="urgency"]', 'Urgent (within 24 hours)');
  await click('#smdDocs [data-dl-act="kxsend"]');
  ok(await until(`document.querySelector('#smdShare.on')`) && await topSoon('#smdShare'), 'Send to a colleague opens above Documents');
  ok(/Lakshmi Devi/.test(await text('#smdShare')) && /Gravida: 2/.test(await text('#smdShare')), 'the compose view shows the patient and the kit summary it will send');
  await setVal('#sh_to', 'SMD-BBB222'); await armToasts(); await click('#smdShare [data-sh-act="send"]');
  ok(await toastHas(/Confirm the patient agreed/), 'consent must be confirmed');
  await setVal('#sh_consent', true); await click('#smdShare [data-sh-act="send"]');
  ok(await toastHas(/^Referral sent\.$/) && await until(`/To Dr Bala/.test(document.querySelector('#smdShare').textContent)`), 'sent, and listed under Sent');
  ok(W.pushes.some((p) => p.uid === 'uB' && /sent you a referral/.test(p.msg.body)), 'Bala gets a fixed-text push');
  // SMD-08: after sending, a WhatsApp nudge is offered; it carries NO patient details.
  await ev(`window.__opened=[];window.open=function(u){window.__opened.push(String(u));return {}};1`);
  ok(await until(`!!document.querySelector('#smdShare [data-sh-act="wa-nudge"]')`), 'SMD-08 after a referral, "Tell them on WhatsApp" is offered');
  await click('#smdShare [data-sh-act="wa-nudge"]');
  const nudge = await ev(`decodeURIComponent((window.__opened[0]||'').split('text=')[1]||'')`);
  ok(/^https:\/\/wa\.me\/\?text=/.test(await ev(`window.__opened[0]||''`)) && /sent you a referral on StewardMD/.test(nudge), 'SMD-08 the nudge opens WhatsApp with a fixed message: ' + nudge);
  ok(!/Lakshmi|MR-KX|Gravida|pre-eclampsia/i.test(nudge), 'SMD-08 no patient detail goes to WhatsApp');
  await shot('share-sent');
  await click('#smdShare [data-sh-act="close"]'); await click('#smdDocs [data-dl-act="close"]');

  /* ---- Bala: inbox, accept ---- */
  await ev(`OPDEMR.close();1`); await as('uB');
  await ev(`window.SMD_STEWARD_ID={my:function(){return 'SMD-BBB222'},ensure:function(d,cb){cb&&cb('SMD-BBB222')}};1`);
  await ev(`SMD_SHARE.openInbox('in');1`);
  ok(await until(`/Referral: Urgent \\(within 24 hours\\)/.test(document.querySelector('#smdShare')?.textContent||'')&&/Dr Asha/.test(document.querySelector('#smdShare').textContent)`), "Bala's inbox lists the urgent referral from Dr Asha");
  ok(/Your StewardMD ID\s*SMD-BBB222/.test(await text('#smdShare')), 'the inbox shows your own StewardMD ID to give to colleagues');
  ok(await ev(`/^Received\\s*1$/.test(document.querySelector('#smdShare [data-sh-act="tab:in"]').textContent.trim())`), 'the Received tab counts the unread referral');
  ok(await ev(`!!document.querySelector('#smdShare .rv-row.fresh .sh-dot')`), 'the unread referral is marked new');
  ok(await ev(`(()=>{const r=document.querySelector('#smdShare [data-sh-act="close"] .kit-ic').getBoundingClientRect();return r.width>=24})()`), 'the close icon is full size');
  await shot('share-home');
  await armToasts(); await click('#smdShare [data-sh-act="copyid"]');
  ok(await toastHas(/SMD-BBB222/), 'your ID can be copied');
  await ev(`window.__opened=[];window.open=function(u){window.__opened.push(String(u));return {}};1`);
  await click('#smdShare [data-sh-act="wa-invite"]');
  const inv = await ev(`decodeURIComponent((window.__opened[0]||'').split('text=')[1]||'')`);
  ok(/SMD-BBB222/.test(inv) && /https:\/\/stewardmd\.in\/add\/SMD-BBB222/.test(inv) && /^https:\/\/wa\.me\//.test(await ev(`window.__opened[0]||''`)), 'SMD-08 Invite on WhatsApp sends your ID and a one-tap add link: ' + inv);
  await click('#smdShare .rv-row');
  ok(await until(`/Lakshmi Devi/.test(document.querySelector('#smdShare').textContent)&&/Severe pre-eclampsia/.test(document.querySelector('#smdShare').textContent)`), 'opening it shows the letter');
  await setVal('#sh_note', 'Bed ready in the labour ward.'); await click('#smdShare [data-sh-act="st:accepted"]');
  ok(await until(`/Accepted/.test(document.querySelector('#smdShare').textContent)&&/Bed ready in the labour ward/.test(document.querySelector('#smdShare').textContent)`), 'accepted with a reply');
  await shot('share-accepted');
  await click('#smdShare [data-sh-act="inbox"]'); await until(`!!document.querySelector('#smdShare [data-sh-act="tab:in"]')`);
  ok(await until(`/^Received$/.test(document.querySelector('#smdShare [data-sh-act="tab:in"]').textContent.trim())`), 'opened: no longer counted');
  await click('#smdShare [data-sh-act="tab:contacts"]');
  ok(await until(`/Dr Asha/.test(document.querySelector('#smdShare .sh-person')?.textContent||'')`), 'the referral put Dr Asha in Bala\'s contacts');

  /* ---- Bala hands over to Asha; Asha must read back ---- */
  await click('#smdShare [data-sh-act="close"]');
  await ev(`SMD_DOCS.open({type:'handover'});1`); await until(`!!document.querySelector('#smdDocs [data-dl-act="hadd"]')`);
  await setVal('#smdDocs [data-dl-f="unit"]', 'Labour ward'); await click('#smdDocs [data-dl-act="hadd"]');
  await until(`!!document.querySelector('#smdDocs [data-dl-h="0:bed"]')`);
  await setVal('#smdDocs [data-dl-h="0:bed"]', 'LW 3'); await setVal('#smdDocs [data-dl-h="0:summary"]', '34 weeks, severe pre-eclampsia on magnesium'); await setVal('#smdDocs [data-dl-h="0:actions"]', 'BP every 15 min; urine output hourly');
  await click('#smdDocs [data-dl-act="kxsend"]'); await until(`document.querySelector('#smdShare.on')`);
  await setVal('#sh_to', 'Asha@City.example'); await armToasts(); await click('#smdShare [data-sh-act="send"]');
  ok(await toastHas(/Handover sent/), 'handover sent to the receiving doctor by her sign-in email');
  await click('#smdShare [data-sh-act="close"]'); await click('#smdDocs [data-dl-act="close"]');
  await as('uA'); await ev(`SMD_SHARE.openInbox('in');1`);
  await until(`/Handover/.test(document.querySelector('#smdShare').textContent)`);
  await ev(`[...document.querySelectorAll('#smdShare .rv-row')].find(b=>/Handover/.test(b.textContent)).click();1`);
  ok(await until(`/LW 3/.test(document.querySelector('#smdShare').textContent)&&/magnesium/.test(document.querySelector('#smdShare').textContent)`), 'Asha reads the handover');
  await armToasts(); await click('#smdShare [data-sh-act="st:acknowledged"]');
  ok(await toastHas(/Read the plan back/), 'acknowledging needs a read-back');
  await setVal('#sh_note', 'LW 3 on magnesium: BP every 15 min, hourly urine'); await click('#smdShare [data-sh-act="st:acknowledged"]');
  ok(await until(`/Acknowledged/.test(document.querySelector('#smdShare').textContent)`), 'handover acknowledged with the read-back');
  await click('#smdShare [data-sh-act="tab:out"]'); await click('#smdShare [data-sh-act="inbox"]');
  await until(`/Received/.test(document.querySelector('#smdShare').textContent)`); await click('#smdShare [data-sh-act="tab:out"]');
  ok(await until(`/Accepted/.test(document.querySelector('#smdShare').textContent)`), "Asha's sent list shows the referral accepted");

  /* ---- contacts: refer straight from a colleague, add by ID, invite link ---- */
  await click('#smdShare [data-sh-act="tab:contacts"]');
  ok(await until(`/Dr Bala/.test(document.querySelector('#smdShare .sh-person')?.textContent||'')`), "Asha's contacts list Dr Bala (from the referral)");
  await shot('share-contacts');
  await ev(`[...document.querySelectorAll('#smdShare .sh-person')].find(b=>/Dr Bala/.test(b.textContent)).click();1`);
  ok(await until(`!!document.querySelector('#smdShare [data-sh-act="cstart:referral"]')`), 'a contact opens with Refer, Hand over, Ask about a case');
  await click('#smdShare [data-sh-act="cstart:referral"]');
  ok(await until(`document.querySelector('#smdDocs.on')&&!document.querySelector('#smdShare.on')&&!!document.querySelector('#smdDocs [data-dl-f="reason"]')`), 'Refer opens the referral letter');
  ok(await until(`/Send to Dr Bala in StewardMD/.test(document.querySelector('#smdDocs [data-dl-act="kxsend"]')?.textContent||'')`), 'the Send button names the colleague');
  await setVal('#smdDocs [data-dl-f="name"]', 'Meena'); await setVal('#smdDocs [data-dl-f="age"]', '31'); await setVal('#smdDocs [data-dl-f="reason"]', 'Placenta praevia, bleeding');
  await click('#smdDocs [data-dl-act="kxsend"]'); await until(`document.querySelector('#smdShare.on')`);
  ok(/To\s*Dr Bala/.test(await text('#smdShare .sh-to')) && !await ev(`!!document.querySelector('#sh_to')`), 'compose is already addressed: no ID to type');
  await setVal('#sh_consent', true); await armToasts(); await click('#smdShare [data-sh-act="send"]');
  ok(await toastHas(/^Referral sent\.$/), 'sent to the contact');
  const toB = [...W.docs.values()].filter((d) => d.fields.kind === 'referral' && d.fields.toUid === 'uB').length;
  ok(toB === 2, 'the second referral reached Dr Bala');
  await click('#smdShare [data-sh-act="tab:contacts"]'); await until(`!!document.querySelector('#sh_add')`);
  await setVal('#sh_add', 'ccc333'); await armToasts(); await click('#smdShare [data-sh-act="addcontact"]');
  ok(await toastHas(/^Request sent to Dr Chitra\./) && await until(`/Request sent\. You will be contacts once they accept\./.test(document.querySelector('#smdShare [data-sh-req="out"]')?.textContent||''`), 'adding by ID sends a request (prefix optional)');
  ok(await ev(`![...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Chitra/.test(b.textContent))`), 'the requested colleague is not a contact yet');
  ok(await ev(`/Anaesthesia/.test(document.querySelector('#smdShare [data-sh-req="out"]')?.textContent||'')&&/Verified/.test(document.querySelector('#smdShare [data-sh-req="out"]')?.textContent||'')&&!/REG-C-333|Reg\\. No/.test(document.querySelector('#smdShare')?.textContent||'')`), 'the outgoing request shows specialty and Verified, never a registration number');
  await setVal('#sh_add', 'SMD-NOPE00'); await armToasts(); await click('#smdShare [data-sh-act="addcontact"]');
  ok(await toastHas(/No StewardMD doctor has that ID/), 'an unknown ID is refused clearly');
  await click('#smdShare [data-sh-act="close"]'); await click('#smdDocs [data-dl-act="close"]');
  ok(await ev(`SMD_SHARE.openAdd('smd-ccc333')`) && await until(`/Add SMD-CCC333 to your contacts\?/.test(document.querySelector('#smdShare .sh-add-card')?.textContent||'')`), 'an invite link opens "Add this colleague?"');
  await armToasts(); await click('#smdShare [data-sh-act="addpending"]');
  ok(await toastHas(/Dr Chitra already has your request/) && !await ev(`!!document.querySelector('#smdShare .sh-add-card')`), 'asking twice is harmless');
  ok(!await ev(`SMD_SHARE.openAdd('not-an-id')`), 'a malformed invite link is ignored');
  /* ---- Chitra accepts Asha's request: only now are they contacts ---- */
  await as('uC'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`/Requests waiting on you/.test(document.querySelector('#smdShare')?.textContent||'')&&/Dr Asha/.test(document.querySelector('[data-sh-req="in"]')?.textContent||''`), 'Chitra sees the request waiting on her, with no registration number');
  ok(await ev(`/^Contacts\\s*1$/.test(document.querySelector('#smdShare [data-sh-act="tab:contacts"]').textContent.trim())`), 'the Contacts tab counts the waiting request');
  await armToasts(); await click('#smdShare [data-sh-act^="reqaccept:"]');
  ok(await toastHas(/You are now contacts with Dr Asha\./) && await until(`[...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Asha/.test(b.textContent))`), 'accepting makes them contacts');
  await as('uA'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`[...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Chitra/.test(b.textContent))`), 'Asha sees Dr Chitra in her contacts after the accept');
  await click('#smdShare [data-sh-act="tab:contacts"]'); await until(`!!document.querySelector('#smdShare .sh-person')`);
  await click('#smdShare .sh-person'); await until(`!!document.querySelector('#smdShare [data-sh-act="cstart:handover"]')`);
  await click('#smdShare [data-sh-act="cstart:handover"]'); await until(`document.querySelector('#smdDocs.on')`);
  ok(/Send to Dr \w+ in StewardMD/.test(await text('#smdDocs [data-dl-act="kxsend"]')), 'Hand over from a contact names them on the Send button');
  await click('#smdDocs [data-dl-act="close"]');
  ok(await ev(`SMD_SHARE.presetName()===''`), 'closing Documents without sending forgets the colleague');
  await ev(`SMD_SHARE.openInbox('in');1`); await until(`document.querySelector('#smdShare.on')`);
  // native-bridge.js routes the Universal Link to openAdd
  const nb = (await import('node:fs')).readFileSync(new URL('../native-bridge.js', import.meta.url), 'utf8');
  ok(/routeColleagueAdd\(d\.url\)/.test(nb) && /routeColleagueAdd\(r\.url\)/.test(nb), 'warm and cold launches route https://stewardmd.in/add/<ID> to Colleagues');
  await click('#smdShare [data-sh-act="close"]');

  /* ---- case room from a kit, de-identified ---- */
  await ev(`OPDEMR.openProfile({patientId:'MR-KX-2',name:'Ravi Kumar',age:'58',sex:'Male',noStore:true});1`);
  await until(`!!document.querySelector('${R}.on [data-oe-act="tab:kit"]')`); await click(`${R} [data-oe-act="tab:kit"]`);
  await pickKit(R, 'pulmonology');
  await click(`${R} [data-kit-act="askcase"]`); await until(`!!document.querySelector('#smdShare.on #sh_title')`);
  await setVal('#sh_title', 'Recurrent pleural effusion UHID 44812345'); await setVal('#sh_q', 'Tap again or thoracoscopy? Call 9876543210'); await setVal('#sh_inv', 'SMD-BBB222, SMD-NOPE00');
  await armToasts(); await click('#smdShare [data-sh-act="createcase"]');
  ok(await toastHas(/Case room opened\. 1 invited\. Not added: SMD-NOPE00 \(no StewardMD doctor with that ID\)/), 'case room opened; an unknown ID is reported, not silently dropped');
  ok(await until(`/Recurrent pleural effusion/.test(document.querySelector('#smdShare .dl-h')?.textContent||'')`) && !/44812345|9876543210/.test(await text('#smdShare')), 'identifiers are stripped before anyone sees them');
  await as('uB'); await click('#smdShare [data-sh-act="close"]'); await ev(`SMD_SHARE.openInbox('cases');1`);
  await until(`/Recurrent pleural effusion/.test(document.querySelector('#smdShare').textContent)`); await click('#smdShare .rv-row');
  await until(`!!document.querySelector('#sh_reply')`); await setVal('#sh_reply', 'Thoracoscopy, with pleural biopsy.'); await click('#smdShare [data-sh-act="reply"]');
  ok(await until(`/Thoracoscopy, with pleural biopsy/.test(document.querySelector('#smdShare').textContent)&&/Dr Bala/.test(document.querySelector('#smdShare').textContent)`), 'Bala replies in the thread');
  ok(!await ev(`!!document.querySelector('#smdShare [data-sh-act="closecase"]')`), 'only the owner can close or invite');
  await shot('share-case');
  await click('#smdShare [data-sh-act="close"]');
  await as('uA'); await ev(`SMD_SHARE.openInbox('cases');1`);
  ok(await until(`/^Cases\\s*1$/.test(document.querySelector('#smdShare [data-sh-act="tab:cases"]')?.textContent.trim()||'')`), "Bala's reply shows as 1 new case for Asha");
  await click('#smdShare [data-sh-act="tab:contacts"]'); await until(`!!document.querySelector('#smdShare .sh-person')`);
  await ev(`[...document.querySelectorAll('#smdShare .sh-person')].find(b=>/Dr Chitra/.test(b.textContent)).click();1`);
  await until(`!!document.querySelector('#smdShare [data-sh-act="cstart:case"]')`); await click('#smdShare [data-sh-act="cstart:case"]');
  ok(await until(`[...document.querySelectorAll('#smdShare .sh-chip.on')].some(b=>/Dr Chitra/.test(b.textContent))`), 'Ask about a case starts with that colleague already invited');
  await setVal('#sh_title', 'Non-healing ulcer'); await setVal('#sh_q', 'Biopsy now?');
  await ev(`[...document.querySelectorAll('#smdShare .sh-chip')].find(b=>/Dr Bala/.test(b.textContent)).click();1`);
  ok(await ev(`document.querySelector('#sh_title').value==='Non-healing ulcer'&&document.querySelector('#sh_q').value==='Biopsy now?'`), 'picking a contact keeps what was typed');
  await armToasts(); await click('#smdShare [data-sh-act="createcase"]');
  ok(await toastHas(/Case room opened\. 2 invited\./), 'both contacts invited with a tap');
  await click('#smdShare [data-sh-act="close"]');
  await as('uC'); await ev(`SMD_SHARE.openInbox('cases');1`);
  ok(await until(`/^Cases\\s*1$/.test(document.querySelector('#smdShare [data-sh-act="tab:cases"]')?.textContent.trim()||'')&&/Non-healing ulcer/.test(document.querySelector('#smdShare').textContent)`), 'Chitra sees the new case room, counted as new');
  await click('#smdShare [data-sh-act="close"]');

  /* ---- report, block, unblock and decline ---- */
  await as('uA'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`[...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Chitra/.test(b.textContent))`), 'report and block start from contacts');
  await ev(`[...document.querySelectorAll('#smdShare .sh-person')].find(b=>/Dr Chitra/.test(b.textContent)).click();1`);
  ok(await until(`!!document.querySelector('#smdShare [data-sh-act^="reporttarget:"]')`), 'a contact offers Report and Block');
  await click('#smdShare [data-sh-act^="reporttarget:"]');
  ok(await until(`!!document.querySelector('#sh_report_reason')`), 'Report opens a reason box');
  await armToasts(); await click('#smdShare [data-sh-act^="confirmreport:"]');
  ok(await toastHas(/Tell us what happened/), 'a report needs a reason');
  await setVal('#sh_report_reason', 'Sent repeated unwanted case messages.');
  await click('#smdShare [data-sh-act^="confirmreport:"]');
  ok(await toastHas(/Report sent\. Thank you\./), 'the report is sent for owner review');
  const repDoc = [...W.docs.entries()].find(([k]) => k.startsWith('kx_reports/'));
  ok(!!repDoc && repDoc[1].fields.reason === 'Sent repeated unwanted case messages.' && repDoc[1].fields.reportedName === 'Dr Chitra' && !JSON.stringify(repDoc[1].fields).includes('REG-C-333'), 'the stored report has the reason and no registration number');
  await armToasts(); await click('#smdShare [data-sh-act^="blocktarget:"]');
  ok(await until(`/Block Dr Chitra\\?/.test(document.querySelector('#smdShare')?.textContent||''`), 'Block asks first');
  await click('#smdShare [data-sh-act^="confirmblock:"]');
  ok(await toastHas(/Blocked Dr Chitra\./) && await until(`!!document.querySelector('#smdShare [data-sh-act^="unblock:"]')`), 'blocking hides the colleague and offers Unblock');
  ok(await ev(`![...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Chitra/.test(b.textContent))`), 'the blocked colleague is gone from contacts');
  await click('#smdShare [data-sh-act="close"]'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`!!document.querySelector('#smdShare [data-sh-act^="unblock:"]')`), 'after closing and reopening, the Blocked section still offers Unblock');
  await armToasts(); await click('#smdShare [data-sh-act^="unblock:"]');
  ok(await toastHas(/Unblocked Dr Chitra\./) && await until(`!document.querySelector('#smdShare [data-sh-act^="unblock:"]')`), 'unblocking clears the block');
  ok(await ev(`![...document.querySelectorAll('#smdShare .sh-person')].some(b=>/Dr Chitra/.test(b.textContent))`), 'unblock does not restore the contact: a fresh request is needed');
  await setVal('#sh_add', 'SMD-CCC333'); await armToasts(); await click('#smdShare [data-sh-act="addcontact"]');
  ok(await toastHas(/^Request sent to Dr Chitra\./), 'after unblocking, a fresh request can be sent');
  await as('uC'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`!!document.querySelector('#smdShare [data-sh-act^="reqdecline:"]')`), 'the fresh request reaches Chitra');
  await armToasts(); await click('#smdShare [data-sh-act^="reqdecline:"]');
  ok(await toastHas(/Request from Dr Asha declined\./) && await until(`!document.querySelector('#smdShare [data-sh-act^="reqdecline:"]')`), 'declining clears the request');
  await as('uA'); await ev(`SMD_SHARE.openInbox('contacts');1`);
  ok(await until(`!document.querySelector('#smdShare [data-sh-req="out"]')`), 'the declined request leaves the sent list');
  await click('#smdShare [data-sh-act="close"]');

  /* ---- publish version 2 of the hospital's kit ---- */
  await as('uA'); await ev(`OPDEMR.close();SMD_KITS.open({kit:'obgyn'});1`);
  await until(`/Edit City Hospital's version/.test(document.querySelector('#smdKit [data-kit-unit="obgyn"]')?.textContent||'')`);
  await click('#smdKit [data-kit-act="unitedit:0"]');
  ok(await until(`document.querySelector('#smdShare.on #sh_notes')?.value==='PPH trolley is in labour room 2.'`) && await topSoon('#smdShare'), 'the editor opens with the current version');
  await setVal('#sh_notes', 'PPH trolley in labour room 2. Check it every morning.'); await armToasts(); await click('#smdShare [data-sh-act="publish"]');
  ok(await toastHas(/Give the reason for this version/), 'a reason is asked for');
  await setVal('#sh_reason', 'Unit meeting 20 September'); await armToasts(); await click('#smdShare [data-sh-act="publish"]');
  ok(await toastHas(/Version 2 published for City Hospital/), 'version 2 published');
  ok(await until(`/version 2/.test(document.querySelector('#smdKit [data-kit-unit="obgyn"]')?.textContent||'')&&/Check it every morning/.test(document.querySelector('#smdKit [data-kit-unit="obgyn"]').textContent)`), 'the kit shows version 2 at once');
  ok(W.docs.has('kx_unit_ver/org1__obgyn__v1') && W.docs.has('kx_unit_ver/org1__obgyn__v2'), 'version 1 is kept');
  await click('#smdKit [data-kit-act="close"]');

  /* ---- review desk sync ---- */
  await ev(`localStorage.setItem('smd_review_decisions',JSON.stringify({'kit:obgyn':{decision:'approve',comment:'',at:new Date().toISOString()}}));SMD_REVIEW.open();1`);
  await until(`!!document.querySelector('#smdReview [data-rv-act="sync"]')`); await armToasts(); await click('#smdReview [data-rv-act="sync"]');
  ok(await toastHas(/Sent 1 decision to StewardMD/) && W.docs.has('kx_reviews/uA'), 'review decisions reach the server');
  await click('#smdReview [data-rv-act="close"]'); await ev(`localStorage.removeItem('smd_review_decisions');1`);

  /* ---- Home badge, empty states ---- */
  await as('uB'); await ev(`SMD_SHARE.openInbox('in');SMD_SHARE.close();1`);
  ok(await until(`(document.querySelector('[data-act="kxinbox"] .sh-home-badge')||{}).textContent>='1'`, 8000) || !await ev(`!!document.querySelector('[data-act="kxinbox"]')`), 'the Colleagues tile on Home shows the new items');
  ok(await ev(`SMD_SHARE.unread().then(n=>window.__un=n)`) !== undefined && await until(`window.__un>=1`), 'unread() counts new items for Bala');
  await as('uC'); await ev(`SMD_SHARE.openInbox('in');1`);
  ok(await until(`/Nothing received yet/.test(document.querySelector('#smdShare .sh-empty')?.textContent||'')`), 'empty Received explains itself');
  await click('#smdShare [data-sh-act="tab:out"]');
  ok(await until(`!!document.querySelector('#smdShare .sh-empty [data-sh-act="start:referral"]')`), 'empty Sent offers Refer a patient and Hand over');
  await shot('share-empty-sent');
  await click('#smdShare [data-sh-act="start:handover"]');
  ok(await until(`document.querySelector('#smdDocs.on')&&!!document.querySelector('#smdDocs [data-dl-act="hadd"]')`), 'Hand over opens the handover sheet from Colleagues');
  await click('#smdDocs [data-dl-act="close"]');
  await as('uA');

  /* ---- screens: no dashes, no side scroll ---- */
  await ev(`SMD_SHARE.openInbox('in');1`); await until(`document.querySelectorAll('#smdShare .rv-row').length>=1`);
  ok(!/[–—]/.test(await ev(`document.querySelector('#smdShare').innerText`)), 'no em or en dash on the Colleagues sheet');
  ok(!/REG-[ABC]-|Reg\\. No\\./.test(await ev(`document.querySelector('#smdShare').innerText`)), 'no registration number anywhere on the Colleagues sheet');
  ok(await ev(`(()=>{const c=document.querySelector('#smdShare .kit-sheet-body');return c.scrollWidth<=c.clientWidth+1})()`), 'no sideways scroll at 390px');
  for (const tab of ['out', 'cases', 'contacts']) {
    await click(`#smdShare [data-sh-act="tab:${tab}"]`); await sleep(300);
    ok(await ev(`(()=>{const c=document.querySelector('#smdShare .kit-sheet-body');return c.scrollWidth<=c.clientWidth+1})()`) && !/[–—]/.test(await ev(`document.querySelector('#smdShare').innerText`)), `${tab}: no sideways scroll, no dash`);
  }
  ok(await ev(`[...document.querySelectorAll('#smdShare button')].filter(b=>b.offsetParent).every(b=>b.getBoundingClientRect().height>=36)`), 'every button is a comfortable tap target');
  await click('#smdShare [data-sh-act="close"]');

  /* ---- flag off ---- */
  await call('Page.navigate', { url: `http://localhost:${PORT}/?share=0` });
  await until('!!(window.SMD_SHARE&&window.SMD_KITS&&window.OPDEMR)', 25000);
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());SMD_KITS.open({kit:'obgyn'});1`);
  await until(`!!document.querySelector('#smdKit.on .kit-head')`);
  ok(!await ev(`!!document.querySelector('#smdKit .kit-share')`), 'flag off: no Colleagues card in the kit');
  await ev(`SMD_KITS.close();SMD_DOCS.open({type:'referral'});1`); await until(`!!document.querySelector('#smdDocs [data-dl-act="print"]')`);
  ok(!await ev(`!!document.querySelector('#smdDocs [data-dl-act="kxsend"]')`), 'flag off: no Send button on the referral letter');
} catch (e) { console.error(e); failures++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); server.close(); }
console.log(failures ? `\n${failures} FAILED` : '\nALL PASS'); process.exit(failures ? 1 : 0);
