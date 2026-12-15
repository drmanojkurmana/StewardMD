/* test/haptics-coverage.test.mjs — Coverage for global haptics taps, cursor fallback, gestures and input guards. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const HAP_SRC = readFileSync(new URL("../haptics.js", import.meta.url), "utf8");
const SWIPE_SRC = readFileSync(new URL("../swipe-back.js", import.meta.url), "utf8");

function makeDomNode(opts) {
  opts = opts || {};
  const attrs = Object.assign({}, opts.attrs || {});
  const cls = opts.className || "";
  const children = opts.children || [];
  const node = {
    nodeType: 1,
    tagName: (opts.tag || "div").toUpperCase(),
    type: opts.type || (attrs.type || ""),
    id: opts.id || "",
    className: cls,
    textContent: opts.text || "",
    disabled: !!opts.disabled,
    readOnly: !!opts.readOnly,
    isContentEditable: !!opts.isContentEditable,
    htmlFor: attrs.for || "",
    parentElement: opts.parent || null,
    parentNode: opts.parent || null,
    children,
    scrollLeft: opts.scrollLeft || 0,
    scrollTop: opts.scrollTop || 0,
    scrollWidth: opts.scrollWidth || 0,
    clientWidth: opts.clientWidth || 0,
    scrollHeight: opts.scrollHeight || 0,
    clientHeight: opts.clientHeight || 0,
    offsetLeft: opts.offsetLeft || 0,
    offsetTop: opts.offsetTop || 0,
    isConnected: true,
    _style: Object.assign({}, opts.computedStyle || {}),
    getAttribute(k) { return k in attrs ? attrs[k] : null; },
    hasAttribute(k) { return k in attrs && attrs[k] !== null; },
    matches(sel) {
      return sel.split(",").some((part) => matchSimpleCompound(node, part.trim()));
    },
    closest(sel) {
      let cur = node;
      while (cur && cur.nodeType === 1) {
        if (cur.matches && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(sel) {
      for (const ch of children) {
        if (ch.matches && ch.matches(sel)) return ch;
        if (ch.querySelector) {
          const hit = ch.querySelector(sel);
          if (hit) return hit;
        }
      }
      return null;
    },
    getBoundingClientRect() { return opts.rect || { left: 0, top: 0, width: 100, height: 44, right: 100, bottom: 44 }; }
  };
  children.forEach((c) => { c.parentElement = node; c.parentNode = node; });
  return node;
}

function matchSingleSelector(el, s) {
  if (!el || !s) return false;
  // Support :not(...) suffix
  const notMatch = s.match(/^(.*):not\(([^)]+)\)$/);
  if (notMatch) {
    return matchSingleSelector(el, notMatch[1]) && !matchSingleSelector(el, notMatch[2]);
  }
  // Compound parts: tag, .class, [attr] or [attr="val"]
  let rest = s;
  const tagM = rest.match(/^([a-z0-9]+)/i);
  if (tagM) {
    if (el.tagName !== tagM[1].toUpperCase()) return false;
    rest = rest.slice(tagM[1].length);
  }
  const tokens = rest.match(/(\.[a-z0-9_-]+|\[[^\]]+\])/gi) || [];
  if (tokens.join("") !== rest) return false;
  for (const tok of tokens) {
    if (tok.startsWith(".")) {
      if (!(" " + el.className + " ").includes(" " + tok.slice(1) + " ")) return false;
    } else {
      const am = tok.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (!am) return false;
      const v = el.getAttribute(am[1]);
      if (am[2] != null ? v !== am[2] : v === null) return false;
    }
  }
  return true;
}

function matchSimpleCompound(el, sel) {
  return matchSingleSelector(el, sel);
}

function createHapEnv() {
  let now = 1000;
  const calls = [];
  const listeners = {};
  const docEl = makeDomNode({ tag: "html" });
  const body = makeDomNode({ tag: "body" });
  const P = {
    impact: async (o) => calls.push(["impact", o.style]),
    notification: async (o) => calls.push(["notification", o.type]),
    selectionStart: async () => calls.push(["selection"]),
    selectionChanged: async () => {},
    selectionEnd: async () => {}
  };
  const doc = {
    body,
    documentElement: docEl,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    getElementById() { return null; }
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Haptics: P } },
    document: doc,
    location: { search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: {},
    performance: { now: () => (now += 100) },
    getComputedStyle(el) { return (el && el._style) || {}; },
    WeakMap
  };
  new Function("window", "document", "location", "localStorage", "navigator", "performance", HAP_SRC)(
    win, win.document, win.location, win.localStorage, win.navigator, win.performance
  );
  const fire = (type, ev) => (listeners[type] || []).forEach((fn) => fn(ev));
  return { win, doc, calls, fire };
}

test("[data-bc] button, [data-rx] button, and cursor:pointer div fire haptics; text input does not", () => {
  const { calls, fire } = createHapEnv();

  const bcBtn = makeDomNode({ tag: "button", attrs: { "data-bc": "open-drug", "data-agent": "Meropenem" }, text: "Details" });
  fire("pointerdown", { target: bcBtn, pointerType: "touch" });

  const rxBtn = makeDomNode({ tag: "button", attrs: { "data-rx": "pick-brand" }, text: "Pick brand" });
  fire("pointerdown", { target: rxBtn, pointerType: "touch" });

  const ptrDiv = makeDomNode({ tag: "div", computedStyle: { cursor: "pointer" }, text: "Row item" });
  fire("pointerdown", { target: ptrDiv, pointerType: "touch" });

  // Child inside cursor:pointer div within 4 ancestor hops
  const innerSpan = makeDomNode({ tag: "span", parent: makeDomNode({ tag: "div", parent: ptrDiv }) });
  fire("pointerdown", { target: innerSpan, pointerType: "touch" });

  // Text input (even inside a cursor:pointer div and with data-ins) must NOT buzz on focus/pointerdown
  const textIn = makeDomNode({ tag: "input", type: "text", attrs: { type: "text", "data-ins": "ask-text" }, parent: ptrDiv, computedStyle: { cursor: "text" } });
  fire("pointerdown", { target: textIn, pointerType: "touch" });

  const ta = makeDomNode({ tag: "textarea", parent: ptrDiv });
  fire("pointerdown", { target: ta, pointerType: "touch" });

  const numIn = makeDomNode({ tag: "input", type: "number", attrs: { type: "number" }, parent: ptrDiv });
  fire("pointerdown", { target: numIn, pointerType: "touch" });

  assert.deepEqual(calls, [
    ["impact", "LIGHT"],
    ["impact", "LIGHT"],
    ["impact", "LIGHT"],
    ["impact", "LIGHT"]
  ]);
});

test("cursor:pointer fallback stops at 4 ancestors", () => {
  const { calls, fire } = createHapEnv();
  const ptrAncestor = makeDomNode({ tag: "div", computedStyle: { cursor: "pointer" } });
  // 5 hops above target: target(0) -> p1(1) -> p2(2) -> p3(3) -> p4(4) -> ptrAncestor(5)
  let cur = ptrAncestor;
  for (let i = 0; i < 4; i++) cur = makeDomNode({ tag: "div", parent: cur });
  const deepLeaf = makeDomNode({ tag: "span", parent: cur });

  fire("pointerdown", { target: deepLeaf, pointerType: "touch" });
  assert.equal(calls.length, 0, "5 hops away should not trigger cursor:pointer fallback");
});

test("antibiogram click targets, summary, [tabindex=0], and label wrapping checkbox/radio fire", () => {
  const { calls, fire } = createHapEnv();

  const abgCell = makeDomNode({ tag: "td", className: "abg-cell", attrs: { "data-org-id": "ecoli" } });
  const abgRow = makeDomNode({ tag: "tr", className: "abg-drow", attrs: { "data-drug": "0" } });
  const abgTab = makeDomNode({ tag: "button", className: "abg-tab", attrs: { "data-tab": "resistance" } });
  const summaryEl = makeDomNode({ tag: "summary", text: "More details" });
  const tabZero = makeDomNode({ tag: "div", attrs: { tabindex: "0" } });
  const chk = makeDomNode({ tag: "input", type: "checkbox", attrs: { type: "checkbox" } });
  const lblText = makeDomNode({ tag: "span", text: "Enable option" });
  makeDomNode({ tag: "label", children: [chk, lblText] });

  fire("pointerdown", { target: abgCell, pointerType: "touch" });
  fire("pointerdown", { target: abgRow, pointerType: "touch" });
  fire("pointerdown", { target: abgTab, pointerType: "touch" });
  fire("pointerdown", { target: summaryEl, pointerType: "touch" });
  fire("pointerdown", { target: tabZero, pointerType: "touch" });
  fire("pointerdown", { target: lblText, pointerType: "touch" });

  assert.deepEqual(calls, [
    ["impact", "LIGHT"],
    ["impact", "LIGHT"],
    ["selection"],
    ["impact", "LIGHT"],
    ["impact", "LIGHT"],
    ["selection"]
  ]);
});

test("typed number input fires light on change commit, scroll-snap pager fires selection on page change, contextmenu fires medium", () => {
  const { calls, fire } = createHapEnv();

  const numInput = makeDomNode({ tag: "input", type: "number", attrs: { type: "number" } });
  fire("change", { target: numInput });

  const slide0 = makeDomNode({ tag: "div", offsetLeft: 0 });
  const slide1 = makeDomNode({ tag: "div", offsetLeft: 360 });
  const track = makeDomNode({
    tag: "div",
    scrollLeft: 0,
    scrollWidth: 720,
    clientWidth: 360,
    children: [slide0, slide1],
    computedStyle: { scrollSnapType: "x mandatory" }
  });
  fire("pointerdown", { target: slide0, pointerType: "touch" });
  track.scrollLeft = 360;
  fire("scrollend", { target: track });
  fire("scrollend", { target: track }); // same snapped page -> no duplicate tick

  fire("contextmenu", { target: slide0, defaultPrevented: false });
  fire("contextmenu", { target: slide0, defaultPrevented: true });

  assert.deepEqual(calls, [
    ["impact", "LIGHT"],
    ["selection"],
    ["impact", "MEDIUM"]
  ]);
});

test("swipe-back fires selection tick when crossing commit threshold and light on commit", () => {
  const listeners = {};
  const hapCalls = [];
  const doc = {
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener() {},
    getElementById() { return null; },
    elementFromPoint() { return null; },
    body: { children: [], classList: { contains: () => false } },
    documentElement: { classList: { contains: () => false } },
    readyState: "complete",
    querySelectorAll() { return []; }
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} },
    SMD_HAPTICS: {
      selection: () => hapCalls.push("selection"),
      light: () => hapCalls.push("light")
    },
    innerWidth: 390,
    innerHeight: 844,
    localStorage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: doc,
    setTimeout,
    clearTimeout
  };
  win.window = win;
  new Function("window", "document", "localStorage", SWIPE_SRC)(win, doc, win.localStorage);

  const fire = (ev, e) => (listeners[ev] || []).forEach((fn) => fn(e));
  const target = makeDomNode({ tag: "div" });
  fire("touchstart", { touches: [{ clientX: 10, clientY: 200 }], target });
  fire("touchmove", { touches: [{ clientX: 40, clientY: 202 }], cancelable: false });
  assert.deepEqual(hapCalls, [], "not yet past commit threshold");
  fire("touchmove", { touches: [{ clientX: 190, clientY: 204 }], cancelable: false });
  assert.deepEqual(hapCalls, ["selection"], "selection tick once crossing commit threshold");
  fire("touchmove", { touches: [{ clientX: 210, clientY: 204 }], cancelable: false });
  assert.deepEqual(hapCalls, ["selection"], "still above threshold -> no extra tick");
  fire("touchend", { changedTouches: [{ clientX: 210, clientY: 204 }] });
  assert.deepEqual(hapCalls, ["selection", "light"], "light impact on commit");
});
