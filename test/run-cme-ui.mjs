/* CME/CPD credit tracker UI harness: real headless Chromium against the real app.
 * Verifies:
 *   1. Flag OFF (default / ?cme=0): total no-op (#cmeRoot absent, no councils.json fetch,
 *      no Home tile, no Profile stateCouncil row, no Bulletin CME button).
 *   2. Flag ON (?cme=1): Home tile opens #cmeRoot.cme-open + html.cme-lock, councils.json loads,
 *      progress ring + 'Requirement to be confirmed' note render, zero em/en-dashes.
 *   3. 390px layout & WCAG 2.2 AA design audit (text contrast + 44x44px tap targets) in both
 *      light and dark modes across Home, Add, Council, and Backup screens.
 *   4. Council picker + deadline maths + Profile stateCouncil sync.
 *   5. Entry add, photo attachment encryption/decryption viewer, edit -> Target met, delete.
 *   6. Summary PDF export HTML verification.
 *   7. JSON & encrypted .smdcmebk import/export round trip via UI file input.
 *   8. Optional CliniX completion & Bulletin quick-log hooks.
 *
 * USAGE: node test/run-cme-ui.mjs  (CHROME=/path/to/chrome to override)
 */
import http from "node:http";
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { tmpdir } from "node:os";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PORT = 9067;
const DEBUG = 9467;
const SHOTS = process.env.SHOT ? process.env.SHOT : "";
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));

const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".gz": "application/gzip"
};

const st = {
  councilsHits: 0,
  profileSaved: [],
  serverProfile: {
    name: "Dr Priya Nair",
    email: "priya@example.org",
    role: "doctor",
    speciality: "General Medicine",
    stateCouncil: "dmc"
  }
};

