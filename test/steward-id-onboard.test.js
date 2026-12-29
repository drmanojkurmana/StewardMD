const assert = require("assert");
global.window = global.window || {};
global.window.SMD_STEWARD_ID_FLAGS = { bool: () => true };
global.window.SMD_STEWARD_ID = require("../steward-id.js");
global.window.SMD_ANCHOR = require("../anchor-email.js");
const O = require("../steward-id-onboard.js");

(async () => {
  // real-email user: no prompt, anchor written straight through
  const calls = { prompt: 0, anchor: null };
  await O.run(
    { email: "dr@gmail.com", providerData: [{ providerId: "google.com" }], uid: "u1" },
    { ensure: (cb) => cb("SMD-ABC234"), promptRealEmail: () => { calls.prompt++; }, writeAnchor: (e, s) => { calls.anchor = { e, s }; } }
  );
  assert.equal(calls.prompt, 0, "no prompt for a real email");
  assert.deepEqual(calls.anchor, { e: "dr@gmail.com", s: "google" }, "anchor written from real email");

  // apple proxy user: prompt shown, no straight-through anchor
  const calls2 = { prompt: 0, anchor: null };
  await O.run(
    { email: "x@privaterelay.appleid.com", providerData: [{ providerId: "apple.com" }], uid: "u2" },
    { ensure: (cb) => cb("SMD-ZZZ999"), promptRealEmail: () => { calls2.prompt++; }, writeAnchor: (e, s) => { calls2.anchor = { e, s }; } }
  );
  assert.equal(calls2.prompt, 1, "proxy email prompts for a real one");
  assert.equal(calls2.anchor, null, "no anchor until the user supplies a real email");
  console.log("ok");
})();

/* A right code for an address another account signs in with: the server says email-taken, and the screen must not say
 * "Email verified" while saving the address as unverified. */
(async () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "../steward-id-onboard.js"), "utf8");
  const at = src.indexOf("function verifyAnchorCode("); let i = src.indexOf("{", at), d = 0;
  for (; i < src.length; i++) { if (src[i] === "{") d++; else if (src[i] === "}" && !--d) break; }
  const go = async (directory) => {
    const said = [], wrote = [];
    new Function("_el", "err", "busy", "idToken", "fetch", "writeAnchorBrowser", "close", "toast", src.slice(at, i + 1) + "verifyAnchorCode('x@h.org');")(
      { querySelector: () => ({ value: "123456" }) }, (m) => m && said.push(m), () => {}, async () => "t",
      async () => ({ json: async () => ({ ok: true, verified: true, directory }) }), async (e) => { wrote.push(e); }, () => {}, (m) => said.push(m));
    await new Promise((r) => setTimeout(r, 5));
    return { said, wrote };
  };
  const taken = await go({ ok: false, error: "email-taken" });
  assert.equal(taken.wrote.length, 0); assert.match(taken.said[0], /already linked/);
  assert.deepEqual((await go({ ok: true })).said, ["Email verified"]);
  console.log("ok email-taken");
})().catch((e) => { console.error(e); process.exit(1); });
