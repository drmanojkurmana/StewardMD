// Takes the app's own swarm stories (onboard-story.js, onboard-tales.js) into the page. The app's files are read, never edited.
// What changes here: the shape sits in the space the text leaves (any screen, sideways too), the colours and font are this page's, and the last screen leads on.
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module';
export function story(here, tools) {
  const root = here + '/../../../', T = createRequire(import.meta.url)(root + 'onboard-tales.js'); let s = readFileSync(root + 'onboard-story.js', 'utf8');
  const swap = (a, b) => { if (s.split(a).length !== 2) throw Error('onboard-story.js has changed, look at: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
  swap('function region(W, H) { var top = H * 0.30,', `function region(W, H) {
    var q = S && S.el, a = q && q.querySelector(".ss-text").getBoundingClientRect(), b = q && q.querySelector(".ss-bot").getBoundingClientRect();
    if (a && W > H * 1.05) return { cx: W * 0.72, cy: H * 0.52, s: Math.min(W * 0.46, H * 0.82) };
    if (a && a.height) { var t0 = a.bottom + 6, b0 = (b.height > 40 ? b.top : H - 34) - 10; return { cx: W / 2, cy: (t0 + b0) / 2, s: Math.max(96, Math.min(W * 0.86, b0 - t0, 640)) }; }
    var top = H * 0.30,`);
  swap('"/mark-white.png"', 'G.SMD_STORY_ART.smd'); swap('"/prepnucleus-logo.png"', 'G.SMD_STORY_ART.prep');
  swap('ink: { bg: "#0a0a0a", glow: "rgba(0,0,0,0)", c: ["#f2f2f0", "#1f9e8a", "#2a2a2a"] }', 'ink: { bg: "#04211f", glow: "rgba(255,191,98,.16)", c: ["#fff3dc", "#ffbf62", "#33625c"] }');
  swap(`var F = "-apple-system,`, `var F = "'Atkinson Hyperlegible Next',-apple-system,`);
  swap('el.className += " ss-light";', ''); // this page has one look
  // the first scene bursts out of the 3D object instead of raining from above
  swap('pal: "night", hap: "land", fx: "rain", hold: 3400', 'pal: "night", hap: "land", fx: "burst", hold: 3400');
  swap(`{ id: "go", lines: ["Let's build your plan."], shape: "logo-prep", pal: "prussian", hap: "bloom", fx: "burst", cta: "Build my plan" }`, `{ id: "go", lines: ["PrepNucleus.", "One tap from your Home screen."], shape: "logo-prep", pal: "prussian", hap: "bloom", fx: "burst", cta: G.SMD_STORY_END[0], more: G.SMD_STORY_END[1] }`);
  swap(`data-ss="done">' + sc.cta + "</button>";`, `data-ss="done">' + sc.cta + "</button>" + (sc.more ? '<button type="button" class="ss-more" data-ss="more">' + sc.more + "</button>" : "");`);
  swap('if (a === "done") return end(false);', 'if (a === "done") return end(false); if (a === "more") { S.answers.more = 1; return end(false); }');
  swap('if (e.key === "ArrowRight" || e.key === " ")', 'e.stopImmediatePropagation(); if (e.key === "ArrowRight" || e.key === " ")'); // the page behind has keys of its own
  s = s.replace(/env\(safe-area-inset-(top|bottom),0px\)/g, (_, k) => `var(--sa${k[0]},env(safe-area-inset-${k},0px))`); // a frame gets no safe areas of its own: the app hands them in
  const tell = {}; for (const [act] of tools) { const l = T.scenesFor('f_' + act); if (l && l.length) tell['f_' + act] = l.map((x, i) => i ? x : { ...x, fx: 'burst' }); }
  return `window.SMD_STORY_END=["",""];window.SMD_STORY_ART={};(function(){var D=${JSON.stringify(tell)};window.SMD_TALES={scenesFor:function(t){return D[t]&&D[t].map(function(x){return x.cta?Object.assign({},x,{cta:SMD_STORY_END[0],more:SMD_STORY_END[1]}):x})}}})();\n` + s;
}