function sendJson(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*"
  });
  res.end(obj == null ? "" : JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => { b += c; });
    req.on("end", () => {
      try { resolve(JSON.parse(b || "{}")); } catch { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  if (req.method === "OPTIONS") return sendJson(res, 204, null);
  if (p === "/data/cme/councils.json") st.councilsHits++;
  if (p === "/api/auth/my-profile") {
    return sendJson(res, 200, { ok: true, profile: st.serverProfile });
  }
  if (p === "/api/auth/save-profile" && req.method === "POST") {
    const body = await readBody(req);
    st.profileSaved.push(body);
    if (body && typeof body.stateCouncil === "string") {
      st.serverProfile.stateCouncil = body.stateCouncil;
    }
    return sendJson(res, 200, { ok: true, profile: st.serverProfile });
  }
  if (p === "/api/updates/bulletins") {
    return sendJson(res, 200, { enabled: true, v: 1, items: [] });
  }
  if (p.startsWith("/api/")) return sendJson(res, 404, { error: "not-mocked" });

  let file = normalize(join(ROOT, p === "/" ? "index.html" : p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!existsSync(file) && extname(p) && existsSync(join(ROOT, "data", p.replace(/^\//, "")))) {
    file = join(ROOT, "data", p.replace(/^\//, ""));
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store, must-revalidate"
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

await new Promise((r) => server.listen(PORT, r));

if (!CHROME) {
  console.error("Chrome binary not found");
  server.close();
  process.exit(1);
}

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--remote-debugging-port=" + DEBUG,
  "--user-data-dir=" + join(tmpdir(), "cme-chrome-" + process.pid),
  "--no-first-run",
  ...(process.env.CHROME_FLAGS || "").split(/\s+/).filter(Boolean),
  "about:blank"
], { stdio: "ignore" });

let ws, sid, seq = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});

async function ev(expression) {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
}

const ok = (pass, label, detail) => {
  console.log((pass ? "PASS " : "FAIL ") + label + (pass || detail == null ? "" : "  " + JSON.stringify(detail)));
  if (!pass) failures++;
};

async function until(expr, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
}

async function shot(name) {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  const r = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(join(SHOTS, name + ".png"), Buffer.from(r.result.data, "base64"));
}

async function load(query) {
  await call("Page.navigate", { url: "http://localhost:" + PORT + "/" + (query || "") });
  await until("document.readyState==='complete'");
  const ready = await until("!!(window.CME && window.SMD_CME_FLAGS && window.SMD_CME_STORE && window.SMD_CME_MODEL && window.SMD_ROLE)", 30000);
  await ev("['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();});true");
  return ready;
}

const NO_SIDE_SCROLL = `(function(){
  var s=document.getElementById('cmeScroll');
  var r=document.getElementById('cmeRoot');
  var sOk=!s||(s.scrollWidth<=s.clientWidth+1);
  var rOk=!r||(r.scrollWidth<=r.clientWidth+1);
  return sOk && rOk && (document.documentElement.scrollWidth<=innerWidth+1);
})()`;

// WCAG 2.2 AA contrast + 44x44px tap target audit inside #cmeRoot.
const AUDIT = `(function(){
  var root=document.getElementById('cmeRoot');
  if(!root) return {low:['no #cmeRoot'],small:[]};
  function parse(c){
    var m=/rgba?\\(([^)]+)\\)/.exec(c);
    if(m){var p=m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);return [p[0],p[1],p[2],p.length>3?p[3]:1];}
    m=/color\\(srgb ([^)]+)\\)/.exec(c);
    if(m){var q=m[1].split(/[ \\/]+/).filter(Boolean).map(Number);return [q[0]*255,q[1]*255,q[2]*255,q.length>3?q[3]:1];}
    return null;
  }
  function lum(c){
    var a=[c[0],c[1],c[2]].map(function(v){v/=255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);});
    return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2];
  }
  function over(t,b){var a=t[3];return [t[0]*a+b[0]*(1-a),t[1]*a+b[1]*(1-a),t[2]*a+b[2]*(1-a),1];}
  function bg(el){
    var st=[];
    for(var n=el;n;n=n.parentElement){
      var c=parse(getComputedStyle(n).backgroundColor);
      if(c&&c[3]>0){st.push(c);if(c[3]>=1)break;}
    }
    var b=[255,255,255,1];
    for(var i=st.length-1;i>=0;i--)b=over(st[i],b);
    return b;
  }
  function shown(el){
    var r=el.getBoundingClientRect(),cs=getComputedStyle(el);
    return r.width>0&&r.height>0&&cs.visibility!=='hidden';
  }
  var low=[],small=[];
  root.querySelectorAll('*').forEach(function(el){
    if(!shown(el)||el.closest('.material-symbols-rounded,[disabled],[aria-disabled=true]'))return;
    var txt=Array.from(el.childNodes).filter(function(n){return n.nodeType===3&&n.textContent.trim();}).map(function(n){return n.textContent.trim();}).join(' ');
    if(!txt)return;
    var cs=getComputedStyle(el),fg=parse(cs.color),b=bg(el);if(!fg)return;fg=over(fg,b);
    var L1=lum(fg),L2=lum(b),r=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05),px=parseFloat(cs.fontSize),w=parseInt(cs.fontWeight,10);
    var need=(px>=24||(px>=18.66&&w>=700))?3:4.5;
    if(r<need)low.push(txt.slice(0,40)+' ['+(el.className||el.tagName)+'] '+r.toFixed(2));
  });
  root.querySelectorAll('input[placeholder],textarea[placeholder]').forEach(function(el){
    if(!shown(el)||el.disabled||el.value)return;
    var fg=parse(getComputedStyle(el,'::placeholder').color),b=bg(el);if(!fg)return;fg=over(fg,b);
    var L1=lum(fg),L2=lum(b),r=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
    if(r<4.5)low.push('placeholder '+el.id+' '+r.toFixed(2));
  });
  root.querySelectorAll('button,a[href],input,textarea,select').forEach(function(el){
    if(!shown(el)||el.disabled)return;
    // Inline links inside prose paragraphs (.cme-review-note a / .cme-source-note a) are exempt from 44px box size
    if(el.tagName==='A'&&el.closest('.cme-review-note,.cme-source-note'))return;
    var t=el.type==='checkbox'?el.closest('label'):el;
    var r=t.getBoundingClientRect();
    if(r.height<43.5||r.width<43.5)small.push((el.getAttribute('data-cme-act')||el.id||el.textContent.trim().slice(0,24))+' '+Math.round(r.width)+'x'+Math.round(r.height));
  });
  return {low:low,small:small};
})()`;

async function auditScreen(label) {
  for (const dark of [false, true]) {
    await ev(`document.body.classList.toggle('dark', ${dark});true`);
    await sleep(450);   // let the 140ms colour transitions finish before measuring contrast
    const theme = dark ? "dark" : "light";
    const r = await ev(AUDIT);
    ok(r && !r.low.length, `design audit (${label}, ${theme}): WCAG AA text contrast`, r && r.low);
    ok(r && !r.small.length, `design audit (${label}, ${theme}): >=44px tap targets`, r && r.small);
    ok(await ev(NO_SIDE_SCROLL), `no sideways scroll at 390px (${label}, ${theme})`);
    ok(await ev(`!/[—–]/.test((document.getElementById('cmeRoot')||{}).innerText||'')`), `zero em/en-dash (${label}, ${theme})`);
    if (SHOTS) await shot(`${label}-${theme}`);
  }
  await ev("document.body.classList.remove('dark');true");
}

try {
  let version;
  for (let i = 0; i < 80; i++) {
    try { version = await (await fetch("http://localhost:" + DEBUG + "/json/version")).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Page.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  /* ── 1. Flag OFF (default) ──────────────────────────────────────────────── */
  ok(await load("?cme=0"), "app loads with CME switched off (default is ON, owner 2026-12-09)");
  await ev(`localStorage.setItem('smd_role','doctor');localStorage.setItem('stewardmd_account',JSON.stringify({uid:'doc_cme_test',email:'priya@example.org',name:'Dr Priya Nair',type:'google'}));window.SMD_AUTH={currentUser:{uid:'doc_cme_test',getIdToken:function(){return Promise.resolve('tok-test');}}};true`);
  await load("?cme=0");
  await sleep(500);
  ok(await ev("CME.isOn()") === false, "flag OFF (?cme=0): CME.isOn() === false");
  ok(await ev("!document.getElementById('cmeRoot')"), "flag OFF: #cmeRoot not created");
  ok(st.councilsHits === 0, "flag OFF: councils.json not fetched", st.councilsHits);
  ok(await ev("!document.querySelector('[data-act=\"cme\"]')"), "flag OFF: no Home tile rendered");
  await ev("CME.open();true");
  await sleep(150);
  ok(await ev("!document.getElementById('cmeRoot')"), "flag OFF: CME.open() is a complete no-op");
  await ev(`localStorage.setItem('smd_kb_bulletins_v1', JSON.stringify({fetchedAt:Date.now(),etag:'e1',enabled:true,items:[{id:'b1',kind:'approval',headline:'GLP-1 update',what_changed:'New renal indication',applies_to:'Adults',evidence_type:'trial',source_label:'NEJM',source_date:'2026-10-01',source_url:'https://example.org/b1',signed_name:'Dr X',signed_reg:'1',signed_council:'DMC',review_due_ts:Date.now()+9e9,disease_ids:['ACUTE_BRONCHITIS']}]}));true`);
  ok(await ev("!(window.SMD_BULLETINS && SMD_BULLETINS.html('ACUTE_BRONCHITIS').indexOf('data-cme-bulletin')>=0)"), "flag OFF: Clinical Bulletins renders no Log CME button");

  // Profile when flag OFF must open #pfPro and NOT show stateCouncil row
  await ev("SMD_openProfile();true");
  ok(await until("!!document.getElementById('pfPro')"), "flag OFF: Profile opens #pfPro");
  ok(await ev("!document.querySelector('[data-row=\"stateCouncil\"]')"), "flag OFF: Profile hides stateCouncil row");

  /* ── 2. Flag OFF explicit (?cme=0) ──────────────────────────────────────── */
  ok(await load("?cme=0"), "app loads with ?cme=0");
  ok(await ev("CME.isOn()") === false, "?cme=0 keeps CME.isOn() === false");
  ok(await ev("!document.querySelector('[data-act=\"cme\"]')"), "?cme=0 hides Home tile");

  /* ── 3. Flag ON (?cme=1) ────────────────────────────────────────────────── */
  st.councilsHits = 0;
  ok(await load("?cme=1"), "app loads with ?cme=1");
  await sleep(400);
  ok(await ev("CME.isOn()") === true, "flag ON: CME.isOn() === true");
  ok(await ev("!!document.querySelector('[data-act=\"cme\"]')"), "flag ON: Home tile [data-act=cme] rendered for doctor role");

  await ev("document.querySelector('[data-act=\"cme\"]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot.cme-open .cme-ring-svg')"), "Home tile opens #cmeRoot.cme-open with progress ring");
  ok(await ev("document.documentElement.classList.contains('cme-lock')"), "html.cme-lock applied when open");
  ok(st.councilsHits >= 1, "councils.json fetched when flag ON and opened", st.councilsHits);
  ok(await ev("/Requirement to be confirmed/.test(document.getElementById('cmeRoot').innerText)"), "Home shows 'Requirement to be confirmed' note for ai_drafted council");
  ok(await ev("!!document.querySelector('#cmeRoot .cme-review-note a[href^=\"https://\"]')"), "review note includes https source link");
  await auditScreen("home-empty");

  /* ── 4. Council picker + deadline maths ─────────────────────────────────── */
  await ev("document.querySelector('[data-cme-act=\"go-council\"]').click();true");
  ok(await until("!!document.getElementById('cmeCouncilSearch')"), "Council & renewal cycle view opens");
  await auditScreen("council");

  await ev(`(function(){
    var s=document.getElementById('cmeCouncilSearch');
    s.value='Maharashtra';
    s.dispatchEvent(new Event('input',{bubbles:true}));
  })();true`);
  await sleep(150);
  ok(await ev("document.querySelectorAll('[data-cme-pick-council]').length===1 && !!document.querySelector('[data-cme-pick-council=\"mmc\"]')"), "searching Maharashtra filters to MMC");
  await ev("document.querySelector('[data-cme-pick-council=\"mmc\"]').click();true");
  await sleep(100);
  await ev(`(function(){
    var r=document.getElementById('cmeRenewalDate');
    r.value='2028-03-31';
    r.dispatchEvent(new Event('change',{bubbles:true}));
  })();true`);
  await sleep(100);
  ok(await ev("/2023-04-01 to 2028-03-31/.test(document.getElementById('cmeRoot').innerText)"), "renewal date 2028-03-31 computes 5-yr window 2023-04-01 to 2028-03-31");
  await ev("document.querySelector('[data-cme-act=\"save-council\"]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot .cme-council-name') && /Maharashtra Medical Council/.test(document.querySelector('#cmeRoot .cme-council-name').textContent)"), "saving council updates Home hero to Maharashtra Medical Council");
  ok(await ev("/2028-03-31/.test(document.getElementById('cmeRoot').innerText)"), "Home stats row shows renewal date 2028-03-31");

  /* ── 5. Add CME entry with encrypted photo certificate ──────────────────── */
  await ev("document.querySelector('[data-cme-act=\"go-add\"]').click();true");
  ok(await until("!!document.getElementById('cmeEntryForm')"), "Add CME activity form opens");
  await auditScreen("add");

  // Attach a real 1x1 PNG via DataTransfer onto #cmeFile
  await ev(`(function(){
    var b64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=';
    var bin=atob(b64), arr=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    var f=new File([arr], 'mmc-cert.png', {type:'image/png'});
    var dt=new DataTransfer(); dt.items.add(f);
    var inp=document.getElementById('cmeFile');
    inp.files=dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
  })();true`);
  ok(await until("/mmc-cert\\.png/.test(document.getElementById('cmeRoot').innerText)"), "selected certificate photo queued for device encryption");

  await ev(`(function(){
    document.getElementById('cmeTitle').value='Annual Cardiology Update 2026';
    document.getElementById('cmeOrganiser').value='Cardiological Society of India';
    document.getElementById('cmeDate').value='2026-11-20';
    document.getElementById('cmeHours').value='12.5';
    document.getElementById('cmeNotes').value='Cert #MMC-882';
    document.getElementById('cmeEntryForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  })();true`);
  ok(await until("!!document.querySelector('#cmeRoot .cme-entry')"), "entry saved and rendered in Home list");
  ok(await ev("/12\\.5\\/30/.test(document.querySelector('.cme-ring-num').textContent) && /42%/.test(document.querySelector('.cme-ring-sub').textContent)"), "progress ring shows 12.5/30 (42%)");
  ok(await ev("/Credits by category/.test(document.getElementById('cmeRoot').innerText)"), "category breakdown renders");

  // Verify at-rest localStorage is AES-GCM ciphertext, not plaintext
  ok(await ev(`(function(){
    var raw=localStorage.getItem('smd_cme_data_doc_cme_test')||'';
    return raw.indexOf('AES-GCM')>=0 && raw.indexOf('Annual Cardiology Update')===-1;
  })()`), "device-local storage is AES-GCM encrypted (no plaintext title in localStorage)");

  // View decrypted certificate photo
  await ev("document.querySelector('[data-cme-cert]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot .cme-cert-img')"), "certificate viewer decrypts and displays attached photo");
  ok(await ev("/^data:image\\/png/.test(document.querySelector('#cmeRoot .cme-cert-img').src)"), "decrypted certificate src is valid PNG data URL");
  await ev("document.querySelector('[data-cme-act=\"back\"]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot .cme-entry')"), "Back from certificate returns to Home");

  // Edit entry to 30 hours -> Target met
  await ev("document.querySelector('[data-cme-edit]').click();true");
  ok(await until("!!document.getElementById('cmeEntryForm')"), "Edit CME entry form opens");
  await ev(`(function(){
    document.getElementById('cmeHours').value='30';
    document.getElementById('cmeEntryForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  })();true`);
  ok(await until("!!document.querySelector('#cmeRoot .cme-ring-fill.met')"), "editing hours to 30 marks cycle target met");
  ok(await ev("/100%/.test(document.querySelector('.cme-ring-sub').textContent) && /Target met/.test(document.getElementById('cmeRoot').innerText)"), "ring shows 100% and Target met status");
  await auditScreen("home-populated");

  /* ── 6. Summary PDF export ──────────────────────────────────────────────── */
  await ev(`window.__cmePdfCap=null; window.SMD_PDF={fromHtml:function(html,fn,title){window.__cmePdfCap={html:html,fn:fn,title:title};return Promise.resolve();}};true`);
  await ev("document.querySelector('[data-cme-act=\"export-pdf\"]').click();true");
  await sleep(150);
  ok(await ev(`(function(){
    var c=window.__cmePdfCap;
    return !!(c && /Maharashtra Medical Council/.test(c.html) && /Annual Cardiology Update 2026/.test(c.html) && /Requirement to be confirmed/.test(c.html) && !/[—–]/.test(c.html));
  })()`), "Summary PDF HTML generated with council, entry, review note, and zero dashes");

  /* ── 7. Import / export round trip (JSON + encrypted .smdcmebk) ─────────── */
  await ev("document.querySelector('[data-cme-act=\"go-backup\"]').click();true");
  ok(await until("!!document.querySelector('[data-cme-act=\"export-json\"]')"), "Export & backup screen opens");
  await auditScreen("backup");

  // Capture JSON & encrypted backup strings via store and trigger UI export buttons
  await ev(`(function(){
    window.__cmeJsonBackup='';
    window.__cmeEncBackup='';
    SMD_CME_STORE.exportBundle({includeAttachments:true}).then(function(r){ window.__cmeJsonBackup=r.json; });
    SMD_CME_STORE.exportEncryptedEnvelope('cme-test-pass-99').then(function(r){ window.__cmeEncBackup=r.envelope; });
  })();true`);
  ok(await until("!!window.__cmeJsonBackup && !!window.__cmeEncBackup"), "exported JSON and encrypted .smdcmebk payloads prepared");

  await ev("document.querySelector('[data-cme-act=\"export-json\"]').click();true");
  ok(await until("/JSON backup exported/.test(document.getElementById('cmeRoot').innerText)"), "UI Export JSON button succeeds");

  await ev("document.getElementById('cmeBackupPwd').value='cme-test-pass-99';document.querySelector('[data-cme-act=\"export-enc\"]').click();true");
  ok(await until("/Encrypted backup exported/.test(document.getElementById('cmeRoot').innerText)"), "UI Export encrypted .smdcmebk succeeds");

  // Delete entry via UI so store has 0 entries before import tests
  await ev("document.querySelector('[data-cme-act=\"back\"]').click();true");
  await until("!!document.querySelector('[data-cme-edit]')");
  await ev("document.querySelector('[data-cme-edit]').click();true");
  await until("document.querySelector('[data-cme-act=\"ask-delete\"]')");
  await ev("document.querySelector('[data-cme-act=\"ask-delete\"]').click();true");
  await until("document.querySelector('[data-cme-act=\"confirm-delete\"]')");
  await ev("document.querySelector('[data-cme-act=\"confirm-delete\"]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot .cme-empty')"), "entry deleted via UI confirmation");

  // Import JSON bundle via UI file input
  await ev("document.querySelector('[data-cme-act=\"go-backup\"]').click();true");
  await until("!!document.getElementById('cmeImportFile')");
  await ev(`(function(){
    document.getElementById('cmeImportMode').value='replace';
    var f=new File([window.__cmeJsonBackup], 'backup.json', {type:'application/json'});
    var dt=new DataTransfer(); dt.items.add(f);
    var inp=document.getElementById('cmeImportFile');
    inp.files=dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
  })();true`);
  ok(await until("/Imported 1 new/.test(document.getElementById('cmeRoot').innerText)"), "JSON import restores 1 entry via UI");

  await ev("document.querySelector('[data-cme-act=\"back\"]').click();true");
  ok(await until("!!document.querySelector('#cmeRoot .cme-entry') && !!document.querySelector('#cmeRoot [data-cme-cert]')"), "restored entry and certificate button visible after JSON import");

  // Wipe and test encrypted .smdcmebk import via UI
  await ev("SMD_CME_STORE.wipe().then(function(){SMD_CME_SCREENS._state.loaded=false;window.__cmeWiped=true;});true");
  await until("window.__cmeWiped===true");
  await ev("CME.close();CME.open('backup');true");
  await until("!!document.getElementById('cmeImportFile')");
  await ev(`(function(){
    var f=new File([window.__cmeEncBackup], 'backup.smdcmebk', {type:'application/json'});
    var dt=new DataTransfer(); dt.items.add(f);
    var inp=document.getElementById('cmeImportFile');
    inp.files=dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
  })();true`);
  ok(await until("!!document.getElementById('cmeImportPwd')"), "encrypted .smdcmebk file triggers backup password prompt");
  await auditScreen("backup-enc-prompt");
  await ev("document.getElementById('cmeImportPwd').value='cme-test-pass-99';document.querySelector('[data-cme-act=\"run-enc-import\"]').click();true");
  ok(await until("/Imported 1 new/.test(document.getElementById('cmeRoot').innerText)"), "encrypted .smdcmebk decrypts & imports 1 entry");

  /* ── 8. Optional CliniX + Bulletin quick-log hooks & Profile row ────────── */
  await ev("document.dispatchEvent(new CustomEvent('smd:clinix-completed',{detail:{diseaseId:'asthma',diseaseName:'Asthma',skillId:'spirometry',skillTitle:'Spirometry'}}));true");
  await ev("document.querySelector('[data-cme-act=\"back\"]').click();true");
  await until("!!document.querySelector('[data-cme-act=\"go-add\"]')");
  await ev("document.querySelector('[data-cme-act=\"go-add\"]').click();true");
  ok(await until("!!document.querySelector('[data-cme-quick=\"0\"]')"), "CliniX completion shows quick-log suggestion in Add form");
  await ev("document.querySelector('[data-cme-quick=\"0\"]').click();true");
  ok(await until("/CliniX: Asthma/.test(document.getElementById('cmeTitle').value)"), "clicking quick-log suggestion prefills CliniX activity title");

  // Close CME and verify Bulletin quick-log button + Profile stateCouncil row
  await ev("document.querySelector('[data-cme-act=\"back\"]').click();true");
  await until("!!document.querySelector('[data-cme-act=\"close\"]')");
  await ev("document.querySelector('[data-cme-act=\"close\"]').click();true");
  ok(await until("!document.querySelector('#cmeRoot.cme-open') && !document.documentElement.classList.contains('cme-lock')"), "Close hides #cmeRoot and removes cme-lock");

  await ev(`localStorage.setItem('smd_kb_bulletins_v1', JSON.stringify({fetchedAt:Date.now(),etag:'e1',enabled:true,items:[{id:'b1',kind:'approval',headline:'GLP-1 update',what_changed:'New renal indication',applies_to:'Adults',evidence_type:'trial',source_label:'NEJM',source_date:'2026-10-01',source_url:'https://example.org/b1',signed_name:'Dr X',signed_reg:'1',signed_council:'DMC',review_due_ts:Date.now()+9e9,disease_ids:['ACUTE_BRONCHITIS']}]}));true`);
  ok(await ev("window.SMD_BULLETINS && SMD_BULLETINS.html('ACUTE_BRONCHITIS').indexOf('data-cme-bulletin')>=0"), "flag ON: Clinical Bulletins renders Log CME credit button");
  await ev(`(function(){var w=document.createElement('div');w.id='testBlWrap';w.innerHTML=SMD_BULLETINS.html('ACUTE_BRONCHITIS');document.body.appendChild(w);w.querySelector('[data-cme-bulletin]').click();w.remove();})();true`);
  ok(await until("!!document.querySelector('#cmeRoot.cme-open #cmeTitle') && /GLP-1 update/.test(document.getElementById('cmeTitle').value)"), "clicking Clinical Bulletin Log CME button opens prefilled CME form");
  await ev("CME.close();true");
  await until("!document.querySelector('#cmeRoot.cme-open')");

  // Profile stateCouncil row when flag ON
  await ev(`window.SMD_AUTH={currentUser:{uid:'doc_cme_test',getIdToken:function(){return Promise.resolve('tok-test');}}};SMD_openProfile();true`);
  ok(await until("!!document.getElementById('pfPro') && !!document.querySelector('[data-row=\"stateCouncil\"]')"), "flag ON: Profile renders stateCouncil row");
  ok(await until("/Delhi Medical Council|Maharashtra Medical Council/.test((document.querySelector('[data-row=\"stateCouncil\"]')||{}).innerText||'')"), "flag ON: Profile stateCouncil row resolves council name");

  console.log(failures === 0 ? "\nALL GREEN: CME tracker UI harness passed" : `\n${failures} FAILED`);
} catch (e) {
  console.error("HARNESS ERROR:", e && e.stack ? e.stack : e);
  failures++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  server.close();
  process.exit(failures === 0 ? 0 : 1);
}
