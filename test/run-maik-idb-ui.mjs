/* MaiK history in IndexedDB (maik-store.js, smd_maik_idb default ON) and the opt-in encrypted backup of the latest 10
 * (maik-backup.js, OFF by default), in the real app bundle (Playwright Chromium, www/).
 *  1. Old localStorage history (index, a split conversation, an inline one, the open thread, saved answers) moves to
 *     IndexedDB on start and leaves localStorage; MaiK shows the thread, lists both conversations, opens them, counts
 *     the saved answer.
 *  2. 8 MB of history (more than the whole localStorage quota) saves and reloads.
 *  3. Deleting a conversation from the list removes it from IndexedDB.
 *  4. Sign-out followed at once by the reload still wipes the account's history (the wipe marker finishes it).
 *  5. Kill switch smd_maik_idb=0: the history comes back to localStorage and MaiK reads it there; on again, back to IDB.
 *  6. Backup: Settings row off by default; on -> the server gets an encrypted blob of the newest 10 (decrypts with the
 *     uid only); a second phone turns it on and gets the 10 back; a deletion there reaches the first phone; off ->
 *     DELETE, server copy gone. Fake server in the test (same contract as functions/api/maik/backup).
 * USAGE: bash scripts/build-www.sh && node test/run-maik-idb-ui.mjs */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = createRequire('/opt/node-tools/node_modules/x.js')('playwright')); }
const repo = new URL('../', import.meta.url).pathname, root = repo + 'www/';
if (!existsSync(root + 'maik-store.js') || !existsSync(root + 'maik-backup.js')) { console.log('ERROR www/ is missing maik-store.js or maik-backup.js: run bash scripts/build-www.sh'); process.exit(1); }
const port = 9023;
const srv = spawn('node', [repo + 'test/serve.mjs', root, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// ---- fake /api/maik/backup (GET/PUT/DELETE, ETag + If-Match, salt), shared by both phones ----
const S = { row: null, log: [] };
const b64 = (u) => Buffer.from(u).toString('base64');
async function backupRoute(route) {
  const r = route.request(), m = r.method(), h = r.headers();
  S.log.push(m);
  if (!/^Bearer /.test(h.authorization || '')) return route.fulfill({ status: 401, body: '{}' });
  if (m === 'GET') {
    if (!S.row) S.row = { salt: b64(crypto.getRandomValues(new Uint8Array(32))), ver: 0, blob: '' };
    return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/plain', ETag: '"' + S.row.ver + '"', 'X-Sync-Salt': S.row.salt, 'Access-Control-Expose-Headers': 'ETag, X-Sync-Salt' }, body: S.row.blob });
  }
  if (m === 'PUT') {
    const v = /"(\d+)"/.exec(h['if-match'] || '');
    if (!v) return route.fulfill({ status: 428, body: '{}' });
    if (!S.row || +v[1] !== S.row.ver || h['x-sync-salt'] !== S.row.salt) return route.fulfill({ status: 412, headers: { ETag: '"' + (S.row ? S.row.ver : 0) + '"' }, body: '{}' });
    S.row.blob = (r.postData() || '').trim(); S.row.ver++;
    return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json', ETag: '"' + S.row.ver + '"' }, body: JSON.stringify({ ver: S.row.ver }) });
  }
  if (m === 'DELETE') { S.row = null; return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json' }, body: '{"deleted":true}' }); }
  return route.fulfill({ status: 405, body: '{}' });
}

async function phone(seed) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.route(/\/api\/maik\/backup/, backupRoute);
  if (seed) await p.addInitScript(seed);
  p.errs = errs;
  return { ctx, p };
}
async function load(p) {
  await p.goto(`http://localhost:${port}/index.html`, { waitUntil: 'load', timeout: 300000 });
  await p.waitForFunction(() => window.SMD_askMaik && window.SMD_MKSTORE && SMD_MKSTORE.ready, null, { timeout: 120000 });
  await p.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
}
const idbAll = (p) => p.evaluate(() => new Promise(res => {
  const r = indexedDB.open('smd_maik'); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) { d.close(); return res({}); }
    const s = d.transaction('kv').objectStore('kv'), o = {}, c = s.openCursor();
    c.onsuccess = () => { const x = c.result; if (x) { o[x.key] = String(x.value).length; x.continue(); } else { d.close(); res(o); } }; };
  r.onerror = () => res({});
}));
const lsMaik = (p) => p.evaluate(() => Object.keys(localStorage).filter(k => /^smd_maik_(convos|convh|thread|saved)_/.test(k)).sort());
const unveil = (p) => p.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
const openMaik = async (p) => { await unveil(p); await p.evaluate(() => SMD_askMaik('')); await wait(1200); };
const closeMaik = async (p) => { await p.evaluate(() => { const c = document.getElementById('maikClose'); if (c) c.click(); }); await wait(600); };

