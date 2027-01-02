// Stateful A-to-Z rig for ResearchMD: the real app bundle in headless Chrome
// against the REAL functions/api/research handler (node:sqlite behind the D1
// shape). Nothing about the paper is canned: no ready-made manuscript and no
// "gatesPassed: true". Only sign-in is stubbed, and outside network is refused.
// Taps are real pointer events at the centre of the control, so a covered,
// disabled or off-screen button fails the walk.
// Run callers with: node --experimental-test-module-mocks --experimental-sqlite
import "./helpers/json-import-attr.mjs";
import { mock } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFileSync, readFile, mkdtempSync, readdirSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm" };

const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: { ...realAuth, verifyFirebaseClaims: async (t) => (t === "tok-doctor" ? { sub: "u-doctor", email: "doctor@example.com", email_verified: true } : null) }
});
const { onRequest } = await import("../functions/api/research/[[path]].js");
const SCHEMA = readFileSync(join(repo, "functions/db/research_schema.sql"), "utf8");
const nodeFetch = globalThis.fetch;

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => ({ success: true, meta: { changes: db.prepare(sql).run(...args).changes } }),
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args)
  });
  return { _db: db, prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { list.forEach((s) => s._exec()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } return []; } };
}
function r2() {
  const o = new Map();
  return {
    put: async (k, v) => { o.set(k, typeof v === "string" ? v : new TextDecoder().decode(v)); },
    get: async (k) => (o.has(k) ? { text: async () => o.get(k), json: async () => JSON.parse(o.get(k)), body: o.get(k) } : null),
    delete: async (k) => { o.delete(k); }
  };
}

