/* Neûron Lesion Lab drawings: the sections a learner cuts, and the patient. Original line art, no data files. ES5.
   Sections look like myelin-stained slides: white matter dark, grey matter pale. The front of the body is at the top and
   the patient's right is on the left of the picture, as on a scan. Shapes are drawn for the picture's left half (the
   patient's right) and mirrored. Browser: window.NEURON_LESION_ART. */
(function (G) {
  "use strict";
  var W = 320, H = 300;
  function mir(s) { return '<g transform="matrix(-1 0 0 1 ' + W + ' 0)">' + s + "</g>"; }
  function two(s) { return s + mir(s); }
  function p(cls, d, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || "") + "/>"; }
  function el(cls, x, y, rx, ry, rot) { return '<ellipse class="' + cls + '" cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + (ry == null ? rx : ry) + '"' + (rot ? ' transform="rotate(' + rot + " " + x + " " + y + ')"' : "") + "/>"; }

  /* ---------- sections: base drawing, and zones {spot: path on the patient's right, or whole for midline} ---------- */
  var HEMI = "M160 16C118 12 78 36 58 80C40 120 36 172 50 214C63 253 100 284 142 286C152 286 158 283 160 278";
  var LAT = "M40 176C24 158 20 126 34 98C50 62 92 36 142 30C196 24 252 44 280 88C298 116 302 150 288 172C278 188 258 192 240 188C228 206 200 216 172 214C146 216 116 224 92 212C74 204 70 190 78 180C64 184 50 184 40 176Z";
  var SEC = {
    cortex: { lateral: true, base: p("wm", LAT) + p("stem", "M196 210C204 232 206 254 202 282L232 282C234 252 238 226 244 200Z") + p("cbl", "M206 214C214 196 246 190 270 198C288 206 290 226 274 240C254 254 222 250 210 236C204 228 203 221 206 214Z") +
        p("fol", "M212 222C236 212 262 212 282 218M212 230C236 222 262 224 280 230M220 240C238 234 256 236 270 240") +
        p("sul", "M78 180C96 166 122 160 150 158C176 154 204 142 224 126M160 34C158 54 170 72 162 92C156 110 162 126 170 148M134 34C130 54 142 74 134 96C130 112 136 128 144 142M188 34C190 54 200 72 194 92C190 108 194 118 200 128M58 74C80 74 96 86 122 84M38 112C62 104 88 116 118 112M44 142C70 132 96 144 126 134M206 70C228 74 244 84 262 104M214 108C232 110 246 122 254 140M252 66C250 86 262 104 282 110M94 194C120 180 160 180 206 164M110 208C140 196 178 198 222 178M236 150C250 152 262 160 268 174M106 52C104 60 108 68 116 72"),
      zones: { "mca-sup": "M52 88C84 66 116 56 148 52C158 76 160 118 168 148C140 158 108 160 80 172C58 160 44 122 52 88Z", aca: "M58 72C82 44 128 30 164 29C200 28 226 36 246 50C214 46 176 46 140 50C106 54 78 62 58 72Z", parietal: "M172 52C204 50 236 60 256 84C262 104 254 122 238 134C222 140 200 146 176 148C168 120 164 84 172 52Z", temporal: "M88 184C120 172 176 162 224 142C240 156 240 178 226 192C190 208 138 214 104 208C88 202 82 194 88 184Z", occipital: "M262 92C286 108 300 142 288 170C278 186 262 188 248 184C242 164 246 144 252 128C260 116 264 104 262 92Z" } },
    deep: { base: two(p("wm", HEMI) + p("gm-line", HEMI) + p("sul", "M58 80C68 88 80 88 90 82M46 120C58 122 66 130 72 128M42 158C56 158 74 146 90 150M50 214C64 208 72 212 82 206M78 252C86 242 98 242 106 232M112 28C112 42 122 50 120 60M140 286C136 272 142 262 138 250M82 50C90 58 92 66 102 70")) +
        p("sul", "M160 16V84M160 216V278") +
        two(p("vent", "M158 100C148 88 134 86 128 94C134 106 146 114 158 124Z") + p("gm", "M125 97C117 104 118 116 127 123C136 129 146 129 154 125C142 117 131 108 125 97Z") + p("gm", "M116 128C98 132 87 150 91 172C104 170 121 158 127 145C126 137 122 130 116 128Z") + p("fol", "M109 131C104 142 104 154 106 166M118 130C116 140 116 150 117 159") +
          el("gm", 140, 170, 15, 25, 20) + p("vent", "M118 206C108 212 100 226 104 240C114 236 124 222 128 210C126 204 122 203 118 206Z") + p("cap", "M112 106C120 120 131 131 135 143C131 160 119 178 106 194")) + p("vent", "M158 140C157 156 157 172 158 188H162C163 172 163 156 162 140Z"),
      zones: { capsule: { d: "M135 145C131 160 119 178 106 194", w: 15 }, thalamus: "M146 146C158 154 158 180 148 192C138 198 126 194 125 182C125 166 134 150 146 146Z" } },
    visual: { base: two(el("eye-w", 78, 44, 25) + p("eye-i", "M61 27A25 25 0 0 1 95 27C86 35 70 35 61 27Z") + p("ret", "M56 54A25 25 0 0 0 100 54") + p("tract", "M88 66C104 90 132 104 152 122") + p("tract", "M150 126C136 142 122 156 112 172") + el("gm", 108, 178, 9, 7, -40) + p("rad", "M104 182C78 190 74 226 104 250C122 262 138 266 150 268M106 184C92 200 96 230 118 246C130 256 142 262 150 266") + p("wm", "M158 240C142 238 126 250 128 268C132 284 148 290 158 286Z")) + p("chi", "M146 116C154 122 166 122 174 116L178 130C168 124 152 124 142 130Z"),
      zones: { "optic-nerve": { d: "M90 69C104 88 126 101 142 113", w: 18 }, chiasm: { d: "M144 124H176", w: 24, mid: true } } },
    midbrain: { base: two(p("wm", "M160 104C152 92 140 76 116 70C92 68 74 88 70 116C66 150 78 182 100 204C116 220 140 222 160 218Z") + p("ped", "M150 94C140 78 122 72 104 78C86 88 78 106 78 122C96 116 128 112 150 94Z") + p("sn", "M154 104C136 120 104 126 80 134C80 142 84 146 90 146C116 142 142 132 157 114Z") + el("gm", 132, 154, 15) + el("gm", 151, 180, 5, 8, -18) + p("nv", "M150 176C142 156 142 124 156 104M156 104C154 92 148 80 144 62") + p("fol", "M106 200C114 192 126 192 134 200")) + el("gm", 160, 196, 15, 13) + el("vent", 160, 196, 4, 4.5),
      zones: { weber: "M154 104C140 74 118 66 102 76C82 88 76 108 77 126C94 134 118 130 138 122C146 118 152 112 154 104Z" } },
    pons: { base: two(p("wm", "M160 62C118 56 78 70 66 104C60 126 44 134 34 158C40 178 66 188 92 190C112 200 134 212 160 212Z") + p("fol", "M70 108C100 98 132 98 160 100M66 124C98 114 132 114 160 116M72 140C100 130 132 130 160 132") + el("ped", 132, 108, 12, 9) + el("ped", 118, 122, 9, 7) + el("ped", 143, 122, 8, 6) + el("tractd", 142, 154, 14, 6) + el("gm", 144, 196, 6, 5) + el("gm", 116, 172, 7, 9) + p("nv", "M114 168C118 180 132 184 146 188C152 190 150 202 142 202M112 178C100 184 88 186 74 194M142 196C134 174 128 140 124 62") + p("nv2", "M155 190V204")) + p("vent", "M118 208C138 200 182 200 202 208C186 228 134 228 118 208Z"),
      zones: { "pons-ventral": "M150 72C120 66 88 78 78 102C70 124 74 148 92 164C106 176 124 174 128 162C126 146 142 140 150 130Z", "one-half": "M157 184C142 180 130 184 132 196C134 206 146 206 157 203Z", mlf: { d: "M154 188V203", w: 9 } } },
    medulla: { base: two(p("wm", "M160 78C150 66 130 66 122 80C114 92 104 92 94 106C80 128 74 160 86 186C96 206 122 214 160 210Z") + p("ped", "M157 82C148 70 130 72 126 86C126 100 142 106 157 102Z") + p("oli", "M118 100C102 104 96 122 104 136C112 146 126 144 130 134C122 136 112 130 112 120C112 110 122 108 130 112C130 104 126 99 118 100Z") + p("tractd", "M157 108H147C145 128 146 150 150 166H157Z") + el("gm", 150, 194, 5) + el("gm", 128, 162, 5, 7) + p("gm", "M94 158C88 170 92 186 102 192C108 184 106 166 100 158Z") + p("tractd", "M86 142C82 150 84 158 90 160C96 156 96 146 92 140Z") + el("gm", 132, 194, 7, 5) + p("ped", "M96 192C104 206 122 210 132 206C126 198 110 190 96 192Z") + p("nv", "M149 190C140 160 136 120 124 96")) + p("vent", "M130 212C146 202 174 202 190 212C174 222 146 222 130 212Z"),
      zones: { "medulla-lateral": "M96 134C84 146 78 172 88 188C98 204 124 210 138 202C142 190 136 168 130 152C120 142 108 138 96 134Z", "medulla-medial": "M157 78C146 68 130 70 124 84C126 100 140 104 143 116C142 140 144 172 148 198H157Z" } },
    cerebellum: { base: two(p("cbl", "M160 118C140 108 104 104 74 118C42 134 28 172 40 206C54 244 104 262 160 250Z") + p("fol", "M160 134C124 122 84 126 54 150M160 148C124 138 84 142 46 166M160 162C126 154 84 158 42 182M160 178C128 172 88 176 42 198M160 194C130 190 92 194 48 214M160 210C132 208 98 212 58 228M160 226C136 226 108 230 76 242") + p("gm", "M112 160C100 160 94 170 100 180C110 186 124 180 128 170C126 162 120 160 112 160Z") + p("wm", "M160 34C130 30 104 44 98 68C96 88 110 104 134 110C144 112 152 112 160 112Z")) + p("vent", "M146 112C154 106 166 106 174 112C170 124 150 124 146 112Z") + p("verm", "M150 122C146 160 146 210 152 250H168C174 210 174 160 170 122Z"),
      zones: { cerebellum: "M144 124C112 110 78 118 58 140C38 166 38 204 58 226C82 248 118 252 146 246C140 208 140 160 144 124Z" } },
    cord: { base: two(p("wm", "M157 92C132 78 92 90 74 124C60 156 70 196 104 214C126 224 146 224 160 218Z") + p("gm", "M160 142C148 142 138 138 130 126C122 114 104 112 100 126C98 140 112 150 118 160C120 178 108 194 98 206C106 210 112 208 116 202C128 186 136 170 160 164Z") + p("root", "M106 116C92 100 72 90 44 84M104 208C90 218 68 226 46 226") + el("root", 60, 224, 13, 9, -10)) + p("sul", "M160 92V136M160 172V218") + el("vent", 160, 153, 2.5, 3),
      zones: {
        "cord-hemi": "M158 92C132 80 94 92 76 124C62 156 72 194 104 212C126 222 146 222 158 217Z",
        "cord-complete": { d: "M160 90C132 78 92 90 74 124C60 156 70 196 104 214C140 226 180 226 216 214C250 196 260 156 246 124C228 90 188 78 160 90Z", mid: true },
        "cord-anterior": { d: "M160 90C132 78 92 90 74 124C64 150 70 178 84 196C104 190 118 176 126 160C146 168 174 168 194 160C202 176 216 190 236 196C250 178 256 150 246 124C228 90 188 78 160 90Z", mid: true },
        "cord-central": { d: "M124 148C130 136 146 134 160 136C174 134 190 136 196 148C198 162 184 172 160 172C136 172 122 162 124 148Z", mid: true },
        "cord-posterolateral": { d: "M160 178C146 176 130 188 118 206C126 220 146 222 160 218C174 222 194 220 202 206C190 188 174 176 160 178ZM74 150C70 172 80 192 98 204C108 190 116 176 112 162C102 156 88 150 74 150ZM246 150C250 172 240 192 222 204C212 190 204 176 208 162C218 156 232 150 246 150Z", mid: true } } },
    root: { base: (function () {
        var s = "", i, y; // the spine from behind the patient would swap sides, so this is the front view like every other picture
        for (i = 0; i < 4; i++) { y = 18 + i * 25; s += p("bone", "M136 " + y + "H184C187 " + (y + 6) + " 187 " + (y + 12) + " 184 " + (y + 18) + "H136C133 " + (y + 12) + " 133 " + (y + 6) + " 136 " + y + "Z") + '<text x="160" y="' + (y + 13) + '">' + ["C5", "C6", "C7", "T1"][i] + "</text>"; }
        s += p("brk", "M146 122L160 130L174 122");
        for (i = 0; i < 3; i++) { y = 140 + i * 36; s += p("bone", "M126 " + y + "H194C198 " + (y + 8) + " 198 " + (y + 18) + " 194 " + (y + 27) + "H126C122 " + (y + 18) + " 122 " + (y + 8) + " 126 " + y + "Z") + '<text x="160" y="' + (y + 18) + '">' + ["L3", "L4", "L5"][i] + "</text>"; }
        s += p("bone", "M122 250H198C194 268 178 286 160 292C142 286 126 268 122 250Z") + '<text x="160" y="268">S</text>';
        return s + two(p("rootl", "M136 40C116 44 96 48 60 56M136 65C112 74 92 82 60 92M136 90C112 104 92 114 60 126M124 169C104 180 88 192 70 210M124 206C100 222 84 240 70 262M126 244C108 260 98 276 92 292"));
      })(),
      zones: { "root-c7": { d: "M134 64C112 74 92 82 62 92", w: 15 }, "root-l5": { d: "M122 207C100 222 84 240 72 260", w: 15 }, "root-s1": { d: "M124 246C110 260 100 274 94 290", w: 15 }, cauda: { d: "M146 178C150 206 150 238 154 276M160 176V282M174 178C170 206 170 238 166 276", w: 12, mid: true } } },
    plexus: { mirror: true, base: p("bone", "M20 20H52V282H20Z") + ["C5", "C6", "C7", "C8", "T1"].map(function (t, i) { return '<text x="36" y="' + (52 + i * 48) + '">' + t + "</text>"; }).join("") +
        p("nerve", "M52 48C84 50 104 58 122 72M52 96C84 94 104 86 122 72M52 144H128M52 192C84 194 104 204 122 216M52 240C84 238 104 230 122 216M122 72C160 76 176 84 204 84M128 144C160 142 178 112 204 84M122 216C160 214 176 204 204 200M122 72C156 92 176 120 206 150M122 216C156 196 176 172 206 150M128 144C160 144 186 146 206 150M204 84C236 80 264 74 300 66M204 84C230 98 240 120 262 138M204 200C230 180 242 158 262 138M262 138H300M204 200C240 206 268 212 300 216M206 150C236 160 262 172 300 180M206 150C234 146 262 116 300 100"),
      text: [["musculocutaneous", 60], ["axillary", 95], ["median", 132], ["radial", 175], ["ulnar", 211]],
      zones: { "plexus-upper": { d: "M58 48C84 51 104 58 122 72C104 86 84 94 58 96M122 72C132 73 142 75 152 78", w: 16 }, "plexus-lower": { d: "M58 192C84 194 104 204 122 216C104 230 84 238 58 240M122 216C134 215 144 213 154 211", w: 16 } } }
  };
  // The part of the drawing board each small section fills.
  var VB = { midbrain: [45, 40, 230, 196], pons: [20, 34, 280, 206], medulla: [56, 44, 208, 182], cerebellum: [16, 14, 288, 256], cord: [28, 56, 264, 190] };
  function zone(level, spot, side, cls, attrs) {
    var S = SEC[level], z = S.zones[spot]; if (!z) return "";
    var o = typeof z === "string" ? { d: z } : z, s = '<path class="' + cls + (o.w ? " s" : "") + '" d="' + o.d + '"' + (o.w ? ' style="stroke-width:' + (cls === "hit" ? Math.max(o.w, 26) : cls === "zt" ? o.w + 5 : o.w) + 'px"' : "") + (attrs || "") + "/>";
    if (o.mid || S.lateral || S.mirror) return s;
    return side === "L" ? mir(s) : s;
  }
  /* section(level, {side, on: {spot, side}, truth: {spot, side}, tap: act}) */
  function section(level, o) {
    var S = SEC[level], V = VB[level] || [0, 0, W, H], flip = (S.lateral || S.mirror) && o.side === "R", inner = S.base, k = Object.keys(S.zones), hit = "";
    // A side view faces the way that side of the head faces; the plexus runs outwards from the spine.
    if (o.tap) k.forEach(function (z) { var mid = S.zones[z].mid, sides = mid || S.lateral || S.mirror ? [o.side] : ["R", "L"]; sides.forEach(function (s) { hit += zone(level, z, s, "hit", ' data-act="' + o.tap + '" data-o="' + z + '" data-s="' + s + '"'); }); });
    // Large zones first, so a small zone drawn over them can still be tapped.
    if (o.truth && SEC[level].zones[o.truth.spot]) inner += zone(level, o.truth.spot, o.truth.side, "zt");
    if (o.on && SEC[level].zones[o.on.spot]) inner += zone(level, o.on.spot, o.on.side, "zo" + (o.on.bad ? " bad" : ""));
    inner += hit;
    var body = flip ? mir(inner).replace(/<text x="([\d.]+)"([^>]*)>/g, function (m, x, r) { return '<text x="-' + x + '"' + r + ' transform="scale(-1 1)">'; }) : inner, lab = "";
    if (S.text) lab = S.text.map(function (t) { return '<text class="nm ' + (flip ? "s" : "e") + '" x="' + (flip ? 16 : 304) + '" y="' + (t[1] + (t[1] > 0 ? -6 : 0)) + '">' + o.t(t[0]) + "</text>"; }).join("");
    if (!S.lateral && !S.mirror) lab += '<text class="rl s" x="' + (V[0] + 6) + '" y="' + (V[1] + 18 * V[2] / 320) + '" style="font-size:' + (14 * V[2] / 320).toFixed(1) + 'px">' + o.R + '</text><text class="rl e" x="' + (V[0] + V[2] - 6) + '" y="' + (V[1] + 18 * V[2] / 320) + '" style="font-size:' + (14 * V[2] / 320).toFixed(1) + 'px">' + o.L + "</text>";
    return '<svg class="nl-sec sec-' + level + '" viewBox="' + V.join(" ") + '" role="img" aria-label="' + o.label + '">' + body + lab + "</svg>";
  }
  function thumb(level) { var S = SEC[level]; return '<svg class="nl-sec th" viewBox="' + (VB[level] || [20, 10, 280, 285]).join(" ") + '" aria-hidden="true">' + (S ? S.base.replace(/<text[^>]*>[^<]*<\/text>/g, "") : level === "nerve" ? NERVETH : "") + "</svg>"; }
  var NERVETH = '<path class="nerve" d="M160 20C150 70 172 110 152 160C140 196 160 230 150 285M156 90C190 110 210 120 240 124M152 160C120 176 100 180 76 206M150 214C180 230 196 240 220 270"/>';

  /* ---------- the face. S: signs from the model, o: {look: C|R|L|U|D, act: rest|brows|teeth|tongue|ah, eyes: model.eyes} ---------- */
  function face(S, o) {
    var e = o.eyes, act = o.act, s = "";
    function px(side) { return side === "R" ? -1 : 1; } // patient's right is on the left of the picture
    function weak(side, part) { var f = S.face[side]; return f === "whole" || (part === "low" && f === "lower"); }
    s += p("sh", "M34 300C44 262 92 250 122 240V214H198V240C228 250 276 262 286 300Z") + p("neck", "M124 212C124 236 132 252 160 254C188 252 196 236 196 212Z") + p("ear", "M80 124C66 118 62 134 68 150C72 166 80 172 86 168M240 124C254 118 258 134 252 150C248 166 240 172 234 168") +
      p("skin", "M160 34C112 34 82 64 82 118C82 170 104 232 160 238C216 232 238 170 238 118C238 64 208 34 160 34Z") + p("hair", "M80 122C72 64 104 22 160 22C216 22 248 64 240 122C234 96 226 78 210 68C176 76 132 74 112 66C94 78 86 98 80 122Z");
    ["R", "L"].forEach(function (d) {
      var x = 160 + px(d) * 36, up = act === "brows" && !weak(d, "up") ? 9 : 0, droop = weak(d, "up") ? 4 : 0, y = 122, id = "nc" + d + (o.id || "");
      if (act === "brows" && !weak(d, "up")) s += p("wr", "M" + (x - 22) + " 84Q" + x + " 78 " + (x + 22) + " 84M" + (x - 20) + " 92Q" + x + " 87 " + (x + 20) + " 92");
      s += p("brow", "M" + (x - 22) + " " + (108 - up + droop) + "Q" + x + " " + (97 - up + droop) + " " + (x + 22) + " " + (107 - up + droop));
      var pt = S.ptosis[d], wide = act === "brows" && !pt ? 2 : 0, top = pt === 2 ? 0.8 : pt === 1 ? -5 : -10.5 - wide, bot = weak(d, "up") ? 10 : 8;
      var lid = "M" + (x - 19) + " " + y + "Q" + x + " " + (y + top * 2 - (pt === 2 ? -12 : 0)) + " " + (x + 19) + " " + y + "Q" + x + " " + (y + bot * 2) + " " + (x - 19) + " " + y + "Z";
      if (pt === 2) s += p("lidc", "M" + (x - 19) + " " + y + "Q" + x + " " + (y - 22) + " " + (x + 19) + " " + y + "Q" + x + " " + (y + 14) + " " + (x - 19) + " " + y + "Z") + p("lash", "M" + (x - 19) + " " + y + "Q" + x + " " + (y + 14) + " " + (x + 19) + " " + y);
      if (pt === 2 && !o.lift) { s += ""; }
      else {
        if (pt === 2) lid = "M" + (x - 19) + " " + y + "Q" + x + " " + (y - 21) + " " + (x + 19) + " " + y + "Q" + x + " " + (y + 16) + " " + (x - 19) + " " + y + "Z";
        var g = e[d], cx = x - g.h * 9.5, cy = y - 0.5 - g.v * 5.5, r = S.pupil[d] === "small" ? 1.9 : S.pupil[d] === "large" ? 5.4 : 3.3;
        s += '<clipPath id="' + id + '"><path d="' + lid + '"/></clipPath>' + p("wh", lid) + '<g clip-path="url(#' + id + ')"><g class="gz' + (g.beats ? " beats" + (g.h > 0 ? " l" : " r") : "") + '"><circle class="iris" cx="' + cx + '" cy="' + cy + '" r="8.6"/><circle class="pup" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/><circle class="gl" cx="' + (cx + 2.6) + '" cy="' + (cy - 2.8) + '" r="1.5"/></g></g>' + p("lash", lid.replace(/Q[^Q]*Z$/, ""));
      }
    });
    s += p("nose", "M154 128C152 146 146 158 146 166C150 172 156 172 160 172C164 172 170 172 174 166");
    ["R", "L"].forEach(function (d) { if (!weak(d, "low")) s += p("fold", "M" + (160 + px(d) * 20) + " 166Q" + (160 + px(d) * 31) + " 178 " + (160 + px(d) * (act === "teeth" ? 38 : 31)) + " " + (act === "teeth" ? 190 : 192)); });
    function cor(d) { var w = weak(d, "low"); return act === "teeth" ? (w ? [22, 206] : [33, 190]) : act === "ah" || act === "tongue" ? (w ? [19, 206] : [22, 198]) : (w ? [23, 204] : [23, 197]); }
    var a = cor("R"), b = cor("L"), xa = 160 - a[0], xb = 160 + b[0];
    if (act === "teeth") s += p("mouth", "M" + xa + " " + a[1] + "Q160 196 " + xb + " " + b[1] + "Q160 " + (weak("R", "low") || weak("L", "low") ? 218 : 226) + " " + xa + " " + a[1] + "Z") + p("teeth", "M" + (xa + 5) + " " + (a[1] + 1.5) + "Q160 197.5 " + (xb - 5) + " " + (b[1] + 1.5) + "Q160 209 " + (xa + 5) + " " + (a[1] + 1.5) + "Z");
    else if (act === "ah" || act === "tongue") {
      s += p("mouth", "M" + xa + " " + a[1] + "Q160 186 " + xb + " " + b[1] + "Q160 " + (act === "ah" ? 238 : 226) + " " + xa + " " + a[1] + "Z");
      if (act === "ah") { // the palate lifts towards the good side; the uvula follows it
        var pr = S.palate.R, pl = S.palate.L, u = pr ? 7 : pl ? -7 : 0;
        s += p("pal", "M142 206Q" + (pr ? "150 206" : "150 197") + " " + (160 + u) + " 200Q" + (pl ? "170 206" : "170 197") + " 178 206") + p("uv", "M" + (160 + u) + " 200q-3 6 0 10q3 -4 0 -10");
      } else { // the tongue goes to the weak side
        var tw = S.tongue.R ? -15 : S.tongue.L ? 15 : 0;
        s += p("tong", "M148 204C147 214 " + (150 + tw) + " 226 " + (160 + tw) + " 228C" + (170 + tw) + " 226 173 214 172 204Q160 199 148 204Z") + p("tl", "M160 205Q" + (160 + tw * 0.4) + " 214 " + (160 + tw * 0.8) + " 221");
      }
    } else s += p("lip", "M" + xa + " " + a[1] + "Q160 203 " + xb + " " + b[1]);
    return '<svg class="nl-face" viewBox="30 14 260 260" role="img" aria-label="' + o.label + '">' + s + "</svg>";
  }

  /* Visual fields as the patient sees them: each eye's circle, lost parts dark, the centre kept or not. */
  function fields(S, o) {
    function one(eye, x) {
      var q = { "upper-R": [1, -1], "lower-R": [1, 1], "upper-L": [-1, -1], "lower-L": [-1, 1] }, s = el("fo", x, 60, 46), k;
      S.fields[eye].forEach(function (f) { k = q[f]; s += p("fl", "M" + x + " 60V" + (60 + k[1] * 46) + "A46 46 0 0 " + (k[0] * k[1] > 0 ? 0 : 1) + " " + (x + k[0] * 46) + " 60Z"); });
      if (S.spared && S.fields[eye].length) s += el("fs", x, 60, 8);
      return s + p("fx", "M" + (x - 46) + " 60H" + (x + 46) + "M" + x + " 14V106") + '<circle class="fd" cx="' + x + '" cy="60" r="1.6"/><text x="' + x + '" y="124">' + (eye === "R" ? o.R : o.L) + "</text>";
    }
    return '<svg class="nl-fields" viewBox="0 0 240 130" role="img" aria-label="' + o.label + '">' + one("L", 60) + one("R", 180) + "</svg>"; // the patient's own view: left eye on the left
  }

  /* ---------- the body: the CC0 MakeHuman figure made for Anaesthetica. Red is shading, green the dermatome code times 8,
     blue the highlight, alpha the outline; code 0 above the neck is the face. The app colours each pixel. ---------- */
  var LEV = ["C2", "C3", "C4", "C5", "C6", "C7", "C8"], i;
  for (i = 1; i <= 12; i++) LEV.push("T" + i); for (i = 1; i <= 5; i++) LEV.push("L" + i); for (i = 1; i <= 5; i++) LEV.push("S" + i);
  var cache = {};
  function pix(view, base) {
    if (!cache[view]) cache[view] = new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { var c = G.document.createElement("canvas"); c.width = im.width; c.height = im.height; var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); res({ w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }); };
      im.onerror = function () { cache[view] = null; rej(new Error("body")); };
      im.src = base + "body/derm-" + view + ".webp";
    });
    return cache[view];
  }
  // Skin supplied by single nerves: part of a dermatome picture, by view, level codes and height (fractions of the figure).
  var PATCH = {
    radial: { back: { lv: ["C6", "C7"], y: [0.455, 0.53] } }, ulnar: { front: { lv: ["C8"], y: [0.455, 0.6] }, back: { lv: ["C8"], y: [0.455, 0.6] } },
    median: { front: { lv: ["C6", "C7"], y: [0.476, 0.6], thumb: { y: [0.438, 0.46], x: 0.135 } } }, peroneal: { front: { lv: ["L5"], y: [0.72, 1] } }, feet: { front: { lv: ["L4", "L5", "S1"], y: [0.86, 1] }, back: { lv: ["L4", "L5", "S1", "S2"], y: [0.86, 1] } }
  };
  function paintBody(cv, view, base, map, patches, col) { // map: {R: {V, C2..}, L}, 0..2; col: {skin, lost} rgb
    return pix(view, base).then(function (P) {
      if (!cv.isConnected) return; cv.width = P.w; cv.height = P.h;
      var g = cv.getContext("2d"), out = g.createImageData(P.w, P.h), o = out.data, d = P.d, n = P.w * P.h, i, t, c, side, v, f, sk = col.skin, lo = col.lost, x, y;
      for (i = 0; i < n; i++) {
        t = i * 4; if (!d[t + 3]) continue; x = i % P.w; y = (i - x) / P.w;
        side = (view === "front") === (x < P.w / 2) ? "R" : "L"; c = Math.min(29, Math.round(d[t + 1] / 8)); v = 0;
        if (map) v = c ? map[side][LEV[c - 1]] : y < P.h * 0.15 ? map[side].V : 0;
        if (patches) patches.forEach(function (q) { var a = PATCH[q.id][view]; if (a && q.side === side && c && a.lv.indexOf(LEV[c - 1]) >= 0 && (y >= a.y[0] * P.h && y <= a.y[1] * P.h || a.thumb && y >= a.thumb.y[0] * P.h && y <= a.thumb.y[1] * P.h && Math.min(x, P.w - x) >= a.thumb.x * P.w && Math.min(x, P.w - x) < 0.2 * P.w)) v = 2; });
        f = d[t] / 255 * 1.12; var m = v === 2 ? 1 : v === 1 ? (((x + y) >> 2) % 2 ? 0.95 : 0.25) : 0;
        o[t] = (sk[0] * (1 - m) + lo[0] * m) * f + d[t + 2] * 0.8; o[t + 1] = (sk[1] * (1 - m) + lo[1] * m) * f + d[t + 2] * 0.82; o[t + 2] = (sk[2] * (1 - m) + lo[2] * m) * f + d[t + 2] * 0.88; o[t + 3] = d[t + 3];
      }
      g.putImageData(out, 0, 0);
    });
  }
  // Where the examiner's numbers go on the front figure, for the patient's right (fractions); the left mirrors in x.
  var AT = {
    shoulderAbd: [0.2, 0.2], elbowFlex: [0.155, 0.3], elbowExt: [0.02, 0.33], wristExt: [0.03, 0.425], fingerExt: [-0.01, 0.485], fingerFlex: [0.115, 0.53], fingerAbd: [0.0, 0.545], thumbAbd: [0.21, 0.485],
    hipAbd: [0.25, 0.455], hipFlex: [0.4, 0.5], kneeExt: [0.36, 0.62], kneeFlex: [0.24, 0.69], ankleDorsi: [0.36, 0.8], ankleInvert: [0.4, 0.87], ankleEvert: [0.2, 0.87], toeExt: [0.31, 0.955], anklePlantar: [0.19, 0.95],
    biceps: [0.14, 0.3], triceps: [0.02, 0.335], supinator: [0.07, 0.4], knee: [0.34, 0.68], ankle: [0.33, 0.88], plantar: [0.25, 0.975]
  };
  // Nerve lines over the figure for the nerve picker (front view, patient's right).
  var NLINE = { facial: "M196 118C186 128 188 146 204 158M192 134H212", radial: "M136 268C112 330 98 380 78 440C66 480 52 530 44 576", median: "M150 280C136 350 112 420 84 500C74 536 66 566 62 600", ulnar: "M156 290C150 360 124 430 92 510C78 550 60 590 50 626", peroneal: "M178 790C150 810 146 830 152 850C158 920 164 990 158 1090C154 1120 146 1140 140 1160" };
  G.NEURON_LESION_ART = { SEC: SEC, section: section, thumb: thumb, face: face, fields: fields, paintBody: paintBody, AT: AT, PATCH: PATCH, NLINE: NLINE };
})(typeof window !== "undefined" ? window : this);
