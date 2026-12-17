/* Generates calculators-how.js: every calculator's own compute code, instrumented to record each intermediate value
 * and each decision it takes, so the How? panel shows the real working (never a hand-written copy of the formula).
 * Needs acorn + acorn-walk:  npm i --no-save acorn acorn-walk   (or ACORN_DIR=<dir with node_modules>)
 * Run:  node scripts/gen-calc-how.mjs        Test: test/calc-how.test.mjs proves the instrumented code returns
 * exactly what compute returns, so edit a calculator, then regenerate. */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const repo = fileURLToPath(new URL("../", import.meta.url));
const rq = createRequire((process.env.ACORN_DIR || repo).replace(/\/?$/, "/") + "x.js");
const acorn = rq("acorn"), walk = rq("acorn-walk");

globalThis.window = {}; globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.document = { addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }, head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {}, contains() { return false; } } } };
const req = createRequire(repo + "x.js");
req(repo + "calculators.js"); const EXT = req(repo + "calculators-ext.js");
const extIds = new Set(EXT.map((c) => c.id));
const CALCS = window.MEDCALC._calcs;
const GLOBALS = new Set(["Math", "Number", "parseFloat", "parseInt", "isNaN", "isFinite", "String", "Date", "Array", "Object", "JSON", "undefined", "NaN", "Infinity", "Boolean", "RegExp"]);

