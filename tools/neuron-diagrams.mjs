// Draws the Neûron lesson pictures from the Lesion Lab's own section art, so a lesson and the lab always show the same
// drawing. Usage: node tools/neuron-diagrams.mjs   (writes neuron/learn/diagrams/*.svg)
import { readFileSync, writeFileSync } from "node:fs";
globalThis.window = globalThis;
await import("../neuron-models/lesion.js"); await import("../neuron-lesion-art.js");
const A = globalThis.NEURON_LESION_ART, { createRequire } = await import("node:module"), M = createRequire(import.meta.url)("../neuron-models/lesion.js");
// The art's rules from neuron.css with the dark palette filled in: an <img> cannot read the app's variables.
const css = readFileSync("neuron.css", "utf8"), vars = Object.fromEntries([...css.slice(css.indexOf(".nrn-root {"), css.indexOf("}")).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
const rules = css.split("\n").filter((l) => /^\.nl-(sec|face|fields) /.test(l)).join("").replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, (m, v) => vars[v] || "sans-serif").replace(/\.nl-(sec|face|fields) /g, "").replace(/, sans-serif, sans-serif/g, ", sans-serif");
const inner = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, ""), box = (svg) => /viewBox="([^"]+)"/.exec(svg)[1];
const place = (svg, x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${box(svg)}">${inner(svg)}</svg>`;
const sec = (l, on, side = "R") => A.section(l, { side, on, t: (x) => x, R: "R", L: "L", label: "" });
const out = (id, body, w = 320, h = 300) => writeFileSync(`neuron/learn/diagrams/${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>${rules}</style><rect width="${w}" height="${h}" fill="#13100a"/>${body}</svg>\n`);
const one = (id, l, on, side) => out(id, place(sec(l, on, side), 0, 0, 320, 300)), four = (id, list) => out(id, list.map((s, i) => place(s, (i % 2) * 160 + 6, (i > 1) * 150 + 6, 148, 138)).join(""));
const at = (spot, side) => ({ spot, side });
four("ne1-three-questions", [sec("deep"), sec("pons"), sec("cord"), sec("plexus", null, "L")]);
one("ne1-motor-path", "deep", at("capsule", "L")); one("ne1-feeling-paths", "cord", at("cord-hemi", "R")); one("ne1-cortex-or-capsule", "cortex", at("mca-sup", "L"), "L"); one("ne1-visual-path", "visual", at("chiasm", "R"));
const F = M.lesion("facial", "L", "late"); out("ne1-forehead", place(A.face(F, { act: "brows", eyes: M.eyes(F, "C"), label: "" }), 0, 0, 260, 260), 260, 260);
four("ne1-cord-patterns", ["cord-hemi", "cord-anterior", "cord-central", "cord-posterolateral"].map((s) => sec("cord", at(s, "R"))));
one("ne1-cauda", "root", at("cauda", "R")); one("ne1-root-or-nerve", "plexus", null, "L");
const both = sec("medulla", at("medulla-lateral", "R")), z = /<g transform="matrix[^>]*><path class="zo[^>]*><\/g>/.exec(sec("medulla", at("medulla-medial", "L")))[0];
out("ner1-brainstem-rule", place(both.replace("</svg>", z + "</svg>"), 0, 0, 320, 300));
const G = M.lesion("one-half", "R", "late"); out("ner1-gaze", ["R", "C", "L"].map((g, i) => place(A.face(G, { act: "rest", eyes: M.eyes(G, g), label: "", id: g }).replace("30 14 260 260", "92 84 136 58"), 45, 6 + i * 98, 230, 92)).join(""));
one("ner1-plexus-foot-drop", "plexus", at("plexus-lower", "L"), "L");
