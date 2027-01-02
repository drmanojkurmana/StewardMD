/* Animations must play in the remote-media build: the video src arrives asynchronously as a blob URL,
   and WebKit does not honour autoplay for a src set after play() was already called with no source.
   node --test test/animation-play.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const PURE = require("../image-library.js");
const e = { s: "/media/anim/proc3d_ophthalmology_goniotomy-barkan-knife.webp", k: "Animation" };

function fakeVid(canPlay) {
  const v = {
    isConnected: true, paused: true, readyState: 0, src: "", poster: "", listeners: {}, plays: [],
    canPlayType: canPlay || (() => ""),
    getAttribute(n) { return n === "src" ? this.src : null; },
    addEventListener(n, f) { (this.listeners[n] = this.listeners[n] || []).push(f); },
    parentNode: { addEventListener() {}, classes: new Set(["igl-anim-loading"]), classList: null },
    play() { this.plays.push(this.src); this.paused = false; return Promise.resolve(); },
    fire(n) { (this.listeners[n] || []).forEach((f) => f()); },
  };
  v.parentNode.classList = { toggle(c, on) { on ? v.parentNode.classes.add(c) : v.parentNode.classes.delete(c); } };
  return v;
}
const tick = () => new Promise((r) => setTimeout(r, 10));

test("AV1 only on a firm probably; maybe falls back to HEVC", () => {
  assert.equal(PURE.animSrc("media/anim/a", () => "probably"), "media/anim/a.av1.mp4");
  assert.equal(PURE.animSrc("media/anim/a", () => "maybe"), "media/anim/a.mp4");
  assert.equal(PURE.animSrc("media/anim/a", () => ""), "media/anim/a.mp4");
});

test("remote build: play() is called after the blob src lands, never before", async () => {
  globalThis.SMD_REMOTE_MEDIA_ON = 1;
  globalThis.SMD_REMOTE_MEDIA = {
    key: (p) => "app" + p,
    load: (p) => new Promise((res) => setTimeout(() => res("blob:" + p), 5)),
  };
  const v = fakeVid();
  PURE.playAnim(v, e);
  assert.deepEqual(v.plays, [], "no play() with no source");
  await tick();
  assert.equal(v.muted, true); assert.equal(v.playsInline, true);
  assert.match(v.src, /^blob:app\/media\/anim\/.*\.mp4$/);
  assert.deepEqual(v.plays, [v.src], "played once the src was set");
  assert.match(v.poster, /^blob:.*\.webp$/);
});

test("codec load failure falls back to the other file once", async () => {
  globalThis.SMD_REMOTE_MEDIA_ON = 1;
  const asked = [];
  globalThis.SMD_REMOTE_MEDIA = {
    key: (p) => "app" + p,
    load: (p) => { asked.push(p); return /\.av1\.mp4$/.test(p) ? Promise.reject({ why: "gone" }) : Promise.resolve("blob:" + p); },
  };
  const v = fakeVid(() => "probably"); // picks AV1 first
  PURE.playAnim(v, e);
  await tick();
  assert.ok(asked.some((p) => /\.av1\.mp4$/.test(p)), "AV1 tried");
  assert.match(v.src, /blob:.*(?<!\.av1)\.mp4$/, "fell back to HEVC");
  assert.deepEqual(v.plays, [v.src]);
  v.fire("error"); await tick();
  assert.equal(asked.filter((p) => /\.mp4$/.test(p)).length, 2, "no fallback loop");
});

test("bundled build: plain path, plays immediately", async () => {
  globalThis.SMD_REMOTE_MEDIA_ON = 0;
  globalThis.SMD_REMOTE_MEDIA = { key: () => null, load: () => Promise.reject(new Error("unused")) };
  const v = fakeVid();
  PURE.playAnim(v, e);
  assert.equal(v.src, "/media/anim/proc3d_ophthalmology_goniotomy-barkan-knife.mp4");
  assert.deepEqual(v.plays, [v.src]);
});

test("viewer video tag carries the iOS inline autoplay attributes", () => {
  const src = fs.readFileSync(new URL("../image-library.js", import.meta.url), "utf8");
  assert.match(src, /autoplay loop muted playsinline webkit-playsinline preload="auto"/);
});

test("loading state: orb class clears on playing, returns on waiting", async () => {
  globalThis.SMD_REMOTE_MEDIA_ON = 0;
  globalThis.SMD_REMOTE_MEDIA = { key: () => null, load: () => Promise.reject(new Error("unused")) };
  const v = fakeVid();
  PURE.playAnim(v, e);
  assert.ok(v.parentNode.classes.has("igl-anim-loading"), "loading until playing");
  v.fire("playing");
  assert.ok(!v.parentNode.classes.has("igl-anim-loading"), "orb and watermark suppression end");
  v.fire("waiting");
  assert.ok(v.parentNode.classes.has("igl-anim-loading"), "buffering shows orb again");
});

test("loading CSS: clean orb, watermark hidden while loading", () => {
  const css = fs.readFileSync(new URL("../image-library.css", import.meta.url), "utf8");
  assert.match(css, /\.igl-vstage\.igl-anim-loading \.igl-anim-orb\{opacity:\.9/);
  assert.match(css, /\.igl-vstage\.igl-anim-loading \.smd-wm\{opacity:0!important\}/);
  const src = fs.readFileSync(new URL("../image-library.js", import.meta.url), "utf8");
  assert.match(src, /igl-anim-loading/);
  assert.match(src, /igl-anim-orb/);
});
