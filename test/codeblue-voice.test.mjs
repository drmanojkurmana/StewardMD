// The Voice button is put back by an observer of the whole page, so repainting it must not itself change the page:
// that loop froze the app as soon as a code was running.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import vm from "node:vm";

test("repainting the Voice button changes nothing on the page", () => {
  let writes = 0, seen = null, word = "Voice", added = null;
  const label = { get textContent() { return word; }, set textContent(v) { writes++; word = v; } };
  const button = () => ({ style: {}, setAttribute() {}, addEventListener() {}, querySelector: () => label });
  const row = { querySelector: () => ({}), insertBefore(b) { added = b; }, appendChild(b) { added = b; } };
  const document = { documentElement: {}, querySelectorAll: () => [row], getElementById: () => added, createElement: button };
  class MutationObserver { constructor(f) { seen = f; } observe() {} }
  const window = {}; vm.runInNewContext(readFileSync(new URL("../codeblue-voice.js", import.meta.url), "utf8"), { window, document, MutationObserver, setTimeout });
  assert.ok(added, "the button is there while a code runs");
  for (let i = 0; i < 5; i++) seen();
  assert.equal(writes, 0);
});