export async function startRig(name, { outside } = {}) {
  if (!CHROME) throw Error("Chrome not found");
  const env = { RESEARCH_MODE: "pilot", RESEARCH_DB: d1(), RESEARCH_R2: r2(), RESEARCH_CONTACT_EMAIL: "support@example.com", RESEARCH_NCBI_API_KEY: "unit-test-key" };
  globalThis.fetch = async (u, ...a) => (/^http:\/\/127\.0\.0\.1[:/]/.test(String((u && u.url) || u)) ? nodeFetch(u, ...a) : (outside && outside(String((u && u.url) || u))) ? Response.json(outside(String((u && u.url) || u))) : Promise.reject(new TypeError("outside network refused in this walk")));
  const api = [], sent = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith("/api/")) {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", async () => {
        const body = Buffer.concat(chunks);
        sent.push({ method: req.method, path: p, req: body.toString("utf8") });
        let status = 404, text = JSON.stringify({ ok: false, error: { code: "not_found" } });
        if (p.startsWith("/api/research/")) {
          const headers = { ...req.headers }; delete headers.host; delete headers.connection; delete headers["content-length"];
          const r = await onRequest({
            request: new Request("https://stewardmd.in" + req.url, { method: req.method, headers, ...(body.length ? { body } : {}) }),
            env, params: { path: p.slice("/api/research/".length).split("/").filter(Boolean) }, waitUntil: (x) => { Promise.resolve(x).catch(() => {}); }
          }).catch((e) => new Response(JSON.stringify({ error: { code: "handler_threw", message: String(e && e.stack) } }), { status: 599 }));
          status = r.status; text = await r.text();
          api.push({ method: req.method, path: p + url.search, status, req: body.toString("utf8"), res: text });
        } else if (p !== "/api/ota/latest") { status = 200; text = JSON.stringify(p === "/api/verify-doctor" ? { ok: true, status: "verified", canPrescribe: true, phoneVerified: true } : { ok: true }); }
        res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(text);
      });
      return;
    }
    const fp = join(repo, normalize(p === "/" ? "/index.html" : p));
    if (!fp.startsWith(repo)) { res.writeHead(403); res.end(); return; }
    readFile(fp, (e, d) => { res.writeHead(e ? 404 : 200, { "content-type": TYPES[extname(fp)] || "application/octet-stream", "cache-control": "no-store" }); res.end(e ? "404" : d); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), "rmd-atoz-" + name + "-"));
  const dl = join(dir, "downloads"); mkdirSync(dl);
  const shots = process.env.ATOZ_SHOTS ? join(process.env.ATOZ_SHOTS, name) : "";
  if (shots) mkdirSync(shots, { recursive: true });
  // Port 0 lets Chrome choose, so walks can run side by side.
  const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + join(dir, "profile")], { stdio: "ignore" });
  const portFile = join(dir, "profile", "DevToolsActivePort");
  for (let i = 0; i < 600 && !existsSync(portFile); i++) await sleep(100);
  await sleep(100);
  const [cdpPort, wsPath] = readFileSync(portFile, "utf8").split("\n");
  const ws = new WebSocket("ws://127.0.0.1:" + cdpPort + wsPath);
  await new Promise((r) => { ws.onopen = r; });
  const pending = new Map(); let n = 0, sid; const pageErrors = [];
  const cdp = (method, params = {}, s = sid) => new Promise((r) => { const id = ++n; pending.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(s ? { sessionId: s } : {}) })); });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Network.requestWillBeSent" && !/^(data|blob):/.test(m.params.request.url)) sent.push({ method: m.params.request.method, path: m.params.request.url, req: m.params.request.url + " " + (m.params.request.postData || "") });
    if (m.method === "Runtime.exceptionThrown") pageErrors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || "").slice(0, 300));
    if (m.method === "Page.javascriptDialogOpening") cdp("Page.handleJavaScriptDialog", { accept: true });
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const t = await cdp("Target.createTarget", { url: "about:blank" }, null);
  sid = (await cdp("Target.attachToTarget", { targetId: t.result.targetId, flatten: true }, null)).result.sessionId;
  await cdp("Network.enable", { maxPostDataSize: 5000000 });
  await cdp("Network.setBlockedURLs", { urls: ["*googleapis.com*"] }); // a test never touches the live database
  await cdp("Runtime.enable"); await cdp("Page.enable"); await cdp("DOM.enable");
  await cdp("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl }, null);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // The test doctor has already tapped Allow on the cloud AI permission sheet (privacy.js, Apple 5.1.2(i)); without this
  // the sheet waits for a tap that never comes and every AI step (paper card, drafting) stalls.
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('smd_ai_cloud_ok1','1')}catch(e){}" });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "(function(){var u={uid:'u-doctor',phoneNumber:'+910000000000',email:'doctor@example.com',getIdToken:function(){return Promise.resolve('tok-doctor')},getIdTokenResult:function(){return Promise.resolve({claims:{verified:true,phoneVerified:true}})}};var v={currentUser:u,onAuthStateChanged:function(cb){setTimeout(function(){cb(u)},0);return function(){}}};Object.defineProperty(window,'SMD_AUTH',{configurable:true,get:function(){return v},set:function(x){if(x){v=x;try{Object.defineProperty(x,'currentUser',{configurable:true,get:function(){return u},set:function(){}})}catch(e){}}}});})();" });

  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) + " in " + expression.slice(0, 160));
    return r.result?.result?.value;
  };
  const until = async (expr, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) { try { if (await ev(expr)) return true; } catch { /* page busy */ } } return false; };
  const SEL = "var F=function(s,x){var a=[].slice.call(document.querySelectorAll('#researchMD '+s)).filter(function(e){return e.getClientRects().length});return x?a.filter(function(e){return (e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim().indexOf(x)>=0})[0]:a[0]};";
  const S = JSON.stringify;
  // Real finger tap; returns "" or the reason a doctor could not have done it.
  const tap = async (sel, text = "", ms = 8000) => {
    const found = await until("(function(){" + SEL + "return !!F(" + S(sel) + "," + S(text) + ")})()", ms);
    if (!found) return "not on screen";
    const spot = await ev("(async function(){" + SEL + "var e=F(" + S(sel) + "," + S(text) + ");e.scrollIntoView({block:'center',behavior:'instant'});await new Promise(function(r){setTimeout(r,120)});e=F(" + S(sel) + "," + S(text) + ");if(!e)return{why:'vanished'};var r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);if(e.disabled)return{why:'disabled'};if(!h||!(e.contains(h)||h.contains(e)))return{why:'covered by '+(h?(h.id||h.className||h.tagName):'nothing')};return{x:x,y:y}})()");
    if (spot.why) return spot.why;
    for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: spot.x, y: spot.y, button: "left", clickCount: 1 });
    await sleep(150);
    return "";
  };
  const type = async (sel, value) => {
    const why = await tap(sel); if (why) return why;
    await ev("(function(){" + SEL + "var e=F(" + S(sel) + ");if(e.select)e.select();else{var r=document.createRange();r.selectNodeContents(e);var s=getSelection();s.removeAllRanges();s.addRange(r)}})()");
    await cdp("Input.insertText", { text: value });
    await ev("(function(){var e=document.activeElement;if(e&&'value' in e)e.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await sleep(80);
    return "";
  };
  const set = (sel, value) => ev("(function(){" + SEL + "var e=F(" + S(sel) + ");if(!e||e.disabled)return 'missing or disabled';if(e.type==='checkbox'){if(e.checked!==" + S(value) + ")e.click();return ''}e.value=" + S(value) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return ''})()");
  const upload = async (sel, files) => {
    const paths = files.map((f) => { const p = join(dir, f.name); writeFileSync(p, f.data); return p; });
    const o = await cdp("Runtime.evaluate", { expression: "document.querySelector('#researchMD '+" + S(sel) + ")" });
    if (!o.result?.result?.objectId) return "no file input";
    await cdp("DOM.setFileInputFiles", { files: paths, objectId: o.result.result.objectId });
    await sleep(300);
    return "";
  };
  const text = (sel = "#rmdScreenBody") => ev("(function(){var e=document.querySelector('#researchMD '+" + S(sel) + ");return e?(e.innerText||''):''})()");
  const shot = async (label) => { if (!shots) return; const r = await cdp("Page.captureScreenshot", { format: "png" }); writeFileSync(join(shots, label + ".png"), Buffer.from(r.result.data, "base64")); };
  const go = async (screen) => { await until("typeof SMD_RESEARCH.navigate===\"function\""); await ev("SMD_RESEARCH.navigate(" + S(screen) + ",{});1"); await sleep(400); };
  const load = async () => {
    await cdp("Page.navigate", { url: origin + "/?research=1" });
    if (!(await until("!!(window.SMD_RESEARCH&&SMD_RESEARCH.screens&&SMD_RESEARCH.screens.start&&SMD_RESEARCH.screens.manuscript)", 45000))) throw Error("app did not load");
  };
  // Waits for a new completed download and returns its name and bytes.
  const seen = new Set();
  const download = async (ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
      const f = readdirSync(dl).find((x) => !seen.has(x) && /\.(zip|docx|pdf|csv|txt)$/.test(x));
      if (f) { seen.add(f); await sleep(150); return { name: f, bytes: readFileSync(join(dl, f)) }; }
    }
    return null;
  };
  const close = () => { try { ws.close(); } catch { /* closed */ } chrome.kill("SIGKILL"); server.close(); server.closeAllConnections(); globalThis.fetch = nodeFetch; try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome still exiting */ } };
  return { ev, until, tap, type, set, upload, text, shot, go, load, download, close, cdp, api, sent, env, pageErrors, sleep };
}

// Reads a stored or deflated ZIP (DOCX included): { name: Buffer }.
export function unzip(buf) {
  const out = {};
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw Error("not a zip");
  let p = buf.readUInt32LE(e + 16);
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28);
    const at = buf.readUInt32LE(p + 42), name = buf.toString("utf8", p + 46, p + 46 + nl);
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(start, start + size);
    out[name] = method === 8 ? inflateRawSync(raw) : raw;
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}
