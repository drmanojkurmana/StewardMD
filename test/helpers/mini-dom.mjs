/* A small real DOM tree for tests that press what is on the screen: innerHTML is parsed, selectors are
 * matched and a click bubbles, so a button that was not drawn cannot be pressed. No layout, no CSS.
 * Selectors: tag, #id, .class, [a], [a="v"], [a^="v"], descendants, commas. Anything else matches nothing. */
const VOID = new Set("area base br col embed hr img input link meta source track wbr path circle rect line polyline polygon ellipse use stop".split(" "));
const RAW = new Set(["script", "style", "textarea", "title"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", middot: "·", nbsp: " ", times: "×" };
const dec = (s) => s.replace(/&(#?\w+);/g, (m, k) => (k in ENT ? ENT[k] : /^#\d+$/.test(k) ? String.fromCharCode(+k.slice(1)) : m));

function parts(sel) {
  return sel.split(",").map((alt) => alt.trim().split(/\s*>\s*|\s+(?![^[]*\])/).map((c) => {
    const out = []; let rest = c;
    const eat = (re, f) => { const m = re.exec(rest); if (!m) return false; rest = rest.slice(m[0].length); out.push(f(m)); return true; };
    while (rest) {
      if (eat(/^\*/, () => () => true) || eat(/^#([\w-]+)/, (m) => (e) => e.id === m[1]) || eat(/^\.([\w-]+)/, (m) => (e) => e.classList.contains(m[1]))
        || eat(/^\[([\w-]+)(?:(\^?)=["']?((?:\\.|[^\]"'])*)["']?)?\]/, (m) => (e) => { const v = e.getAttribute(m[1]); return m[3] === undefined ? v !== null : v !== null && (m[2] ? v.startsWith(m[3]) : v === m[3].replace(/\\(.)/g, "$1")); })
        || eat(/^[\w-]+/, (m) => (e) => e.localName === m[0].toLowerCase())) continue;
      return [() => false];
    }
    return out;
  }));
}
const hit = (e, alts) => alts.some((chain) => {
  if (!chain[chain.length - 1].every((f) => f(e))) return false;
  let i = chain.length - 2;
  for (let p = e.parentNode; p && i >= 0; p = p.parentNode) if (p.localName && chain[i].every((f) => f(p))) i--;
  return i < 0;
});

export function miniDocument() {
  const listeners = {};
  class El {
    constructor(tag) { this.localName = tag; this.tagName = tag.toUpperCase(); this.nodeType = 1; this.attrs = {}; this.childNodes = []; this.parentNode = null; this.style = {}; this.on = {}; this.scrollTop = 0; this._v = undefined; this.disabledProp = undefined;
      const el = this, set = () => (el.attrs.class || "").split(/\s+/).filter(Boolean);
      this.classList = { contains: (c) => set().includes(c), add: (...cs) => { el.attrs.class = [...new Set([...set(), ...cs])].join(" "); }, remove: (...cs) => { el.attrs.class = set().filter((c) => !cs.includes(c)).join(" "); },
        toggle(c, on) { const v = on === undefined ? !this.contains(c) : !!on; v ? this.add(c) : this.remove(c); return v; } };
      this.dataset = new Proxy({}, { get: (_, k) => el.attrs["data-" + String(k).replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())], set: (_, k, v) => { el.attrs["data-" + String(k).replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())] = String(v); return true; } }); }
    get id() { return this.attrs.id || ""; } set id(v) { this.attrs.id = String(v); }
    get className() { return this.attrs.class || ""; } set className(v) { this.attrs.class = String(v); }
    get type() { return this.attrs.type || (this.localName === "input" ? "text" : ""); } set type(v) { this.attrs.type = v; }
    get disabled() { return "disabled" in this.attrs; } set disabled(v) { if (v) this.attrs.disabled = ""; else delete this.attrs.disabled; }
    get hidden() { return "hidden" in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ""; else delete this.attrs.hidden; }
    get checked() { return this._c === undefined ? "checked" in this.attrs : this._c; } set checked(v) { this._c = !!v; }
    get options() { return this.querySelectorAll("option"); }
    get value() {
      if (this._v !== undefined) return this._v;
      if (this.localName === "select") { const o = this.options, s = o.filter((x) => x.defaultSelected).pop() || o[0]; return s ? s.value : ""; }
      return "value" in this.attrs ? this.attrs.value : this.localName === "textarea" || this.localName === "option" ? this.textContent : "";
    }
    set value(v) { this._v = String(v); }
    get defaultValue() { return this.localName === "textarea" ? this.textContent : this.attrs.value || ""; }
    get defaultChecked() { return "checked" in this.attrs; }
    get defaultSelected() { return "selected" in this.attrs; }
    get selectedIndex() { const v = this.value; return this.options.findIndex((o) => o.value === v); }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get parentElement() { return this.parentNode; }
    get isConnected() { return doc.documentElement.contains(this); }
    get textContent() { return this.childNodes.map((n) => (n.nodeType === 3 ? n.data : n.textContent)).join(""); }
    set textContent(v) { this.childNodes = v === "" || v == null ? [] : [{ nodeType: 3, data: String(v), parentNode: this }]; }
    get innerHTML() { return this._html || this.childNodes.map((n) => (n.nodeType === 3 ? n.data : n.textContent)).join(""); }
    set innerHTML(h) { this._html = String(h); this.childNodes = []; parse(String(h), this); }
    set outerHTML(h) { const p = this.parentNode; if (!p) return; const t = new El("div"); parse(String(h), t); const i = p.childNodes.indexOf(this); t.childNodes.forEach((n) => { n.parentNode = p; }); p.childNodes.splice(i, 1, ...t.childNodes); this.parentNode = null; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    hasAttribute(k) { return k in this.attrs; }
    setAttribute(k, v) { this.attrs[k] = String(v); } removeAttribute(k) { delete this.attrs[k]; }
    appendChild(c) { return this.insertBefore(c, null); }
    append(...cs) { cs.forEach((c) => this.appendChild(c)); }
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c); c.parentNode = this; return c; }
    insertAdjacentHTML(where, h) { const t = new El("div"); parse(String(h), t); const ns = t.childNodes; ns.forEach((n) => { n.parentNode = this; }); where === "afterbegin" ? this.childNodes.unshift(...ns) : this.childNodes.push(...ns); }
    removeChild(c) { this.childNodes = this.childNodes.filter((n) => n !== c); c.parentNode = null; return c; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; }
    matches(s) { return hit(this, parts(s)); }
    closest(s) { const a = parts(s); for (let p = this; p && p.localName; p = p.parentNode) if (hit(p, a)) return p; return null; }
    querySelectorAll(s) { const a = parts(s), out = []; const walk = (n) => n.children.forEach((c) => { if (hit(c, a)) out.push(c); walk(c); }); walk(this); return out; }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    addEventListener(t, f) { (this.on[t] ||= []).includes(f) || this.on[t].push(f); }
    removeEventListener(t, f) { this.on[t] = (this.on[t] || []).filter((x) => x !== f); }
    focus() { doc.activeElement = this; } blur() { doc.activeElement = doc.body; } select() {} scrollIntoView() {} scrollTo() {} animate() { return { finished: Promise.resolve(), cancel() {} }; }
    getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
    getContext() { return null; }
    /** A press by a person: capture listeners of the document, then up the tree until something stops it. */
    click() {
      let stop = false; const e = { type: "click", target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stop = true; }, stopImmediatePropagation() { stop = true; this.now = true; } };
      for (const f of listeners.click || []) { f(e); if (e.now) return e; }
      for (let p = this; p && !stop; p = p.parentNode) { if (p.onclick) p.onclick(e); for (const f of [...((p.on || {}).click || [])]) f(e); }
      return e;
    }
  }
  function parse(h, into) {
    const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>|[^<]+|</g; let at = into, m;
    while ((m = re.exec(h))) {
      if (!m[2]) { if (!m[0].startsWith("<!--")) at.childNodes.push({ nodeType: 3, data: dec(m[0]), parentNode: at }); continue; }
      const tag = m[2].toLowerCase();
      if (m[1]) { let p = at; while (p !== into && p.localName !== tag) p = p.parentNode; if (p !== into) at = p.parentNode; continue; }
      const e = new El(tag);
      for (const a of m[3].matchAll(/([^\s=\/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.attrs[a[1].toLowerCase()] = dec(a[2] ?? a[3] ?? a[4] ?? "");
      at.childNodes.push(e); e.parentNode = at;
      if (RAW.has(tag)) { const end = h.toLowerCase().indexOf("</" + tag, re.lastIndex); if (end >= 0) { e.textContent = dec(h.slice(re.lastIndex, end)); re.lastIndex = h.indexOf(">", end) + 1; } continue; }
      if (!m[4] && !VOID.has(tag)) at = e;
    }
  }
  const doc = {
    nodeType: 9, readyState: "complete", visibilityState: "visible", hidden: false, cookie: "", title: "",
    createElement: (t) => new El(String(t).toLowerCase()), createElementNS: (_, t) => new El(String(t).toLowerCase()), createTextNode: (s) => ({ nodeType: 3, data: String(s), parentNode: null }),
    getElementById: (id) => doc.documentElement.querySelectorAll("*").find((e) => e.id === id) || null,
    querySelector: (s) => doc.documentElement.querySelector(s), querySelectorAll: (s) => doc.documentElement.querySelectorAll(s),
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); }, removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter((x) => x !== f); },
  };
  doc.documentElement = new El("html"); doc.head = doc.documentElement.appendChild(new El("head")); doc.body = doc.documentElement.appendChild(new El("body")); doc.activeElement = doc.body;
  return doc;
}
