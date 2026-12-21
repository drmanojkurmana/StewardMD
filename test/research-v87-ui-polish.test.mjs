import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(".");

function loadResearch() {
  const src = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  new vm.Script(src, { filename: "research.js" });
  const mod = { exports: {} };
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    window: undefined,
    globalThis: {},
    console,
    setTimeout,
    clearTimeout,
    URL,
    Promise
  });
  ctx.globalThis = ctx;
  vm.runInContext(src, ctx, { filename: "research.js" });
  return mod.exports;
}

test("v87 friendly errors: zero raw HTTP/Firebase/stack/fetch text leaks in ResearchMD", () => {
  const R = loadResearch();
  assert.equal(typeof R.friendlyError, "function");
  for (const [err, mustMatch] of [
    [{ status: 0, code: "network", message: "TypeError: Failed to fetch" }, /No connection|Check your connection/i],
    [{ status: 401, code: "http_401", message: "Firebase: auth/id-token-expired" }, /sign in/i],
    [{ message: "Firebase: Error (auth/network-request-failed)." }, /Check your connection/i],
    [{ message: "SyntaxError: Unexpected token < in JSON at position 0\n    at foo (bar.js:1:2)" }, /Check your connection/i],
    [{ status: 500, code: "http_500", message: "HTTP 500 Internal Server Error" }, /No connection|Check your connection|Something went wrong/i]
  ]) {
    const f = R.friendlyError(err);
    assert.match(f.message, mustMatch);
    assert.equal(/HTTP\s*\d{3}|Firebase:|SyntaxError:|TypeError:|\bat\s+\S+\s+\(/i.test(f.message), false, `Leaked raw error: ${f.message}`);
  }
  const src = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.equal(/Request failed \(HTTP /.test(src), false);
  assert.equal(/Upload failed \(HTTP /.test(src), false);
  assert.equal(/Europe PMC HTTP /.test(src), false);
  const topicSrc = fs.readFileSync(path.join(ROOT, "research-screen-topic.js"), "utf8");
  assert.equal(/Europe PMC HTTP /.test(topicSrc), false);
  const clSrc = fs.readFileSync(path.join(ROOT, "research-screen-checklist.js"), "utf8");
  assert.match(clSrc, /SMD\.friendlyError/);
});

test("v87 cohesive palette & icon buttons: clean white/dark-navy/one teal + accessible icon buttons", () => {
  const R = loadResearch();
  const saveBtn = R.iconBtn("save", "Save plan", 'data-rmd="plan-save"', "rmd-icon-btn-primary");
  assert.match(saveBtn, /aria-label="Save plan"/);
  assert.match(saveBtn, /title="Save plan"/);
  assert.match(saveBtn, /<svg /);
  const delBtn = R.iconBtn("trash", "Delete project", 'data-rmd-delete-project="p1"', "rmd-icon-btn-danger");
  assert.match(delBtn, /aria-label="Delete project"/);
  assert.match(delBtn, /rmd-icon-btn-danger/);

  const rsSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.match(rsSrc, /--rmd-bg:\s*#f8f1e4;/);
  assert.match(rsSrc, /--rmd-ink:\s*#111c44;/);
  assert.match(rsSrc, /--rmd-acc:\s*#1b41bf;/);
  assert.match(rsSrc, /rmd-icon-btn/);
  assert.match(rsSrc, /maikAskHtml:\s*maikAskHtml/);

  const prjSrc = fs.readFileSync(path.join(ROOT, "research-screen-projects.js"), "utf8");
  new vm.Script(prjSrc, { filename: "research-screen-projects.js" });
  assert.match(prjSrc, /SMD\.iconBtn\("edit", "Rename project"/);
  assert.match(prjSrc, /SMD\.iconBtn\("trash", "Delete project"/);
  assert.match(prjSrc, /rmd-disclosure-summary/);

  const startSrc = fs.readFileSync(path.join(ROOT, "research-screen-start.js"), "utf8");
  new vm.Script(startSrc, { filename: "research-screen-start.js" });
  assert.match(startSrc, /data-rmd="plan-save" aria-label="Save plan"[\s\S]{0,160}<span>Save<\/span>/);
  assert.match(startSrc, /SMD\.iconBtn\("copy", "Copy ethics draft"/);

  const tutSrc = fs.readFileSync(path.join(ROOT, "research-tutorial.js"), "utf8");
  new vm.Script(tutSrc, { filename: "research-tutorial.js" });
  assert.match(tutSrc, /SMD\.stepTipFor/);

  const css = fs.readFileSync(path.join(ROOT, "redesign-system.css"), "utf8");
  assert.match(css, /#homeV2\.rnav::after/);
  assert.equal(/#homeV2\.rnav\s*\{\s*position:\s*relative/.test(css), false, "must NOT override #homeV2.rnav position to relative");
  assert.match(css, /#homeV2\.rnav \.rnav-stack/);
  assert.match(css, /position:\s*fixed;/);
  const dpSrc = fs.readFileSync(path.join(ROOT, "dutypack-ui.js"), "utf8");
  assert.match(dpSrc, /Duty pack · Tap to download/);
});
