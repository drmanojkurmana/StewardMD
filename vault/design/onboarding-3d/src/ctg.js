// Tokós: a CTG monitor. Screen and paper draw the same ten minutes as the question; each transducer has the colour of the trace it records.
import { T, mk, live, sin, canv, ctgAt, FONT, INK, PI } from './kit.js';
const HR = '#7fe3cf', TO = '#ffbf62', SL = .23, W = 640, H = 290, GX = 440, x = m => 14 + m * (GX - 28) / 10, yh = v => 24 + (170 - v) * 2.5, yt = u => 262 - u * 82, deck = z => .19 + (.5 - z) * Math.tan(SL);
// a strip of paper along a path (y, z): time runs along it
export function paper(pts, w, map, n = 60) { const pg = new T.PlaneGeometry(1, w, n, 1), p = pg.attributes.position, path = new T.CatmullRomCurve3(pts.map(([y, z]) => new T.Vector3(0, y, z)), false, 'catmullrom', .4), v = new T.Vector3(); for (let i = 0; i <= n; i++) { path.getPointAt(i / n, v); for (let k = 0; k < 2; k++) p.setXYZ(k * (n + 1) + i, (k ? 1 : -1) * w / 2, v.y, v.z); } pg.computeVertexNormals(); const m = new T.Mesh(pg, new T.MeshStandardMaterial({ map, side: 2, roughness: .85 })); m.castShadow = true; return m; }
export function ctgMonitor() {
  const g = new T.Group(), D = new T.Group(); g.add(D);
  // body: a low sloping desk unit, drawn from the side and pulled out to its width
  const s = new T.Shape(); s.moveTo(.46, 0); s.lineTo(.46, deck(-.46) - .085); s.lineTo(-.46, deck(.46) - .085); s.lineTo(-.46, 0); s.lineTo(.46, 0);
  D.add(mk(b => {
    b.box(1.72, .05, 1.0, '#143433', 0, 0, 0, { r: .02, m: 'gloss' }); b.ext(s, 1.6, '#d9cfb8', -.8, .05, 0, { ry: PI / 2, bv: .035, bs: 4, m: 'gloss' });
    b.box(1.0, .2, .08, '#26302f', 0, .33, -.42, { r: .03, m: 'gloss' }); b.box(1.7, .84, .1, '#d9cfb8', 0, .47, -.46, { r: .045, seg: 5, rx: -.16, m: 'gloss' }); b.box(1.58, .73, .03, '#0b1a1b', 0, .525, -.405, { r: .012, rx: -.16, m: 'gloss' });
    b.box(.74, .02, .035, '#26302f', .4, deck(-.27) + .02, -.27, { rx: SL, r: .006 }); // where the paper comes out
    [[-.58, HR], [-.18, TO]].forEach(([X, c]) => { b.cyl(.052, .05, c, X, .1, .47, { rx: PI / 2, n: 24, m: 'gloss' }); b.cyl(.036, .1, '#26302f', X, .1, .5, { rx: PI / 2, n: 20, m: 'gloss' }); b.tube([[X, .1, .56], [X, .11, .66], [X + .13, .17, .66], [X + .17, deck(.38) + .1, .42], [X + .1, deck(.2) + .09, .24], [X + .04, deck(.12) + .07, .12]], .017, '#26302f', { n: 44, m: 'gloss' }); });
  }));
  // transducers: ultrasound (heart rate) and tocometer (contractions). The pressure button of the tocometer moves with the uterus
  const probe = (X, c, tip) => { const q = new T.Group(); q.position.set(X, deck(.06) + .045, .06); q.rotation.x = SL; D.add(q); q.add(mk(b => { b.lat([[0, 0], [.17, 0], [.19, .02], [.192, .055], [.17, .085], [.1, .1], [0, .1]], '#f7efdf', 0, 0, 0, { n: 56, m: 'gloss', j: 0 }); b.tor(.183, .013, c, 0, .062, 0, { m: 'gloss', n: 56 }); })); const n = mk(b => tip(b)); n.position.y = .1; q.add(n); return n; };
  const us = probe(-.58, HR, b => { b.cyl(.075, .022, HR, 0, 0, 0, { m: 'gloss', n: 36 }); }), toco = probe(-.18, TO, b => { b.cyl(.05, .05, '#26302f', 0, -.02, 0, { n: 28 }); b.lat([[0, 0], [.062, 0], [.066, .012], [.05, .026], [0, .03]], TO, 0, .02, 0, { m: 'gloss', n: 36 }); });
  // paper: green grid, heart rate on the reader's left, contractions on the right, as every machine prints it
  const tx = canv(1024, 256, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); for (let i = 0; i <= 40; i++) { c.strokeStyle = i % 4 ? '#b5dccb' : '#4fa388'; c.lineWidth = i % 4 ? 1 : 2; c.beginPath(); c.moveTo(i * w / 40, 0); c.lineTo(i * w / 40, h); c.stroke(); } for (const [a, z, k] of [[14, 150, 8], [172, 246, 5]]) for (let i = 0; i <= k; i++) { c.strokeStyle = i % 4 ? '#b5dccb' : '#4fa388'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, a + (z - a) * i / k); c.lineTo(w, a + (z - a) * i / k); c.stroke(); } c.fillStyle = '#ffffff'; c.fillRect(0, 152, w, 18); c.fillStyle = INK; for (let i = 0; i < 5; i++) c.fillRect(i * w / 5 + 40, 2, 16, 8); c.lineWidth = 6.5; c.lineJoin = 'round'; c.strokeStyle = INK; for (const f of [(v, u) => 40 + (165 - v) * 1.5, (v, u) => 238 - u * 54]) { c.beginPath(); for (let i = 0; i <= w; i += 2) c.lineTo(i, f(...ctgAt(i / w * 10))); c.stroke(); } }); tx.wrapS = T.RepeatWrapping; tx.repeat.set(-.62, 1);
  const pp = paper([[deck(-.26) + .03, -.27], [deck(-.1) + .055, -.1], [deck(.2) + .055, .2], [deck(.44) + .055, .44], [.17, .57], [.05, .6], [.018, .68], [.012, .8]], .66, tx); pp.position.x = .4; D.add(pp);
  // screen
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), st = new T.CanvasTexture(cv); st.colorSpace = T.SRGBColorSpace; st.anisotropy = 4;
  const sc = new T.Mesh(new T.PlaneGeometry(1.5, 1.5 * H / W), new T.MeshBasicMaterial({ map: st, color: new T.Color(1.25, 1.25, 1.25) })); sc.position.set(0, .89, -.386); sc.rotation.x = -.16; D.add(sc);
  const draw = (m, lag) => { c.fillStyle = '#0b1f20'; c.fillRect(0, 0, W, H); c.strokeStyle = '#1d4040'; c.lineWidth = 2; for (let i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(x(i), 12); c.lineTo(x(i), H - 12); c.stroke(); }
    // the head writes from left to right over the last pass
    const run = (f, col, a, b, al) => { c.globalAlpha = al; c.strokeStyle = col; c.lineWidth = 6; c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (let i = a; i <= b; i += .05) c.lineTo(x(i), f(...ctgAt(i))); c.stroke(); c.globalAlpha = 1; };
    for (const [f, col] of [[v => yh(v), HR], [(v, u) => yt(u), TO]]) { run(f, col, m + .35, 10, lag ? .9 : .34); run(f, col, 0, m, 1); }
    if (lag) { c.strokeStyle = '#ff6a55'; c.lineWidth = 5; c.setLineDash([11, 8]); for (const k of [2, 5, 8]) { c.beginPath(); c.moveTo(x(k), yt(1) - 8); c.lineTo(x(k + .75), yh(122) + 8); c.stroke(); } c.setLineDash([]); }
    const [v, u] = ctgAt(m); c.fillStyle = '#143435'; c.fillRect(GX, 0, W - GX, H); c.textAlign = 'right'; c.font = `700 104px ${FONT}`; c.fillStyle = HR; c.fillText(Math.round(v), W - 18, 122); c.font = `700 84px ${FONT}`; c.fillStyle = TO; c.fillText(Math.round(8 + u * 62), W - 18, 248); st.needsUpdate = true; };
  let was = -1;
  return { g, view: { lo: -.07, pit: .27, w: 2.0, up: .03 }, u(t, p) {
    const m = t * .8 % 10, [v, u] = ctgAt(m), k = Math.floor(t * 15) + (live.a ? .5 : 0); if (k !== was) { was = k; draw(m, !!live.a); } tx.offset.x = -m / 10;
    toco.position.y = .1 + u * .022; us.scale.setScalar(1 + .12 * Math.max(0, sin(t * v / 60 * PI * 2)) + p * .15); D.rotation.y = sin(t * .5) * .1;
  } };
}
