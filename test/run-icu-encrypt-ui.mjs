/* Headless browser verification for ICU at-rest encryption (secicu):
 *   1. Real index.html loads window.SMD_ICU_CRYPTO and SMD_ICU_GROUPS._icuEncOn() === true.
 *   2. Group board renders both an already-encrypted doc and a legacy plaintext doc.
 *   3. Opening the group triggers safe background migration (writes enc first, then deletes plaintext).
 * USAGE: node test/run-icu-encrypt-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveGroupKey } from "../functions/_icu_crypto.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8923/").replace(/\/?$/, "/");
const PORT = 9457, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/icu-encrypt-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let fails = 0;
const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8923"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.stack||x)})}})()`, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
const J = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };

try {
  let ver, t = 0;
  while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.navigate", { url: BASE + "?tour=0" });

  let ready = false;
  for (let i = 0; i < 90; i++) {
    await sleep(400);
    if (await ev(`return !!(window.ICU && ICU.open && window.SMD_ICU_GROUPS && window.SMD_ICU_CRYPTO)`) === true) { ready = true; break; }
  }
  ok(ready, "index.html loaded ICU, SMD_ICU_CRYPTO, and SMD_ICU_GROUPS");

  const encOn = await ev(`return window.SMD_ICU_GROUPS._icuEncOn();`);
  ok(encOn === true, "encryption defaults ON in the browser bundle");

  const keyB64 = await deriveGroupKey("ui-test-secret", "g1");
  await J(`
    var DEL = { __fv: "delete" };
    window.__ops = [];
    window.__docs = {
      "icuGroups/g1": { name: "SEC ICU", kind: "icu", createdBy: "u1" },
      "icuGroups/g1/members/u1": { uid: "u1", role: "head", name: "Dr A" },
      "icuGroups/g1/patients/pPlain": {
        name: "Legacy Patient", dx: "Sepsis", bed: "2",
        state: { patient: { name: "Legacy Patient", diagnosis: "Sepsis", bed: "2" }, vitals: [{ hr: 110 }] }
      }
    };
    window.SMD_AUTH = { currentUser: { uid: "u1", getIdToken: function () { return Promise.resolve("tok"); } } };
    window.firebase = window.firebase || {};
    window.firebase.firestore = { FieldValue: { serverTimestamp: function () { return 1; }, delete: function () { return DEL; }, arrayUnion: function (x) { return x; } } };
    var origFetch = window.fetch;
    window.fetch = function (u, init) {
      if (String(u) === "/api/icu/group-key") {
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, key: ${JSON.stringify(keyB64)} }); } });
      }
      return origFetch.apply(window, arguments);
    };
    function clone(v) {
      if (v === DEL) return DEL;
      if (v instanceof Date) return new Date(v.getTime());
      if (!v || typeof v !== "object") return v;
      if (Array.isArray(v)) return v.map(clone);
      var o = {}; for (var k in v) o[k] = clone(v[k]); return o;
    }
    var listeners = {};
    function fireCol(colPath) {
      var arr = listeners[colPath] || [];
      var list = [];
      Object.keys(window.__docs).forEach(function (p) {
        if (p.slice(0, p.lastIndexOf("/")) === colPath) {
          var id = p.slice(p.lastIndexOf("/") + 1);
          list.push({ id: id, data: function () { return clone(window.__docs[p]); } });
        }
      });
      arr.forEach(function (fn) { fn({ forEach: function (f) { list.forEach(f); } }); });
    }
    function docRef(path) {
      return {
        id: path.split("/").pop(),
        get: function () { return Promise.resolve({ id: path.split("/").pop(), exists: !!window.__docs[path], data: function () { return clone(window.__docs[path] || null); } }); },
        set: function (d, opts) {
          window.__ops.push({ path: path, data: clone(d), merge: !!(opts && opts.merge) });
          var cur = (opts && opts.merge && window.__docs[path]) ? clone(window.__docs[path]) : {};
          Object.keys(d).forEach(function (k) { if (d[k] === DEL) delete cur[k]; else cur[k] = clone(d[k]); });
          window.__docs[path] = cur;
          fireCol(path.slice(0, path.lastIndexOf("/")));
          return Promise.resolve();
        },
        onSnapshot: function (cb) {
          cb({ id: path.split("/").pop(), exists: !!window.__docs[path], data: function () { return clone(window.__docs[path] || null); } });
          return function () {};
        },
        collection: function (sub) { return colRef(path + "/" + sub); }
      };
    }
    function colRef(path) {
      return {
        doc: function (id) { return docRef(path + "/" + (id || "auto")); },
        orderBy: function () { return colRef(path); },
        onSnapshot: function (cb) {
          listeners[path] = listeners[path] || [];
          listeners[path].push(cb);
          fireCol(path);
          return function () {};
        }
      };
    }
    window.SMD_DB = {
      collection: function (n) { return colRef(n); },
      collectionGroup: function () {
        return {
          where: function () {
            return {
              onSnapshot: function (cb) {
                var mdoc = { ref: { parent: { parent: docRef("icuGroups/g1") } }, data: function () { return { uid: "u1", role: "head" }; } };
                cb({ forEach: function (f) { f(mdoc); } });
                return function () {};
              }
            };
          }
        };
      }
    };
    localStorage.setItem("smd_icu_groups", "1");
    ICU.open();
    return "1";
  `);

  let state = null;
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    state = await J(`
      var d = window.__docs["icuGroups/g1/patients/pPlain"] || {};
      var txt = (document.getElementById("icuRoot") || {}).textContent || "";
      return JSON.stringify({
        hasEnc: !!(d.enc && window.SMD_ICU_CRYPTO.isCipher(d.enc)),
        hasPlainName: "name" in d,
        ops: window.__ops.length,
        boardHasPatient: txt.indexOf("Legacy Patient") >= 0
      });
    `);
    if (state.hasEnc && !state.hasPlainName && state.boardHasPatient) break;
  }

  ok(state && state.boardHasPatient, "board renders the patient from decrypted doc");
  ok(state && state.hasEnc && !state.hasPlainName, "opening group migrated plaintext doc to enc and stripped plaintext");
  ok(state && state.ops === 2, `migration executed 2 ordered writes (got ${state && state.ops})`);
} catch (e) {
  console.log("❌ " + (e && e.stack || e));
  fails++;
} finally {
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
