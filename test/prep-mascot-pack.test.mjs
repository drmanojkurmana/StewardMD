// PrepNucleus downloadable buddies (prep-mascot-pack.js): cue mapping, frame placement, sizes.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const G = {};
new Function(fs.readFileSync(new URL("../prep-mascot-pack.js", import.meta.url), "utf8")).call(G);
const P = G.PREP_MASCOT_PACK._pure;

test("every cue prep-buddy.js sends maps to a pack action, or is a loop change", () => {
  const buddy = fs.readFileSync(new URL("../prep-buddy.js", import.meta.url), "utf8");
  const kinds = new Set([...buddy.matchAll(/kind: "([a-z]+)"/g), ...buddy.matchAll(/cue\("([a-z]+)"/g)].map((m) => m[1]));
  const loops = new Set(["tense", "quiz"]);   // "quiz" is cue()'s first argument, not a kind
  for (const k of kinds) if (!loops.has(k)) assert.ok(P.cueAction(k, 50), "no action for cue " + k);
  assert.equal(P.cueAction("perfect"), "power");
  assert.equal(P.cueAction("streak", 3), "streak");
  assert.equal(P.cueAction("streak", 5), "power");   // 5 in a row: the celebration
  assert.equal(P.cueAction("streak", 10), "power");
  assert.equal(P.cueAction("done", 90), "streak");
  assert.equal(P.cueAction("done", 60), "right");
  assert.equal(P.cueAction("done", 20), "wrong");
  assert.equal(P.cueAction("timeout"), "timeup");
  assert.equal(P.cueAction("nonsense"), null);
});

test("frameRect puts the shoes on the anchor at the asked width, from the right atlas cell", () => {
  const meta = { cols: 5, w: 200, h: 300, gutter: 2, feet: [[100, 290, 50], [120, 280, 100]] };
  const a = P.frameRect(meta, 0, 500, 400, 25);
  assert.deepEqual([a.sx, a.sy, a.sw, a.sh], [0, 0, 200, 300]);
  assert.equal(a.dx + 100 * 0.5, 500); assert.equal(a.dy + 290 * 0.5, 400); assert.equal(a.dw, 100);
  const b = P.frameRect(meta, 1, 500, 400, 25);               // shoes 100 px wide in the sheet: scaled by 0.25
  assert.equal(b.sx, 202); assert.equal(b.dx + 120 * 0.25, 500); assert.equal(b.dy + 280 * 0.25, 400); assert.equal(b.dh, 75);
  const c = P.frameRect({ ...meta, feet: [[100, 290, 50]] }, 7, 0, 0, 50);   // row 2, col 3; missing feet falls back to frame 1
  assert.deepEqual([c.sx, c.sy], [2 * 202, 302]);
});

test("sizes read in MB with one decimal", () => {
  assert.equal(P.fmtMB(8570470), "8.2 MB");
  assert.equal(P.fmtMB(0), "0.0 MB");
  assert.equal(P.fmtMB(1048576), "1.0 MB");
});

for (const id of Object.keys(P.PACKS)) test(id + " pack spec covers every action the player uses", () => {
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/mascot/" + id + ".json", import.meta.url), "utf8"));
  const used = ["idle", "tense", "panic", "right", "streak", "wrong", "slump", "power", "timeup", "newq", "hello"];   // sleep is optional
  for (const a of used) assert.ok(spec.actions[a], "spec lacks " + a);
  assert.ok(spec.actions.idle.loop && spec.actions.tense.loop && spec.actions.panic.loop);
  if (spec.actions.sleep) assert.ok(spec.actions.sleep.loopFrom < spec.actions.sleep.loopTo);
  assert.equal(spec.id, id); assert.equal(spec.version, P.PACKS[id].version);
});

test("an action's haptic lands on its beat frame, else its first held frame, else frame 1", () => {
  assert.equal(P.beatFrame({ beat: 7, hold: [11, 16] }), 6);
  assert.equal(P.beatFrame({ hold: [11, 16] }), 10);
  assert.equal(P.beatFrame({ frames: 25 }), 0);
});

test("a video pack's loop plays forward then back (manifest order)", () => {
  const meta = { cols: 4, w: 10, h: 20, gutter: 0, feet: [[5, 20, 4]], order: [0, 1, 2, 3, 2, 1] };
  assert.equal(P.frameRect(meta, 4, 0, 0, 4).sx, 20);   // step 4 is frame 2
  assert.equal(P.frameRect(meta, 6, 0, 0, 4).sx, 0);    // wraps to frame 0
});

test("every MCQ screen asks for the celebration on 5, 10, 15... in a row (owner 2026-12-01)", () => {
  const src = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  // practice sets (study mode only: a test never shows correctness), lessons, PrepReels
  assert.match(src("prep.js"), /function streakMilestone\(n\) \{ return n === 3 \|\| \(n >= 5 && n % 5 === 0\); \}/);
  assert.match(src("prep.js"), /if \(r\.mode !== "study" \|\| r\.ans\[r\.i\] !== r\.items\[r\.i\]\.a\) return;[\s\S]{0,400}PREP_MASCOT_PACK\.celebrate\(n\)\) return;/);
  assert.match(src("prep-lessons.js"), /L\.sc\.run >= 5 && L\.sc\.run % 5 === 0\)[^\n]*PREP_MASCOT_PACK\.celebrate\(L\.sc\.run\)/);
  assert.match(src("prep-medigram.js"), /S\.run % 5 === 0\)[^\n]*PREP_MASCOT_PACK\.celebrate\(S\.run\)/);
  assert.match(src("prep-buddy.js"), /function isMs\(n\) \{ return n === 3 \|\| \(n >= 5 && n % 5 === 0\); \}/);
});