const Q1 = 'Treatment of hypertension?', Q2 = 'Dose of ceftriaxone in meningitis?', QT = 'Sodium correction rate?';
const H = (q, a) => '<div class="maik-b you">' + q + '</div><div class="maik-b ai"><p>' + a + '</p></div>';
const H1 = H(Q1, 'First-line amlodipine 5 mg once daily.'), H2 = H(Q2, 'Ceftriaxone 2 g IV every 12 hours.'), HT = H(QT, 'No more than 8 to 10 mmol/L in 24 hours.');

try {
  /* ---------------- 1. migration from localStorage ---------------- */
  const seed = ({ H1, H2, HT, Q1, Q2, QT }) => {
    if (sessionStorage.getItem('__seeded')) return; sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('smd_device_id', 'idbtest');
    const now = Date.now();
    localStorage.setItem('smd_maik_convos_d_idbtest', JSON.stringify([{ id: 'c1', title: Q1, ts: now - 1000 }, { id: 'c2', title: Q2, ts: now - 5000, html: H2 }]));
    localStorage.setItem('smd_maik_convh_d_idbtest_c1', H1);
    localStorage.setItem('smd_maik_thread_d_idbtest', HT);
    localStorage.setItem('smd_maik_saved_d_idbtest', JSON.stringify([{ id: 's1', topic: 'Renal', q: QT, html: '<p>saved</p>', ts: now }]));
  };
  const A = await phone(`(${seed})(${JSON.stringify({ H1, H2, HT, Q1, Q2, QT })})`);
  const p = A.p;
  await load(p);
  ok(await p.evaluate(() => SMD_MKSTORE.mode) === 'idb', 'store runs on IndexedDB by default');
  ok((await lsMaik(p)).length === 0, 'old history keys left localStorage after the move: ' + JSON.stringify(await lsMaik(p)));
  const I = await idbAll(p);
  ok(['smd_maik_convos_d_idbtest', 'smd_maik_convh_d_idbtest_c1', 'smd_maik_thread_d_idbtest', 'smd_maik_saved_d_idbtest'].every(k => I[k] > 0), 'all four kinds are in IndexedDB: ' + Object.keys(I).join(', '));
  await openMaik(p);
  ok(await p.evaluate((q) => { const y = document.querySelector('#maikBody .maik-b.you'); return !!y && y.textContent === q; }, QT), 'MaiK opens on the saved thread');
  await p.click('#maikMenu'); await wait(400);
  ok(await p.evaluate(() => document.querySelectorAll('#maikSideList [data-conv]').length) === 2, 'the list shows both conversations');
  ok(/never leaves your phone/.test(await p.evaluate(() => (document.getElementById('maikSidePriv') || {}).textContent || '')), 'privacy line says on this phone only (backup off)');
  await p.click('[data-conv="c1"]'); await wait(500);
  ok(/amlodipine 5 mg/.test(await p.evaluate(() => document.getElementById('maikBody').textContent)), 'a split conversation opens (html read from IndexedDB)');
  await p.click('#maikMenu'); await wait(400);
  await p.click('[data-conv="c2"]'); await wait(500);
  ok(/Ceftriaxone 2 g/.test(await p.evaluate(() => document.getElementById('maikBody').textContent)), 'an old inline conversation opens');
  ok(await p.evaluate(() => (document.querySelector('#maikSideSavedN') || {}).textContent) === '1', 'saved answers counted (1)');
  ok(await p.evaluate(() => SMD_MKSTORE.get('smd_maik_thread_d_idbtest')) === H2, 'opening a conversation makes it the saved thread');

  /* ---------------- 2. 8 MB of history ---------------- */
  const big = await p.evaluate(() => {
    const pad = 'x'.repeat(200 * 1024), now = Date.now(), list = JSON.parse(SMD_MKSTORE.get('smd_maik_convos_d_idbtest') || '[]');
    for (let i = 0; i < 40; i++) { const id = 'big' + i; SMD_MKSTORE.set('smd_maik_convh_d_idbtest_' + id, '<div class="maik-b you">Q ' + i + '</div><div class="maik-b ai"><p>' + pad + '</p></div>'); list.push({ id, title: 'Q ' + i, ts: now - 100000 - i }); }
    SMD_MKSTORE.set('smd_maik_convos_d_idbtest', JSON.stringify(list));
    let lsFits = true; try { localStorage.setItem('__probe', 'y'.repeat(8 * 1024 * 1024)); } catch (e) { lsFits = false; } localStorage.removeItem('__probe');
    return { n: list.length, lsFits };
  });
  await wait(800);
  await closeMaik(p);
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.SMD_MKSTORE && SMD_MKSTORE.ready, null, { timeout: 120000 });
  const after = await p.evaluate(async () => { const l = JSON.parse(SMD_MKSTORE.get('smd_maik_convos_d_idbtest') || '[]'); const h = await SMD_MKSTORE.getAsync('smd_maik_convh_d_idbtest_big7'); return { n: l.length, h: (h || '').length }; });
  const I2 = await idbAll(p), mb = Object.values(I2).reduce((a, x) => a + x, 0) / 1048576;
  ok(after.n === 42 && after.h > 200 * 1024, `8 MB of history saved and reloaded (${after.n} conversations, ${mb.toFixed(1)} MB in IndexedDB; the same in localStorage ${big.lsFits ? 'would fit' : 'would throw: over its quota'})`);

  /* ---------------- 3. delete from the list ---------------- */
  await p.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
  await openMaik(p);
  await p.click('#maikMenu'); await wait(400);
  await p.click('[data-del="big3"]'); await wait(500);
  const I3 = await idbAll(p);
  ok(!I3['smd_maik_convh_d_idbtest_big3'] && !(await p.evaluate(() => SMD_MKSTORE.get('smd_maik_convos_d_idbtest'))).includes('"big3"'), 'deleting a conversation removes it from IndexedDB and the list');
  await closeMaik(p);

  /* ---------------- 4. sign-out with an immediate reload ---------------- */
  await p.evaluate(() => { window.dispatchEvent(new Event('smd:signout')); location.reload(); });
  await p.waitForLoadState('load');
  await p.waitForFunction(() => window.SMD_MKSTORE && SMD_MKSTORE.ready, null, { timeout: 120000 });
  await wait(500);
  const I4 = await idbAll(p);
  ok(!Object.keys(I4).some(k => k.indexOf('_d_idbtest') > 0) && !(await p.evaluate(() => localStorage.getItem('smd_maik_wipe'))), 'sign-out wiped the account history even though the page reloaded at once: ' + Object.keys(I4).length + ' keys left');

  /* ---------------- 5. kill switch ---------------- */
  await p.evaluate(({ H1, Q1 }) => { SMD_MKSTORE.set('smd_maik_convh_d_idbtest_k1', H1); SMD_MKSTORE.set('smd_maik_convos_d_idbtest', JSON.stringify([{ id: 'k1', title: Q1, ts: Date.now() }])); }, { H1, Q1 });
  await wait(400);
  await p.evaluate(() => localStorage.setItem('smd_maik_idb', '0'));
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.SMD_MKSTORE && SMD_MKSTORE.ready, null, { timeout: 120000 });
  ok(await p.evaluate(() => SMD_MKSTORE.mode) === 'ls', 'kill switch: store runs on localStorage');
  ok(JSON.stringify(await lsMaik(p)) === JSON.stringify(['smd_maik_convh_d_idbtest_k1', 'smd_maik_convos_d_idbtest']) && !Object.keys(await idbAll(p)).length, 'kill switch: the history was copied back to localStorage and left IndexedDB');
  await p.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
  await openMaik(p); await p.click('#maikMenu'); await wait(400); await p.click('[data-conv="k1"]'); await wait(500);
  ok(/amlodipine/.test(await p.evaluate(() => document.getElementById('maikBody').textContent)), 'kill switch: MaiK reads and opens it from localStorage');
  await closeMaik(p);
  await p.evaluate(() => localStorage.removeItem('smd_maik_idb'));
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.SMD_MKSTORE && SMD_MKSTORE.ready, null, { timeout: 120000 });
  ok((await lsMaik(p)).length === 0 && (await idbAll(p))['smd_maik_convh_d_idbtest_k1'] > 0, 'switched back on: moved to IndexedDB again');
  ok(!p.errs.length, 'phone A: no page errors' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : ''));

  /* ---------------- 6. backup (opt-in) ---------------- */
  // a stand-in for the Firebase session (the app's own auth needs the network, which is blocked here); kept over any later assignment
  const signIn = () => { const fake = { currentUser: { uid: 'uid-test-1', email: 'doc.one@example.org', getIdToken: () => Promise.resolve('tok'), getIdTokenResult: () => Promise.resolve({ token: 'tok', claims: {} }) }, onAuthStateChanged: () => () => {} }; Object.defineProperty(window, 'SMD_AUTH', { get: () => fake, set: () => {}, configurable: true }); };
  // the app reloads on sign-in, so the account's MaiK state starts fresh: do the same here
  await p.addInitScript(signIn);
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.SMD_MKSTORE && SMD_MKSTORE.ready && window.SMD_openSettings, null, { timeout: 120000 });
  await p.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
  await p.evaluate(({ H1 }) => {   // 12 conversations for this account
    const now = Date.now(), list = [];
    for (let i = 0; i < 12; i++) { const id = 'b' + i; SMD_MKSTORE.set('smd_maik_convh_u_doc.one@example.org_' + id, H1.replace('hypertension', 'question ' + i)); list.push({ id, title: 'Question ' + i, ts: now - i * 60000 }); }
    SMD_MKSTORE.set('smd_maik_convos_u_doc.one@example.org', JSON.stringify(list));
  }, { H1 });
  await unveil(p); await p.evaluate(() => SMD_openSettings()); await wait(600); await unveil(p);
  const row = await p.evaluate(() => { const r = document.querySelector('[data-mkbk]'); if (!r) return null; const s = r.querySelector('[data-mkbk-sw]'); return { on: s.classList.contains('on'), aria: s.getAttribute('aria-checked'), t: r.textContent }; });
  ok(row && !row.on && row.aria === 'false' && /stay only on this phone/.test(row.t), 'Settings: "Back up MaiK history" is there and OFF by default');
  ok(!S.log.length, 'nothing was sent to the server while it is off');
  await p.click('[data-mkbk-sw]');
  await p.waitForFunction(() => { const s = SMD_MAIK_BACKUP.status(); return s.at > 0 || s.err; }, null, { timeout: 20000 });
  const st = await p.evaluate(() => SMD_MAIK_BACKUP.status());
  ok(st.on && !st.err && st.n === 10 && S.log.join(',') === 'GET,PUT', `turning it on backs up the newest 10 (${st.n}; requests ${S.log.join(',')})`);
  ok(/Latest 10 conversations, encrypted/.test(await p.evaluate(() => document.querySelector('[data-mkbk-st]').textContent)), 'the Settings line shows the backup');
  const dec = await p.evaluate(async ({ blob, salt }) => {
    const P = SMD_MAIK_BACKUP._pure, k = await P.deriveKey('uid-test-1', P.b64dec(salt)), doc = await P.decrypt(k, P.b64dec(blob));
    let other = 'read'; try { await P.decrypt(await P.deriveKey('uid-someone-else', P.b64dec(salt)), P.b64dec(blob)); } catch (e) { other = e.message; }
    return { ids: doc.c.map(x => x.id), html: doc.c[0].html, other, plain: atob(blob).includes('question') };
  }, { blob: S.row.blob, salt: S.row.salt });
  ok(dec.ids.join(',') === 'b0,b1,b2,b3,b4,b5,b6,b7,b8,b9' && /question 0/.test(dec.html), 'the server copy holds the newest 10 with their text');
  ok(!dec.plain && dec.other === 'decrypt-failed', 'the server copy is encrypted: no plain text, and another uid cannot read it');
  await p.evaluate(() => { const c = document.querySelector('#sbrSettings [data-sset=close]'); if (c) c.click(); }); await wait(400);
  await unveil(p); await openMaik(p); await p.click('#maikMenu'); await wait(400);
  ok(/also backed up, encrypted/.test(await p.evaluate(() => document.getElementById('maikSidePriv').textContent)), 'MaiK list privacy line says the latest 10 are backed up');
  await closeMaik(p);

  // COST: no request per answer; nothing when nothing changed; one PUT for the session's changes when the app goes to the background
  await p.evaluate(() => SMD_MAIK_BACKUP.flush()); S.log = [];   // closing MaiK can re-save the open thread: settle it first
  await p.evaluate(() => { SMD_MAIK_BACKUP.changed(); SMD_MAIK_BACKUP.changed(); return SMD_MAIK_BACKUP.flush(); });
  ok(S.log.length === 0, 'cost: no change since the last upload, no request (' + (S.log.join(',') || 'none') + ')');
  await p.evaluate(({ H1 }) => {
    const k = 'smd_maik_convos_u_doc.one@example.org', l = JSON.parse(SMD_MKSTORE.get(k));
    for (let i = 0; i < 3; i++) { SMD_MKSTORE.set('smd_maik_convh_u_doc.one@example.org_b0', H1.replace('hypertension', 'question 0, follow-up ' + i)); l[0].ts = Date.now() + i; SMD_MKSTORE.set(k, JSON.stringify(l)); SMD_MAIK_BACKUP.changed(); }
  }, { H1 });
  await wait(600);
  ok(S.log.length === 0, 'cost: three answers in a row send nothing yet');
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForFunction(() => !SMD_MAIK_BACKUP.status().busy && !JSON.parse(localStorage.getItem('smd_maik_bk_uid-test-1') || '{}').dirty, null, { timeout: 20000 });
  await p.evaluate(() => { delete document.visibilityState; });
  ok(S.log.join(',') === 'PUT', 'cost: going to the background uploads them with one PUT (' + S.log.join(',') + ')');

  // second phone, same account, nothing on it
  const B2 = await phone(null), q = B2.p;
  await q.addInitScript(signIn);
  await load(q);
  ok(await q.evaluate(() => JSON.parse(SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org') || '[]').length) === 0, 'phone B starts with no history');
  S.log = [];
  await unveil(q); await q.evaluate(() => SMD_openSettings()); await wait(600); await unveil(q);
  await q.click('[data-mkbk-sw]');
  await q.waitForFunction(() => { const s = SMD_MAIK_BACKUP.status(); return s.at > 0 || s.err; }, null, { timeout: 20000 });
  const got = await q.evaluate(async () => { const l = JSON.parse(SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org') || '[]'); return { ids: l.map(x => x.id), h: await SMD_MKSTORE.getAsync('smd_maik_convh_u_doc.one@example.org_b3') }; });
  ok(got.ids.join(',') === 'b0,b1,b2,b3,b4,b5,b6,b7,b8,b9' && /question 3/.test(got.h || ''), 'phone B turns it on and gets the 10 conversations back: ' + got.ids.join(',') + ' ' + String(got.h || '').slice(0, 60));
  ok(S.log.join(',') === 'GET', 'cost: restoring on phone B is one GET, no PUT (' + S.log.join(',') + ')');
  await q.evaluate(() => { const c = document.querySelector('#sbrSettings [data-sset=close]'); if (c) c.click(); });
  await q.evaluate(() => { ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'smdApplock', 'verifyGate'].forEach(k => { const e = document.getElementById(k); if (e) e.remove(); }); });
  await openMaik(q); await q.click('#maikMenu'); await wait(400);
  await q.click('[data-conv="b3"]'); await wait(500);
  ok(/question 3/.test(await q.evaluate(() => document.getElementById('maikBody').textContent)), 'a restored conversation opens on phone B');
  await q.click('#maikMenu'); await wait(400);
  await q.click('[data-del="b1"]'); await wait(300);
  S.log = [];
  await q.evaluate(() => SMD_MAIK_BACKUP.flush());
  ok(S.log.join(',') === 'PUT', 'cost: phone B uploads its changes (a reopened conversation, a deletion) with one PUT (' + S.log.join(',') + ')');
  await p.evaluate(() => SMD_MAIK_BACKUP.sync());   // phone A's next launch
  ok(!(await p.evaluate(() => SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org'))).includes('"b1"') && (await p.evaluate(() => SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org'))).includes('"b10"'), 'a conversation deleted on phone B is deleted on phone A (older ones outside the 10 stay)');
  await closeMaik(q);
  await unveil(q); await q.evaluate(() => SMD_openSettings()); await wait(600); await unveil(q);
  S.log = [];
  await q.click('[data-mkbk-sw]'); await wait(800);
  ok(S.log.join(',') === 'DELETE' && S.row === null, 'turning it off deletes the server copy');
  ok(/stay only on this phone/.test(await q.evaluate(() => document.querySelector('[data-mkbk-st]').textContent)) && await q.evaluate(() => JSON.parse(SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org') || '[]').length) >= 9 && !(await q.evaluate(() => SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org'))).includes('"b1"'), 'off: the phone keeps its own history: ' + await q.evaluate(() => SMD_MKSTORE.get('smd_maik_convos_u_doc.one@example.org')));
  ok(!q.errs.length && !p.errs.length, 'no page errors' + ([...p.errs, ...q.errs].length ? ': ' + [...p.errs, ...q.errs].slice(0, 3).join(' | ') : ''));
  await A.ctx.close(); await B2.ctx.close();
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
