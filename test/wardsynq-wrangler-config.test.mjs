/* test/wardsynq-wrangler-config.test.mjs - MaiK always streams live (owner hard rule, 2026-12-31).
 * There is no MAIK_LIVE_STREAM switch anywhere: not in wrangler.toml, not read by the server.
 *
 * node --test test/wardsynq-wrangler-config.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const TOML = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const AI = readFileSync(new URL("../functions/api/ai/[[path]].js", import.meta.url), "utf8");

test("no MAIK_LIVE_STREAM var in wrangler.toml", () => {
  assert.doesNotMatch(TOML, /^MAIK_LIVE_STREAM\s*=/m);
});

test("the server hardcodes live streaming and reads no switch", () => {
  assert.match(AI, /const liveStream = true;/);
  assert.doesNotMatch(AI, /env\.MAIK_LIVE_STREAM/);
  assert.doesNotMatch(AI, /searchParams\.get\("livestream"\)/);
});