test("which celebration plays at n in a row: the 5-streak film at every 5, the other four in turn after (owner 2026-12-01)", () => {
  const F = [{ file: "dash" }, { file: "L" }, { file: "A" }, { file: "B" }, { file: "five", at: 5 }];
  const at = (n) => P.pickFilm(F, n).file;
  // a 50-question module, all right: one film every 5
  assert.deepEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50].map(at), ["five", "dash", "L", "A", "B", "dash", "L", "A", "B", "dash"]);
  // a broken streak: the count starts again, so the next 5 is the 5-streak film again
  assert.equal(at(5), "five");
  // without a fixed film: all in turn from 5
  assert.deepEqual([5, 10, 15, 20, 25].map((n) => P.pickFilm(F.slice(0, 4), n).file), ["dash", "L", "A", "B", "dash"]);
  assert.equal(P.pickFilm([], 5), null);
  // an iPad held sideways gets the landscape version of the 5-streak film; upright, the portrait one; the rotation is unchanged
  const W = F.map((f) => Object.assign({ w: 720, h: 1280 }, f)).concat([{ file: "fiveL", at: 5, w: 1280, h: 720 }]);
  assert.equal(P.pickFilm(W, 5, true).file, "fiveL"); assert.equal(P.pickFilm(W, 5, false).file, "five");
  assert.deepEqual([10, 15, 20, 25, 30].map((n) => P.pickFilm(W, n, true).file), ["dash", "L", "A", "B", "dash"]);
  // one film (Gojo): every 5, the same one
  assert.deepEqual([5, 10, 15, 35].map((n) => P.pickFilm([{ file: "gojo" }], n).file), ["gojo", "gojo", "gojo", "gojo"]);
});

test("never two celebrations at once; 'You are the boss' only in a boss fight (owner 2026-12-01)", () => {
  const src = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const prep = src("prep.js"), pack = src("prep-mascot-pack.js");
  const pc = prep.slice(prep.indexOf("function perfectCele"), prep.indexOf("function tstatHtml"));
  assert.doesNotMatch(pc, /SMD_BOSS_CELE/, "a set never plays the boss celebration");
  assert.match(pc, /if \(r\.bossSid\) return;/, "a boss fight keeps its own win celebration only");
  assert.match(pc, /PREP_MASCOT_PACK\.celebrating\(\)\) return setTimeout\(go, 400\)/, "the card waits for the buddy's film");
  assert.match(pack, /if \(CEL \|\| otherCele\(\)\) return true;/, "the film never starts over another celebration");
});
