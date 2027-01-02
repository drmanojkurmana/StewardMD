/* The ME/CFS card is what offline MaiK reads out. NICE NG206 (2021) says not to offer graded exercise therapy; the
 * card once called it a treatment of choice. Guards against the old text coming back when the cards are rebuilt. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const card = JSON.parse(readFileSync(new URL("../kb/cards/35.json", import.meta.url), "utf8")).myalgic_encephalomyelitis_chronic_fatigue;

test("ME/CFS card follows NICE NG206 on graded exercise", () => {
  const first = card.treatment.filter((t) => t[0] === 0).map((t) => t[1]).join(" ");
  assert.match(first, /pacing/i);
  assert.match(first, /do not offer graded exercise therapy/i);
  assert.doesNotMatch(JSON.stringify(card), /graded exercise are the treatments of choice/i);
  assert.ok(card.src.treatment.includes("NICE NG206 2021"));
});
