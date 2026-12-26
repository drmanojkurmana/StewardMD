/* Living tissue for organ models, used by AnatoScale (anatoscale.mjs). The recipes and the shader are in tissue-core.mjs.
   A corner carries color.r the light that reaches it, g how near a vessel lies (fat gathers there), b edge or hollow (made by
   atlas-pipeline/anatoscale_organs.py). Sizes in a recipe are for models in cm; unit scales them. */
import * as THREE from './vendor/three/three.module.min.js';
import { detailTile } from './otos-larynx.mjs';
import { dress, recipe, material } from './tissue-core.mjs';
export { recipe };
let tile = null;
const plainTile = () => { const t = detailTile(); t.anisotropy = 1; return t; }; // seen square on nearly everywhere: sharper sampling cost much and showed nothing
/* Seen from outside a closed part needs its front only. Pulled apart, alone or see-through, the inside of a piece shows too. */
export function bothSides(m, on) { const s = on || THIN.test(m.userData.key || '') ? THREE.DoubleSide : THREE.FrontSide; if (m.side !== s) { m.side = s; m.needsUpdate = true; } }
const THIN = /^(tricuspid|mitral|pulmonary|aorticValve|muscles|artbranch|veinbranch)$/;
export function tissueMaterial(key, opts = {}) { const m = dress(THREE, new THREE.MeshPhysicalMaterial({ color: 0xffffff, side: THREE.FrontSide, ...material(key), ...(opts.far ? { clearcoat: 0 } : {}) }), key, tile || (tile = plainTile()), opts); m.userData.key = key; bothSides(m, false); return m; }
