/* Loads the REAL ghis-ward.js (and demo-hospital.js) in a vm with a very small DOM: elements exist once
 * their id has appeared in some innerHTML, and querySelectorAll('[data-x]') reads the live markup. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

export function loadWard({ fetch: fetchImpl, storage = {}, uid = "u1", ICU, WARD } = {}) {
  const byId = new Map(), calls = [], toasts = [], ls = new Map(Object.entries(storage));
  function el(id) {
    let html = "", found = new Map();
    const cls = new Set();
    const e = {
      _id: id, style: {}, attrs: {}, children: [], value: "", textContent: "", hidden: false, parentNode: null, firstChild: null, scrollTop: 0, options: [],
      get id() { return this._id; }, set id(v) { this._id = v; byId.set(v, e); },
      get innerHTML() { return html; },
      set innerHTML(v) { html = String(v); found = new Map(); for (const m of html.matchAll(/\bid="([^"]+)"/g)) if (!byId.has(m[1])) { byId.set(m[1], el(m[1])); byId.get(m[1]).parentNode = e; } },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => (on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c) },
      setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute: (k) => (k in e.attrs ? e.attrs[k] : null),
      appendChild(c) { e.children.push(c); c.parentNode = e; return c; },
      insertBefore(c) { return e.appendChild(c); },
      removeChild(c) { e.children = e.children.filter((x) => x !== c); byId.delete(c._id); c.parentNode = null; },
      addEventListener() {}, querySelector: () => null, closest: () => null,
      querySelectorAll(sel) {
        const m = /^\[([\w-]+)\]$/.exec(sel); if (!m) return [];
        if (!found.has(sel)) found.set(sel, [...html.matchAll(new RegExp(m[1] + '="([^"]*)"', "g"))].map((x) => { const b = el(""); b.attrs[m[1]] = x[1]; return b; }));
        return found.get(sel);
      },
    };
    return e;
  }
  const document = {
    readyState: "complete", body: el("body"), head: el("head"), documentElement: el("html"),
    getElementById: (id) => byId.get(id) || null, createElement: () => el(""), querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
  };
  const localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  const w = {
    document, localStorage, location: { hostname: "stewardmd.in", href: "https://stewardmd.in/" }, console, URL, Promise, Date, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
    toast: (m) => toasts.push(m), alert: (m) => toasts.push(m), ICU, WARD, innerWidth: 400,
    SMD_AUTH: { currentUser: uid ? { uid, getIdToken: () => Promise.resolve("tok-" + uid) } : null },
    fetch: (url, opts) => { calls.push({ url: String(url), opts: opts || {} }); return fetchImpl ? fetchImpl(String(url), opts || {}) : Promise.reject(new Error("offline")); },
  };
  w.window = w; w.globalThis = w;
  vm.createContext(w);
  vm.runInContext(read("demo-hospital.js"), w);
  vm.runInContext(read("ghis-ward.js"), w);
  return { w, calls, toasts, ls, html: (id) => (byId.get(id) ? byId.get(id).innerHTML : ""), has: (id) => byId.has(id), el: (id) => byId.get(id) };
}
export const json = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) });
export const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
