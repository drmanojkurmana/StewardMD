// The skin example: measures shared by the picture and the 3D model. The pictures themselves are painted by paint-skin.js and stored in gen.js.
const { PI, sin, cos, min, max } = Math;
// outline of the mole, radius by angle, shared by the lens, the picture and the 3D surface
export const edge = a => 1 + .17 * sin(2 * a + .5) + .11 * sin(3 * a + 1.1) + .06 * sin(5 * a + 2) + .035 * sin(9 * a);
// field of view 14 mm. FIELD is the mean radius as a share of the picture; WIDTH is the true side-to-side width in mm of the outline drawn
export const FIELD = .25, MM = 14, SPAN = (() => { let a = 9, b = -9, c = -9; for (let i = 0; i < 720; i++) { const t = i / 360 * PI, q = FIELD * edge(t); a = min(a, q * cos(t)); b = max(b, q * cos(t)); c = max(c, q * sin(t)); } return { left: .5 + a, right: .5 + b, bottom: .5 + c, mm: Math.round((b - a) * MM) }; })();
// HAIRS: where follicles open, as a share of the picture's width, and which way each hair leans; the 3D hairs grow from the same points
export const HAIRS = [[.12, 1], [.42, 1], [.76, -1]];