/* ---- display templates: {id} = input, [name] = local variable ---- */
const PREC = { "||": 1, "&&": 2, "===": 3, "!==": 3, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const OPS = { "*": " × ", "/": " ÷ ", "-": " − ", "+": " + ", ">=": " ≥ ", "<=": " ≤ ", ">": " > ", "<": " < ", "===": " = ", "==": " = ", "!==": " ≠ ", "!=": " ≠ ", "&&": " and ", "||": " or ", "%": " mod " };
const FN1 = { sqrt: (a) => "√(" + a + ")", exp: (a) => "e^(" + a + ")", log: (a) => "ln(" + a + ")", ln: (a) => "ln(" + a + ")", log10: (a) => "log₁₀(" + a + ")", abs: (a) => "|" + a + "|" };
class Lookup extends Error {}
const HELPERS = new Set(["ok", "r0", "r1", "r2", "ln", "band", "ERR", "possumScores"]);
function tpl(n, refs, ins, depth = 0) {
  const T = (x, p = 0) => { const s = tpl(x, refs, ins, depth); const q = x.type === "BinaryExpression" || x.type === "LogicalExpression" ? PREC[x.operator] : 9; return q < p ? "(" + s + ")" : s; };
  switch (n.type) {
    case "Literal": if (typeof n.value === "number") return String(n.value); if (typeof n.value === "string") return "“" + n.value + "”"; if (typeof n.value === "boolean") return n.value ? "yes" : "no"; throw new Lookup();
    case "Identifier": if (n.name === "undefined") throw new Lookup(); refs.add(n.name); return "[" + n.name + "]";
    case "MemberExpression":
      if (n.object.type === "Identifier" && n.object.name === "v") {
        const k = n.computed ? (n.property.type === "Literal" ? n.property.value : null) : n.property.name;
        if (k == null) throw new Lookup(); ins.add(k); return "{" + k + "}";
      }
      if (n.object.type === "Identifier" && n.object.name === "Math" && n.property.name === "PI") return "π";
      if (n.object.type === "Identifier" && n.object.name === "Math" && n.property.name === "E") return "e";
      throw new Lookup();
    case "BinaryExpression": case "LogicalExpression": {
      if (!(n.operator in OPS)) throw new Lookup();
      const p = PREC[n.operator]; return T(n.left, p) + OPS[n.operator] + T(n.right, p + (n.operator === "-" || n.operator === "/" ? 1 : 0));
    }
    case "UnaryExpression":
      if (n.operator === "-") return "−" + T(n.argument, 7);
      if (n.operator === "!" && n.argument.type === "UnaryExpression" && n.argument.operator === "!") return tpl(n.argument.argument, refs, ins, depth);
      if (n.operator === "!") return "not " + T(n.argument, 7);
      if (n.operator === "+") return tpl(n.argument, refs, ins, depth);
      throw new Lookup();
    case "ConditionalExpression":
      if (depth >= 1) throw new Lookup();
      return "(if " + tpl(n.test, refs, ins, depth + 1) + " then " + tpl(n.consequent, refs, ins, depth + 1) + " else " + tpl(n.alternate, refs, ins, depth + 1) + ")";
    case "CallExpression": {
      const c = n.callee; let name = null;
      if (c.type === "MemberExpression" && c.object.type === "Identifier" && c.object.name === "Math" && !c.computed) name = c.property.name;
      else if (c.type === "Identifier") name = c.name;
      else if (c.type === "MemberExpression" && !c.computed && c.property.name === "toFixed") return tpl(c.object, refs, ins, depth);
      const a = n.arguments.map((x) => tpl(x, refs, ins, depth));
      if (name === "pow" && a.length === 2) return T(n.arguments[0], 8) + "^" + T(n.arguments[1], 8);
      if (FN1[name] && a.length === 1) return FN1[name](a[0]);
      if ((name === "min" || name === "max") && a.length) return name + "(" + a.join(", ") + ")";
      if (["r0", "r1", "r2", "round", "floor", "ceil", "Number", "parseFloat"].includes(name) && a.length >= 1) return a[0];
      throw new Lookup();
    }
    default: throw new Lookup();
  }
}
function template(expr) {
  const refs = new Set(), ins = new Set();
  try { const s = tpl(expr, refs, ins); if (s.length > 220) throw new Lookup(); return { e: s, refs: [...refs], ins: [...ins] }; }
  catch (e) {
    if (!(e instanceof Lookup)) throw e;
    const r2 = new Set(), i2 = new Set();   // a lookup: show the value and what it was looked up from
    walk.full(expr, (x) => {
      if (x.type === "MemberExpression" && x.object.type === "Identifier" && x.object.name === "v") { const k = x.computed ? (x.property.type === "Literal" ? x.property.value : null) : x.property.name; if (k != null) i2.add(k); }
    });
    walk.ancestor(expr, { Identifier(x, anc) { const p = anc[anc.length - 2]; if (p && p.type === "MemberExpression" && p.property === x && !p.computed) return; if (p && p.type === "Property" && p.key === x) return; if (x.name !== "v" && !GLOBALS.has(x.name) && !HELPERS.has(x.name)) r2.add(x.name); } });
    return { e: null, refs: [...r2], ins: [...i2] };
  }
}

/* ---- instrumentation ---- */
function isErrReturn(node) {
  let hit = false;
  walk.full(node, (x) => {
    if (x.type === "ReturnStatement" && x.argument) {
      const a = x.argument;
      if (a.type === "Identifier" && a.name === "ERR") hit = true;
      if (a.type === "ObjectExpression" && a.properties.some((p) => (p.key.name || p.key.value) === "err")) hit = true;
      if (a.type === "Literal" && a.value === null) hit = true;
    }
  });
  return hit;
}
function build(c) {
  let src = String(c.compute); if (/^compute\s*\(/.test(src)) src = "function " + src.slice(7);
  const code = "(" + src + ")";
  const ast = acorn.parse(code, { ecmaVersion: 5, ranges: true });
  const fn = ast.body[0].expression;
  const steps = []; const edits = [];
  const ins = (pos, text, order = 0) => edits.push({ s: pos, e: pos, t: text, o: order });
  const stepFor = (kind, name, tp) => { steps.push({ k: kind, n: name, e: tp.e, r: tp.refs, i: tp.ins }); return steps.length - 1; };
  const vals = (arr) => "[" + arr.map((r) => "(typeof " + r + "===\"undefined\"?void 0:" + r + ")").join(",") + "]";
  function visitList(list, inList) { list.forEach((s) => visit(s, inList)); }
  function visit(s, inList) {
    if (!s) return;
    switch (s.type) {
      case "BlockStatement": visitList(s.body, true); return;
      case "VariableDeclaration": {
        const after = [];
        s.declarations.forEach((d) => { if (d.init && d.id.type === "Identifier" && d.init.type !== "FunctionExpression") { const tp = template(d.init); const id = stepFor("s", d.id.name, tp); after.push("__S(" + id + "," + d.id.name + "," + vals(tp.refs) + ");"); } });
        walkFns(s);
        if (!after.length) return;
        if (inList) ins(s.end, after.join("")); else { ins(s.start, "{", -1); ins(s.end, after.join("") + "}", 1); }
        return;
      }
      case "ExpressionStatement": {
        walkFns(s);
        const exprs = s.expression.type === "SequenceExpression" ? s.expression.expressions : [s.expression];
        const pre = [], after = [];
        exprs.forEach((x) => {
          let tgt = null, rhs = null, op = null;
          if (x.type === "AssignmentExpression" && x.left.type === "Identifier") { tgt = x.left.name; op = x.operator; rhs = x.right; }
          else if (x.type === "UpdateExpression" && x.argument.type === "Identifier") { tgt = x.argument.name; op = x.operator === "++" ? "+=" : "-="; rhs = { type: "Literal", value: 1 }; }
          if (!tgt) return;
          let expr = rhs;
          if (op !== "=") { const bop = op.slice(0, -1); if (!(bop in PREC)) return; expr = { type: "BinaryExpression", operator: bop, left: { type: "Identifier", name: tgt }, right: rhs }; }
          const tp = template(expr);
          const id = stepFor("s", tgt, tp);
          if (op !== "=") steps[id].o = op.slice(0, -1);
          const self = tp.refs.includes(tgt);
          if (self) pre.push("__P[" + id + "]=" + tgt + ";");
          const refv = "[" + tp.refs.map((r) => (r === tgt ? "__P[" + id + "]" : "(typeof " + r + "===\"undefined\"?void 0:" + r + ")")).join(",") + "]";
          after.push("__S(" + id + "," + tgt + "," + refv + ");");
        });
        if (!after.length) return;
        if (inList && !pre.length) { ins(s.end, after.join("")); return; }
        ins(s.start, "{" + pre.join(""), -1); ins(s.end, after.join("") + "}", 1);
        return;
      }
      case "IfStatement": {
        walkFns(s.test);
        if (!isErrReturn(s.consequent)) {
          const tp = template(s.test); const id = stepFor("c", null, tp);
          let exits = false; walk.recursive(s.consequent, null, { ReturnStatement() { exits = true; }, FunctionExpression() {} });
          if (exits) steps[id].g = 1;   // an early exit: only worth showing when it was taken
          ins(s.test.start, "__C(" + id + "," + vals(tp.refs) + ",(", -1); ins(s.test.end, "))", 1);
        }
        visit(s.consequent, false); visit(s.alternate, false);
        return;
      }
      case "ForStatement": case "WhileStatement": case "ForInStatement": case "DoWhileStatement": walkFns(s.test || s.right || null); if (s.init) walkFns(s.init); visit(s.body, false); return;
      case "ReturnStatement": {
        if (!s.argument) return;
        walkFns(s.argument);
        if (s.argument.type === "ObjectExpression") {
          const vp = s.argument.properties.find((p) => (p.key.name || p.key.value) === "v");
          if (vp) { const tp = template(vp.value); const id = stepFor("r", null, tp); ins(s.argument.start, "__R(" + id + "," + vals(tp.refs) + ",", -1); ins(s.argument.end, ")", 1); }
        }
        return;
      }
      case "FunctionDeclaration": visit(s.body, true); return;
      case "SwitchStatement": s.cases.forEach((k) => visitList(k.consequent, true)); return;
      default: walkFns(s); return;
    }
  }
  // Instrument statements inside callbacks too (forEach bodies add to a running score).
  function walkFns(node) { if (!node) return; walk.full(node, (x) => { if (x.type === "FunctionExpression" && !x.__done) { x.__done = 1; visit(x.body, true); } }); }
  visit(fn.body, true);
  const declared = new Set(fn.params.map((p) => p.name)); const free = new Set();
  walk.full(fn, (n) => { if (n.type === "VariableDeclarator") declared.add(n.id.name); if (n.type === "FunctionDeclaration" || n.type === "FunctionExpression") { if (n.id) declared.add(n.id.name); n.params.forEach((p) => declared.add(p.name)); } });
  walk.ancestor(fn, { Identifier(n, anc) { const p = anc[anc.length - 2]; if (p && p.type === "MemberExpression" && p.property === n && !p.computed) return; if (p && p.type === "Property" && p.key === n) return; if (!declared.has(n.name) && !GLOBALS.has(n.name)) free.add(n.name); } });
  // apply back to front; at one position closers (o>0) go before openers (o<0)
  edits.sort((a, b) => b.s - a.s || a.o - b.o);
  let out = code;
  for (const ed of edits) out = out.slice(0, ed.s) + ed.t + out.slice(ed.e);
  return { body: out.slice(1, -1), steps, free: [...free] };
}

const parts = [], helperNames = { core: new Set(), ext: new Set() };
for (const c of CALCS) {
  const b = build(c); const side = extIds.has(c.id) ? "ext" : "core";
  b.free.forEach((f) => helperNames[side].add(f));
  const bind = b.free.length ? "var " + b.free.map((f) => f + "=H." + f).join(",") + ";" : "";
  parts.push(JSON.stringify(c.id) + ":{x:" + (side === "ext" ? 1 : 0) + ",t:" + JSON.stringify(b.steps) + ",f:function(H,__S,__C,__R,__P){" + bind + "return " + b.body + ";}}");
}
const file = "/* calculators-how.js - GENERATED by scripts/gen-calc-how.mjs from each calculator's compute code. Do not edit;\n" +
  " * regenerate after changing a calculator (test/calc-how.test.mjs fails until you do). ES5. */\n" +
  "(function(){\nwindow.MEDCALC_HOW={\n" + parts.join(",\n") + "\n};\n})();\n";
writeFileSync(repo + "calculators-how.js", file);
console.log("calculators:", parts.length, "bytes:", file.length, "helpers core:", [...helperNames.core].join(","), "ext:", [...helperNames.ext].join(","));
