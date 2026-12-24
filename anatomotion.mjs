/* AnatoMotion: real 3D muscles that contract and move the bones (upper limb, lower limb, back and trunk, head and neck).
   Loaded on first open by anatomotion-loader.js (window.ANATOMOTION stub), which this module replaces.

   Data (atlas-pipeline/anatomotion_build.py, anatomotion_facts.py):
     anatomotion/upper-limb.json       manifest: rig (21 segments, joints with pivot + axes), bones, muscles, arteries
     anatomotion/upper-limb.<sha>.bin.gz  geometry: int16 positions, indices, skin weights, attachment glow lists
     anatomotion/muscles.json          facts (origin, insertion, nerve, roots, blood, actions, clinical, daily, gym), roles
   Bones ride rigidly on their segment. Muscles and arteries are skinned over the segments they cross (up to 4 per
   vertex), so a muscle shortens and lengthens as its bones move; the belly also thickens with effort (GPU bulge).
   Geometry is BodyParts3D (CC BY 4.0, DBCLS); latissimus dorsi is Z-Anatomy (CC BY-SA 4.0). The credit is shown only
   behind the small i button (owner rule). Nerves are drawn from Z-Anatomy and skinned like the arteries; the chosen muscle's nerve lights up with its parent
   trunk back to the plexus. Nerves with no model (phrenic, ansa cervicalis, dorsal rami and a few more) keep the name and roots. */
import * as THREE from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from './vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/three/addons/postprocessing/OutputPass.js';

const G = window;
const DATA = '/anatomotion/';
const REMOTE = 'https://stewardmd.in/anatomotion/';
const ROOTS = ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1'];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = () => { try { return G.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const DEG = Math.PI / 180;

/* ---------------------------------------------------------------- movements
   Angles in degrees per joint.dof (manifest joints). `base` is held, `to` is reached at the top of the movement.
   Rest pose is the anatomical position (palm forward), with the elbow a little bent so it reads as relaxed. */
const REST = { 'elbow.flex': 8 };
// Rest pose per limb: the leg stands with the knee just off full lock.
const RESTS = { upper_limb: REST, lower_limb: { 'knee.flex': 4 }, trunk: {}, head_neck: {} };
// head and neck (joints of head-neck.json): v_<c7..c3, axis>.flex / .lat / .rot; aa.rot (atlas on the dens); ao.flex / .lat
// (skull on the atlas); tmj.open, tmj_p.prot, tmj_s.side (chin to the left); hy.elev, lx.elev (about 1 cm per degree);
// rib1/rib2.elev; face markers mouth.smile / .down / .wide, lip_up.up, lip_lo.down / .out, chin.up, brow.up / .down_in,
// nose.down (each about 1 cm per degree)
const CERV = ['c7', 'c6', 'c5', 'c4', 'c3', 'axis'];
const NECK = (dof, a, extra) => { const o = {}; CERV.forEach(v => { o['v_' + v + '.' + dof] = a; }); return Object.assign(o, extra || {}); };
// back and trunk (joints of trunk.json): v_<vertebra>.flex / .lat / .rot, one per vertebra L5 to T1; <side>r<n>.elev, one per rib;
// stern.elev; dome.desc (the central tendon of the diaphragm, about 2 cm down per degree)
const LUMB = ['l5', 'l4', 'l3', 'l2', 'l1'], THOR = ['t12', 't11', 't10', 't9', 't8', 't7', 't6', 't5', 't4', 't3', 't2', 't1'];
const SPINE = (dof, l, t) => { const o = {}; LUMB.forEach(v => { o['v_' + v + '.' + dof] = l; }); THOR.forEach(v => { o['v_' + v + '.' + dof] = t; }); return o; };
const RIBS = (k, extra) => { const o = {}; const a = [4, 8, 8, 8, 8, 8, 8, 8, 8, 8, 5, 5];
  for (let n = 1; n <= 12; n++) { o['rr' + n + '.elev'] = a[n - 1] * k; o['lr' + n + '.elev'] = a[n - 1] * k; }
  return Object.assign(o, extra || {}); };
const BREATH_IN = RIBS(1, Object.assign({ 'stern.elev': 4, 'dome.desc': 0.9 }, SPINE('flex', 0, -0.4)));
const FING = (mcp, pip, dip) => { const o = {}; for (const f of [2, 3, 4, 5]) { o['mcp' + f + '.flex'] = mcp; o['pip' + f + '.flex'] = pip; o['dip' + f + '.flex'] = dip; } return o; };
const MOVES = {
  shrug: { to: { 'sc.elev': 11 } },
  depress: { to: { 'sc.elev': -6 } },
  protract: { to: { 'sc.prot': 14, 'gh.flex': 10 } },
  retract: { to: { 'sc.prot': -12 } },
  // Raising the arm also lifts the clavicle and turns the scapula up (scapulohumeral rhythm), so the acromion rises.
  sh_flex: { to: { 'gh.flex': 115, 'ac.uprot': 35, 'sc.elev': 12 } },
  // Extension is shown the way it works in life: pulling the raised arm down and back (rowing, a pull-down).
  sh_ext: { base: { 'gh.flex': 100, 'ac.uprot': 28, 'sc.elev': 10 }, to: { 'gh.flex': -30, 'ac.uprot': 0, 'sc.elev': 0 } },
  sh_abd: { to: { 'gh.abd': 105, 'ac.uprot': 45, 'gh.lrot': 25, 'sc.elev': 14 } },
  sh_add: { base: { 'gh.abd': 90, 'ac.uprot': 35, 'sc.elev': 12 }, to: { 'gh.abd': 0, 'ac.uprot': 0, 'sc.elev': 0 } },
  sh_medrot: { base: { 'elbow.flex': 90, 'rui.pron': 70 }, to: { 'gh.lrot': -60 } },
  sh_latrot: { base: { 'elbow.flex': 90, 'rui.pron': 70 }, to: { 'gh.lrot': 55 } },
  el_flex: { to: { 'elbow.flex': 140 } },
  el_ext: { base: { 'elbow.flex': 140 }, to: { 'elbow.flex': 5 } },
  supinate: { base: { 'elbow.flex': 90, 'rui.pron': 85 }, to: { 'rui.pron': 0 } },
  pronate: { base: { 'elbow.flex': 90 }, to: { 'rui.pron': 85 } },
  wr_flex: { base: { 'elbow.flex': 25 }, to: { 'wrist.flex': 65 } },
  wr_ext: { base: { 'elbow.flex': 25 }, to: { 'wrist.flex': -55 } },
  wr_raddev: { base: { 'elbow.flex': 25 }, to: { 'wrist.uldev': -18 } },
  wr_uldev: { base: { 'elbow.flex': 25 }, to: { 'wrist.uldev': 30 } },
  fist: { base: { 'elbow.flex': 30 }, to: Object.assign(FING(85, 100, 65), { 'cmc.flex': 25, 'tmcp.flex': 40, 'tip.flex': 45 }) },
  fing_ext: { base: Object.assign({ 'elbow.flex': 30 }, FING(35, 45, 25)), to: FING(-8, 0, 0) },
  pip_flex: { base: { 'elbow.flex': 30 }, to: FING(10, 95, 0) },
  dip_flex: { base: { 'elbow.flex': 30 }, to: FING(40, 90, 70) },
  tabletop: { base: { 'elbow.flex': 30 }, to: FING(80, 0, 0) },
  spread: { base: { 'elbow.flex': 30 }, to: { 'mcp2.abd': 14, 'mcp4.abd': 10, 'mcp5.abd': 20 } },
  close: { base: { 'elbow.flex': 30, 'mcp2.abd': 14, 'mcp4.abd': 10, 'mcp5.abd': 20 }, to: { 'mcp2.abd': 0, 'mcp4.abd': 0, 'mcp5.abd': 0 } },
  th_flex: { base: { 'elbow.flex': 30 }, to: { 'cmc.flex': 25, 'tmcp.flex': 50, 'tip.flex': 60 } },
  th_ext: { base: { 'elbow.flex': 30 }, to: { 'cmc.flex': -22, 'tmcp.flex': -8, 'tip.flex': -12 } },
  th_abd: { base: { 'elbow.flex': 30 }, to: { 'cmc.abd': 40 } },
  th_add: { base: { 'elbow.flex': 30, 'cmc.abd': 35 }, to: { 'cmc.abd': -4, 'cmc.flex': 8 } },
  oppose: { base: { 'elbow.flex': 30 }, to: { 'cmc.abd': 35, 'cmc.flex': 45, 'tmcp.flex': 25, 'tip.flex': 15, 'mcp5.flex': 35, 'pip5.flex': 20 } },
  hook_grip: { base: { 'elbow.flex': 30 }, to: Object.assign(FING(20, 90, 70), { 'cmc.flex': 10, 'tmcp.flex': 15, 'tip.flex': 20 }) },
  power_grip: { base: { 'elbow.flex': 30 }, to: Object.assign(FING(85, 100, 65), { 'cmc.flex': 25, 'tmcp.flex': 40, 'tip.flex': 45, 'wrist.flex': -20 }) },
  precision_grip: { base: { 'elbow.flex': 30 }, to: { 'mcp2.flex': 45, 'pip2.flex': 50, 'dip2.flex': 30, 'mcp3.flex': 55, 'pip3.flex': 60, 'dip3.flex': 35, 'cmc.abd': 35, 'cmc.flex': 45, 'tmcp.flex': 25, 'tip.flex': 15 } },
  // lower limb (joints of lower-limb.json: hip, knee, ankle, subtalar, mtp1, ip1, mtp)
  hip_flex: { to: { 'hip.flex': 95, 'knee.flex': 85 } },
  hip_ext: { base: { 'hip.flex': 45, 'knee.flex': 10 }, to: { 'hip.flex': -15, 'knee.flex': 4 } },
  hip_abd: { to: { 'hip.abd': 40 } },
  hip_add: { base: { 'hip.abd': 35 }, to: { 'hip.abd': -8 } },
  hip_medrot: { base: { 'hip.flex': 60, 'knee.flex': 90 }, to: { 'hip.lrot': -35 } },
  hip_latrot: { base: { 'hip.flex': 60, 'knee.flex': 90 }, to: { 'hip.lrot': 40 } },
  knee_flex: { to: { 'knee.flex': 120, 'hip.flex': 10 } },
  // the seated leg extension: the hip stays bent and the knee straightens
  knee_ext: { base: { 'hip.flex': 60, 'knee.flex': 100 }, to: { 'knee.flex': 0 } },
  ankle_df: { to: { 'ankle.df': 20 } },
  ankle_pf: { to: { 'ankle.df': -45 } },
  invert: { base: { 'ankle.df': -10 }, to: { 'subtalar.inv': 25 } },
  evert: { to: { 'subtalar.inv': -15 } },
  toe_flex: { to: { 'mtp1.flex': 30, 'ip1.flex': 35, 'mtp.flex': 40 } },
  toe_ext: { to: { 'mtp1.flex': -40, 'mtp.flex': -35 } },
  hx_flex: { to: { 'mtp1.flex': 25, 'ip1.flex': 45 } },
  hx_ext: { to: { 'mtp1.flex': -45, 'ip1.flex': -10 } },
  // back and trunk
  trunk_flex: { to: SPINE('flex', 6, 3) },
  trunk_ext: { base: SPINE('flex', 5, 2.4), to: SPINE('flex', -3, -0.5) },
  side_bend: { to: SPINE('lat', 5, 2) },
  rot_r: { to: SPINE('rot', 1, 3) },
  rot_l: { to: SPINE('rot', -1, -3) },
  inhale: { to: BREATH_IN },
  exhale: { base: RIBS(0.4, { 'stern.elev': 1.6, 'dome.desc': 0.35 }), to: RIBS(-0.55, Object.assign({ 'stern.elev': -2, 'dome.desc': -0.45 }, SPINE('flex', 1, 0.5))) },
  brace: { to: RIBS(-0.15, { 'dome.desc': 0.25 }) },
  pf_lift: { to: {} },
  // head and neck
  neck_flex: { to: NECK('flex', 7, { 'ao.flex': 8 }) },
  neck_ext: { to: NECK('flex', -7, { 'ao.flex': -10 }) },
  neck_lat: { to: NECK('lat', 6, { 'ao.lat': 4 }) },
  head_rot_r: { to: NECK('rot', 3, { 'aa.rot': 35 }) },
  head_rot_l: { to: NECK('rot', -3, { 'aa.rot': -35 }) },
  nod_back: { to: { 'ao.flex': -15 } },
  deep_breath: { to: { 'rib1.elev': 6, 'rib2.elev': 6 } },
  jaw_open: { to: { 'tmj.open': 26, 'hy.elev': -0.3 } },
  jaw_close: { base: { 'tmj.open': 24 }, to: { 'tmj.open': 0 } },
  jaw_fwd: { to: { 'tmj_p.prot': 0.6 } },
  jaw_back: { base: { 'tmj_p.prot': 0.6 }, to: { 'tmj_p.prot': -0.15 } },
  jaw_left: { to: { 'tmj_s.side': 6 } },
  swallow: { to: { 'hy.elev': 1.5, 'lx.elev': 0.8 } },
  hyoid_down: { base: { 'hy.elev': 1.5, 'lx.elev': 0.8 }, to: { 'hy.elev': -0.3, 'lx.elev': 0 } },
  smile: { to: { 'mouth.smile': 0.9 } },
  sad: { to: { 'mouth.down': 0.6 } },
  lip_up: { to: { 'lip_up.up': 0.5 } },
  lip_down: { to: { 'lip_lo.down': 0.5 } },
  pout: { to: { 'chin.up': 0.4, 'lip_lo.out': 0.3 } },
  grin: { to: { 'mouth.wide': 0.8 } },
  brow_up: { to: { 'brow.up': 0.9 } },
  frown: { to: { 'brow.down_in': 0.5, 'nose.down': 0.3 } },
  eyes_shut: { to: {} },
  purse: { to: {} },
  nostrils: { to: {} },
};
const DUR = 4.6;
// 0 to 1 and back: up 1.8 s, hold 0.6 s, down 1.6 s, rest 0.6 s. Returns { k, phase }.
function curve(t) {
  if (t < 1.8) return { k: ease(t / 1.8), ph: 1 };
  if (t < 2.4) return { k: 1, ph: 2 };
  if (t < 4.0) return { k: 1 - ease((t - 2.4) / 1.6), ph: 3 };
  return { k: 0, ph: 0 };
}
// Which part of the limb a movement needs on screen.
const MOVE_FRAME = { shoulder_girdle: 'shoulder', shoulder: 'shoulder', arm: 'arm', forearm: 'forearm', hand: 'hand',
  gluteal: 'hip', hip_front: 'hip', thigh: 'thigh', leg: 'leg', foot: 'foot',
  abdomen: 'abdomen', thorax: 'chest', back: 'trunk', pelvic_floor: 'pelvis',
  neck_front: 'neck', neck_back: 'neck', hyoid: 'throat', jaw: 'head', face: 'face' };
// Segments each frame keeps on screen, per limb (segment order of the limb's manifest).
const FRAME_SEGS = {
  upper_limb: { shoulder: [1, 2, 3, 4, 5], arm: [2, 3, 4], forearm: [3, 4, 5], hand: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] },
  lower_limb: { hip: [0, 1], thigh: [1, 2], leg: [2, 3], foot: [3, 4, 5, 6] },
  // trunk: 0 pelvis, 1-17 L5 to T1, 18-29 right ribs, 30-41 left ribs, 42 sternum, 43 central tendon
  trunk: { trunk: rng(0, 42), chest: rng(6, 42), abdomen: rng(0, 11).concat(rng(24, 29), rng(36, 41)), pelvis: [0, 1] },
  // head and neck: 0 base, 1-2 right 1st and 2nd ribs, 3-9 C7 to atlas, 10 skull, 11 mandible, 12 hyoid, 13 larynx, 14-19 face markers
  head_neck: { neck: rng(0, 10), throat: [6, 7, 11, 12, 13], head: [10, 11], face: [11].concat(rng(14, 19)) },
};
function rng(a, b) { const o = []; for (let i = a; i <= b; i++) o.push(i); return o; }
const LIMB_DEFAULT = {
  upper_limb: { pack: 'upper-limb.json', roots: ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1'], first: 'biceps_brachii', noun: 'arm' },
  lower_limb: { pack: 'lower-limb.json', roots: ['L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3'], first: 'gluteus_maximus', noun: 'leg' },
  // the trunk spans the whole cord: its strip shows only the stretch around each muscle's roots (rootsHtml)
  trunk: { pack: 'trunk.json', roots: ['C3', 'C4', 'C5', 'C6', 'C7', 'C8'].concat(rng(1, 12).map(i => 'T' + i), rng(1, 5).map(i => 'L' + i), rng(1, 5).map(i => 'S' + i)),
    window: true, first: 'rectus_abdominis', noun: 'trunk' },
  head_neck: { pack: 'head-neck.json', roots: rng(1, 8).map(i => 'C' + i).concat(['T1', 'T2']), window: true, first: 'sternocleidomastoid', noun: 'head and neck' },
};
const LIMB_NAME = { upper_limb: 'Upper limb', lower_limb: 'Lower limb', trunk: 'Back and trunk', head_neck: 'Head and neck' };

/* ---------------------------------------------------------------- state */
const S = {
  open: false, from: 'home', view: 'home', tab: 'learn', sel: null, move: null, playing: true, t: 0, k: 0, ph: 0, scrub: false,
  nerve: false, artery: false, ctx: true, labels: true, test: null, sheet: false, q: '', boneTip: null,
  speed: 1, dir: 1, ghost: false, synergists: true, shape: false, surface: false, body: false, bodyNote: '',
  homeTab: 'muscles', openBone: null, plateScope: 'muscle', exp: { format: 'gif', loops: 1, labels: true, crop: 'full' },
  bg: (() => { try { return G.localStorage.getItem('smd_am_bg') === 'white' ? 'white' : 'dark'; } catch (e) { return 'dark'; } })()
};
let F = null, FM = {}, M = null, BUF = null;          // facts, facts by id, manifest and geometry of the limb on screen
const PACKS = {};                                     // limb id -> { M, BUF, p } (each limb is its own 3D pack)
let LIMB = 'upper_limb';                              // limb whose pack M / BUF point at
function limbOf(id) { const f = FM[id]; return (f && f.limb) || 'upper_limb'; }
function limbInfo(l) { const x = F && F.limbs && F.limbs.find(z => z.id === l); return Object.assign({ id: l }, LIMB_DEFAULT[l] || LIMB_DEFAULT.upper_limb, x || {}); }
function useLimb(l) { const P = PACKS[l]; LIMB = l; M = P ? P.M : null; BUF = P ? P.BUF : null; }
let root = null, eng = null;                          // DOM root, 3D engine (made on first viewer open)
let dataP = null;

/* ---------------------------------------------------------------- data */
/* Signed server files go through the WebView's own fetch on the phone, never the CapacitorHttp bridge: the bridge hands
 * every body back as text, which corrupts binary data (remote-media.js does the same). The bank answers the app's
 * origin with CORS headers (functions/_prep_bank_gate.js). Local bundle files keep the default fetch. */
function webFetch() { return typeof G.CapacitorWebFetch === 'function' ? G.CapacitorWebFetch.bind(G) : G.fetch.bind(G); }
function fetchBytes(url, onp, headers) {
  return (headers ? webFetch() : G.fetch.bind(G))(url, headers ? { method: 'GET', headers, cache: 'no-store', credentials: 'omit' } : undefined).then(r => {
    if (!r || !r.ok) { const e = new Error('http ' + (r && r.status)); e.status = r && r.status; throw e; }
    const total = +r.headers.get('content-length') || 0;
    if (!r.body || !r.body.getReader) return r.arrayBuffer();
    const rd = r.body.getReader(), parts = []; let got = 0;
    const pump = () => rd.read().then(({ done, value }) => {
      if (done) { const out = new Uint8Array(got); let o = 0; for (const c of parts) { out.set(c, o); o += c.length; } return out.buffer; }
      parts.push(value); got += value.length; if (onp) onp(got, total); return pump();
    });
    return pump();
  });
}
function gunzip(buf, raw) {
  if (buf.byteLength === raw) return Promise.resolve(buf);
  const h = new Uint8Array(buf, 0, 2);
  if (!(h[0] === 0x1f && h[1] === 0x8b)) return Promise.reject(new Error('not gzip'));
  if (typeof G.DecompressionStream === 'undefined') return Promise.reject(new Error('This phone cannot unpack the 3D data.'));
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(out => {
    if (out.byteLength !== raw) throw new Error('3D data size mismatch');
    return out;
  });
}
function json(name) {
  return G.fetch(DATA + name).then(r => { if (!r.ok) throw 0; return r.json(); })
    .catch(() => G.fetch(REMOTE + name).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }));
}
function loadFacts() {
  if (F) return Promise.resolve(F);
  return json('muscles.json').then(d => { F = d; FM = {}; d.muscles.forEach(m => { FM[m.id] = m; }); return F; });
}
/* The 3D geometry is NOT in the app or in git (owner 2026-12-18: "loads from server only on app so no one can steal
 * it"). It lives on R2 and comes through the signed-in bank route, /api/prep/bank/app/anatomotion/<pack>, with the
 * same signed headers as the PrepNucleus files (prep-bank-client.js), then stays on the phone in the Cache API (the pack
 * name carries its content hash, so a cached copy never goes stale). A test build that has the pack beside the
 * manifest (pipeline output, or the anatomotion-ui workflow) reads it from there first. */
const BANK = 'app/anatomotion/', CACHE = 'smd-anatomotion-v1';
let clientP = null;
function bankClient() {   // prep-bank-client.js loads with PrepNucleus; AnatoMotion may open first (same as kb-figure.js)
  if (G.PREP_BANK_CLIENT) return Promise.resolve(G.PREP_BANK_CLIENT);
  if (clientP) return clientP;
  const d = G.document;
  if (!d || !d.head) return Promise.resolve(null);
  clientP = new Promise(res => {
    const s = d.createElement('script');
    s.src = '/prep-bank-client.js?v=img3-sso1'; s.async = true;
    s.onload = () => res(G.PREP_BANK_CLIENT || null);
    s.onerror = () => { clientP = null; res(null); };
    d.head.appendChild(s);
  });
  return clientP;
}
function bankPack(name, onp) {
  return bankClient().then(C => bankPackWith(C, name, onp));
}
function bankPackWith(C, name, onp) {
  const p = BANK + name, key = 'https://stewardmd.in/api/prep/bank/' + p;
  const open = () => (G.caches && G.caches.open ? G.caches.open(CACHE).catch(() => null) : Promise.resolve(null));
  return open().then(c => (c ? c.match(key).catch(() => null) : Promise.resolve(null)).then(hit => {
    if (hit) return { buf: hit.arrayBuffer(), save() {}, drop() { if (c) c.delete(key).catch(() => {}); } };
    if (!C || !C.signRequestHeaders) { const e = new Error('no bank client'); e.status = 401; throw e; }
    const hosts = (C.mediaHosts && C.mediaHosts()) || [];
    if (!hosts.length) hosts.push(String(G.SMD_API_BASE || '').replace(/\/$/, ''));
    let i = 0, renewed = false;
    const next = () => {
      const host = hosts[i++];
      return C.signRequestHeaders(p).then(h => fetchBytes(host + '/api/prep/bank/' + p, onp, h)).catch(e => {
        /* A refused session or token (expired while the phone slept, or minted before an account switch) is renewed
         * once from the one sign-in (smd-sso.js) before the screen may say "sign in". */
        if (e && e.status === 401 && !renewed && G.SMD_SSO && G.SMD_SSO.signedIn && G.SMD_SSO.signedIn()) {
          renewed = true; i--;
          if (C.clearSession) C.clearSession();
          if (G.SMD_IDTOKEN_CLEAR) G.SMD_IDTOKEN_CLEAR();
          return next();
        }
        if (C.mediaHostFailed && !(e && (e.status === 401 || e.status === 403 || e.status === 429))) C.mediaHostFailed(host);
        if (i >= hosts.length || e.status === 401 || e.status === 403 || e.status === 429) throw e;
        return next();
      });
    };
    return next().then(b => ({
      buf: Promise.resolve(b),
      save() { if (c) c.put(key, new Response(b.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {}); },
      drop() {},
    }));
  }));
}
function loadGeometry(onp, limb) {
  limb = limb || LIMB;
  const P = PACKS[limb] || (PACKS[limb] = {});
  if (P.p) return P.p;
  P.p = json(limbInfo(limb).pack).then(man => {
    P.M = man;
    const fromBank = () => bankPack(man.bin, onp).then(r => r.buf.then(b => gunzip(b, man.bytes)).then(out => { r.save(); return out; }, e => { r.drop(); throw e; }));
    return fetchBytes(DATA + man.bin, onp).then(b => gunzip(b, man.bytes)).catch(fromBank);
  }).then(b => { P.BUF = b; if (limb === LIMB) { M = P.M; BUF = b; } return P; }, e => { P.p = null; throw e; });
  return P.p;
}

/* Body surface pack (Phase 3 render route): CC0 MakeHuman core body and hands, posed and rigged onto the
 * same segment rig (atlas-pipeline/anatomotion_surface_build.py, anatomotion/surface-provenance.md).
 * Server only like every pack: manifest in git, geometry from the bank, cached, never in the OTA bundle. */
const SURF = { p: null, man: null, buf: null };
function loadSurface() {
  if (SURF.p) return SURF.p;
  SURF.p = json('surface.json').then(man => {
    SURF.man = man;
    const fromBank = () => bankPack(man.bin).then(r => r.buf.then(b => gunzip(b, man.bytes)).then(out => { r.save(); return out; }, e => { r.drop(); throw e; }));
    return fetchBytes(DATA + man.bin).then(b => gunzip(b, man.bytes)).catch(fromBank);
  }).then(b => { SURF.buf = b; return SURF; }, e => { SURF.p = null; throw e; });
  return SURF.p;
}
function buildSurface(E) {
  const man = SURF.man, e = man && man.limbs[LIMB];
  if (!e || E.bodyMesh) return !!E.bodyMesh;
  const q = new Uint16Array(SURF.buf, e.pos, e.n * 3), lo = man.qlo, hi = man.qhi, pos = new Float32Array(e.n * 3);
  const sc = [(hi[0] - lo[0]) / 65535, (hi[1] - lo[1]) / 65535, (hi[2] - lo[2]) / 65535];
  for (let i = 0; i < e.n; i++) { pos[i * 3] = lo[0] + q[i * 3] * sc[0]; pos[i * 3 + 1] = lo[1] + q[i * 3 + 1] * sc[1]; pos[i * 3 + 2] = lo[2] + q[i * 3 + 2] * sc[2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(e.it === 'u2' ? new Uint16Array(SURF.buf, e.idx, e.ni).slice() : new Uint32Array(SURF.buf, e.idx, e.ni).slice(), 1));
  const ib = new THREE.InterleavedBuffer(new Uint8Array(SURF.buf, e.skin, e.n * 8).slice(), 8);
  g.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(ib, 4, 0, false));
  g.setAttribute('skinWeight', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
  g.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xc9976f, roughness: 0.62, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.7, sheen: 0.25, sheenColor: 0xffd9b0 });
  const mesh = new THREE.SkinnedMesh(g, mat);
  mesh.bindMode = THREE.DetachedBindMode;
  E.bodyBones = M.segs.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
  E.bodySkeleton = new THREE.Skeleton(E.bodyBones, M.segs.map(() => new THREE.Matrix4()));
  mesh.bind(E.bodySkeleton, new THREE.Matrix4());
  mesh.frustumCulled = false; mesh.name = 'body-surface'; mesh.userData = { kind: 'body' };
  E.bodyPivots = e.pivots; E.bodyW = M.segs.map(() => new THREE.Matrix4()); E.bodyMesh = mesh;
  E.rig.add(mesh);
  return true;
}
function ensureSurface(E) {
  if (!S.body || !E || !E.built) return;
  if (buildSurface(E)) { E.dirtyPose = true; applyLook(E); return; }
  S.bodyNote = 'Loading the body surface...';
  loadSurface().then(() => {
    if (!E.built) return;
    S.bodyNote = '';
    if (buildSurface(E)) { E.dirtyPose = true; applyLook(E); }
    renderPanel();
  }).catch(() => {
    S.body = false;
    S.bodyNote = 'The body surface is not available yet. Check your connection and tap Body surface again.';
    if (E.built) applyLook(E);
    renderPanel();
  });
}

/* ---------------------------------------------------------------- DOM shell */
function ico(name) { return '<span class="am-ic" aria-hidden="true">' + name + '</span>'; }
function rootEl() {
  if (root) return root;
  root = document.createElement('div');
  root.id = 'amRoot'; root.className = 'am-root';
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'AnatoMotion');
  root.innerHTML = '<div class="am-home" id="amHome"></div><div class="am-viewer" id="amViewer"></div><div class="am-sheet" id="amSheet" aria-hidden="true"></div>';
  document.body.appendChild(root);
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); back(); } });
  return root;
}
const $ = id => root && root.querySelector('#' + id);

function regionName(r) { const x = F && F.regions.find(z => z.id === r); return x ? x.name : r; }
function hasMesh(id) { const P = PACKS[limbOf(id)], man = P && P.M; return !man || !!(man.muscles.find(m => m.id === id) || {}).mesh; }

/* ---------- module home */
function homeHtml() {
  return '<div class="am-top">' +
      '<span class="am-logo" aria-hidden="true"><img src="data:image/webp;base64,UklGRigPAABXRUJQVlA4IBwPAADwQACdASrAAMAAPikUiEKhoSEUWnT0GAKEpu4XKQ2Jgf2TsvLV9v/tH7PfkN87df/m/6cf4j8leqmN56xe237H/A/uD/hPhF6jP0p/o/cA/V3/Df1f+5/8b+t9xbzAfzf+o/6r+0fvn8xv92/ar3RegB/VP771oHoI/s96Zf7NfCD+z//p/zfwKfzj+9/9P8/9lz8n/1/tT/tH1R9Sr7AaBX8a+qH4T+2ft/yE8AL8X/oX+v3icAH1u/4nhlfzvoH4gH6W/3/jIuKvuAfyL+b/9D+ze6v/Sf+T/DeeX88/wv/g/xfwDfyz+uf7b87u+p6Kv7MF6l1VHCgHMtAsKD35WZFe93bNix1VoGxvx//9aslcvBI6a3/Sj9B36Mgb3sZrlzRqYrevoGqCu8dPmRoV9gth6dNJeJTEY1XUG2hoqbwYo1MkOw1tB3r5d6ScH7zo4+84aRkKiLxxwgcXa+p3wuN8ZibTPFA2LzkjfmbnFrUjE/oHPzFEyVMIofOYypZhsW3Pjx75Zoxojfs3jSGekY+HV0kmYK/0+ntSbaEoB6tiEwZ5RP8IwXz+PPtjTS/BqB3ooY5CcCr3mJwm5IDkBNYRiv9eWs8IrVvlDDiPYFKyt9EHhykIiK5pt/aguAo9RW5Y/8uQVon7LzmVqrr5ePYFli+oIaArmUABGi+D9wIPb5AFgfRdyBscKAcyugAA/v/Mcug18j2qsxQhuAAwAACRBe7Bw8t3Zp4BEv+0D/TCvh5Rt8X9TyyvvT0O/4fUjtfe5sAbByeV2YuGOkcypxDrOBIPOWkmmJbIde/r76HflzFwWX38p2FiQmYPQKcO7QfXcHWN+bxAgKTuRmpKM2sRUOaNTeDMIuWJJPMsCr3PiVrOGvWEASj0LJm7mJQb1emARsMXgz0RQ03BrPWPgeDJPAIHf8srdRtVcTtB5/UItAy7ecWwR8KHnPyccqVhWThJS43ojvj5Fn638XMTI3KX4xrA4FZQE3ImVUIgm7/iXvyLo5HiMiMp/+3LgfwC1/8kGZqt1FYs/5crGbe9nF+zuCOXLeaj95ajehECOxvW1lSQGchUgFkcCzI7dIxcVzgYexsZ7bLmBKSNa7U2oOuWaxjN+MS3/DSItTeKKPIiP24OWzWWWb1G6PlsBoa46y6G61BeocUi1tlF1BP65MMd1sw7dz603RyEmNwTGtQcAQwFHXgbnRM3c14zYHEt0JrsWyRlwUoazHJxcnUCKemLnEk259F/VCEy0e5x2i0eSKUxQf6xpGP4B+yWrt1Su7aZD+KWTOyvubzDzXtj7+rSmsByLN1QbJTvvA29grGRuLcyXw59/oM6lN6yNCP50d1a67nf9fBtqCIIRtP946uO76p0fgX9NS0E98EirFBpQAUBww5NN9Uv75UAr1ItMaBuHtnlPngKTRlUfp0WVchfnNYTEoZX4nx6lDTzQunCjIPvoJ+DiBu8UKMQdYn1fhhIXj/U5xs55SibLGPVBBpTdlrPmWsC8Xlg1f1ef5sd+Wi2VhDQGWk/6zbhdwPEL7GmhGrGEbqZ9SiUU3sMSnPB/9kSOVOtxWXpl7JAs2YpElVBduDk0pyNkxhVFW0ogvFMgAyX57ihzLO6GubXNBF35JufprrgjD/KIrRmeGI0xgTBVuMgJfU2tJUCTgHeX60XIyrsC/kTdiALY8I0a6TPnl5WCgAs/A1EryqU8c8pNi++2lylUSY9LvSENblONJQ4kvS0ekVRiGTlr7wPYcAmLdz1NP3X4tjm25mZaydQnw+BZij9BSA3LcorzX9yafj18T2x1eF3hXzIyJsOu+NYbbc32CdoeYwD1e3Vd8/OqCy3UvEMui+5McAMlVI/4XKeAwOo5EUp9m5Tu/2WqIZuhAQnJOFMyWb0E3pMlm8SBfHwI2dwZr8dsfY10PWHjRLFWV7bVF2KPtdbuu7magGg6nrKzeuf4LsEpyd+biIx5y208RcJAVKAMZsj/VN9ws/3sN/t0Yv71fIz+Gri6appt5lWkEPrO08vH4dIC6MYRFYdPQ1iCFWxFNns4/Cg1jUADjDI7cZNxb8wk3oNkP8A9bx8FpVIIAxqGV6vq4ROS4ZmTCg9yLt3NkQxvhah01ZMdu8OF0Qr09MaGAeP7Q4r5kj3LUybQASly8tA/YXcVJD0VbXJRrRxZdBshd8bO3czvjKPzLVfH8pQlML23oHEX/wWmDaTfQ1vC/lvu6cxDwl1mdDEQpdy3ObkcMEiTHPjqldNO4X8dnlp/Rnp7eJ36lBNG0WIDNkcgq6UXEdkrqZ+3oWRV9e22ICr46qaGTe2V5U31FtZ+4fn3QaBAmaW3TvIS314TXlQ0g6f0kyOcl/8rPJ8wWBeHYlnMHp8YyMEvun302Loj3FRTXPgVTMS3c88fQl0LyJmbIdHRRMlHz0yY4S+4QPsqUKgTLAyGJdZu0XNO0Cf8tIc/NXsHtxBIWiS0ZD5Pq1m3o7O4fY7JxWc56SBXG+/JzQ4C1zGC/0ldrJwwbRJIdTT7ta9MtQau/WAtPho2Q/7W5dF3bTO+uuX56z4lgWd3ezYI5Nq5F4kKvZxnFLsAY9KW1BncA6P+bSBdIwn2eqpDrLtqUzTJJQqzj9PN9A1fB0o7R+/cNJzcIBZ69dDjzyY/4qVeNoNGoqex2wS6eK+evEPbE6GzmWKmNPnkEaLJ8Y5K9inZAtCMmLvRH8eO/36FC+JwI5eQi91PSUhIrvdfcmTnf7SXMsqWsXh7XbLFa3FZl84Mv4jvQ4twOz/ahD5e4nkeVnBiPWEF63chzI/FcdlL27IaQWTBt3HZHegNq6G8FISDPGIf5Tr5iZ0mPb6LV8ZxzsFbBxYEU/xikJ/OirlaxkPgVPxkiubfRY+fnfLC5A+rh7xNzLsV3rOeE2/P91KwlFHSUV88lJSE5pbYOBd5q3IHISur3MotGq4w9Yxqa53Krs6aMogDiNmwlZrf2cYNRHp9AcfZwu5YLzUt5D+tvkIatipCTOhyyHqJ+cUHQ5vNGPH//hb57BcSeuDkcMAc6bv/H6lMarQZL18oFeMa8WFSLXJlOJ+Bl/yDTrM+Yj9N+gIPkChRFqxxEv9MnSdQgvUZQshUkaMcTIP1ZX2SpNfQDl9+cELLLRSfxS5g6jV5Yf1ahQyEO/ZoHZ615OjgpUf4wTLi43jcpZ9vAaCwP8q7YPUeXCHVhh5sTRqgDNAUxsjq7sXo3I8ACEnHqAh5L/qQpRjkhIiJX3S6xuRbL4BTXfgv54iBFAlril001mjdmTpXUuV2z1ABJm4gvnK1zkqP+dDz9l/91BUXAwBQUSh54MbHXCL25M6qM+N5G2/kvWj7G6jm0VSEvE4tZ/e/XeZgzwSFeX/z3dvOMdQVncCAI+iopyw9soMDwNimd/rsQwOTNw/77dL08G/imdCOsTfV7na8TjnWoVaRY0MT4+yhGvXrV81uMwq8Enst/5JbVRgzp7QPbObBcMJc5U72SpQ1kNNjdg5iTjUSJf+JtSPd9n1mWS1xsMDoGh3TvBZPJ0Ni4pLj4z8Ib/f8kqN+hbHmW73uevD6GDTn48AGYDdngffQVB5z2X4YFWdX/q0zCh+fRu88eKHd5Gsm4NGrLFtu23/8e0SMVkCrJ3y32BLiJAP3wljOi/f1gkjBm/dkv0vvN7pUZa/PayHf6/dtwvV32Tl7/s6cfH3SHIvURNnZmi5bfRHP+qNe+C0n9HT6yt8OtUEoXZAaKO190PLw+Q8vpj6gXr1gUQQRg3dYVQGEav0bbV5y1X/bgoAk9dGj7BJCID7WRJ/PuewN0OERiR0PWl0o3uNyWG9gDDjMjNWiVPD/EFJUYEqH0wDNNMdF2tEGSdqmGd5NWjqV4gu8LiVSI4G6u5DuB0qRrePLoqnsLYfVdP4RelPJeouAUEdBTgpgSzimecLonhVoDDqj0kas4/VqkVBE8nkTc6stBOeMsCbmgWOFJAcv2L6rRuBC6d0q+Mwldedf8Bhk9zKIKQv2KAJHwyCnJEYgiP4nBrQ+wuuXUw0dO860wLRDXfuCeCajE29X8y2cF8EyARa03co+/tY/5Q08ptBLzGhpsJLAaGre03igibb8kUsHGjcR1XSg/B2MkOJ5H9sY2Gcuo21mkro0NXgVcFUoKPRoTLvzQ8RzHz/TetzVGaQmy09fiiH6nhG60apwaAROt63M3IKtXdxj54zipbwk2sg9MBLtuuzMunSlBKWfsILP8gbEbm5On19y73JkZHB+t4eujvqF0HkJ9webQ5TkL3sa4G9vgaN5bFATCGCG0wghPvLcgjA/5KN/OQX+ODOkLcnRdaUCL2lhindOhIpZiRRWmleOmMLwoHuRBojQe+8dwY+/vmhNmZ3Zp3oqFfAHlqVo0yYKZc/W4UKBptATuJhhb8EuTMe5+Gy4mdHIGJouY5PStHxaqFsRPiLyFwEhDseWZZZfwgp9IPrAJ13UECCjcSPZwNF+IvgPRkioZ04ekRvx0jeiZW7a2KTRw8ppow2DkYQTsuNjx6ZSwgDbpqb4Pet6uvCBOAGRHbsXcqycPRd8vxDKnVaFVZscfyPsb3a575MB6KmaT/eLcYKTVn9mijUvGye5OBsy5E8u18+VXkUwzsXMyFjjtUjkp6mnzMYGHmH1sj1x87ukY96Ayzoc193hGKuMts41ukYMcHmvjABebqoVQbg5kF3cdoQLPt4T/6jFrrdZpyUNF4sdmrFWQCoJDz2UazN104ORBP1ZHEy67aTx8IfvcKXG+HWIZirdH5IDz7jCghAuoIrU7F9DZ7oPPxBLz/QxOytXKU8ePHcHQfsUzIM3auLneqlVOLvekaMg/zMj/P/fXFSFDW/rEBxGZrh4+K1jbx8ygos4dw2t42dVjY/hjlH0JjScLeWg/inVYf4wc0NoxoJRomH0h8D4/MZxX+kQNgJBo1OAZqeq1OvmuYTHEPvE5SdnZQi7QZ++NwY9DHT5tDoaT8HFDjcIH9TN5smimAAokPG9Y+XJoHx8ty+y73EycIpXRH6HCfZlBvSzLTDZFDiFv1//+2jxUql9IzGaWR0mgP/nK6EiYmki/5n3UlyzjMnFFmxRD06BfP+Ptnb10GVvCg+NJUQlUs5z9/5CNLp1yZV1hSt/wwR028GokrZl2R3NTaY+gKqGPkAAAAAAAAA" alt="" width="46" height="46"></span>' +
      '<span class="am-hd"><span class="am-ttl">AnatoMotion</span><span class="am-sub">Muscles in motion, in real 3D</span></span>' +
      '<button class="am-info-btn" data-am="info" aria-label="About AnatoMotion">' + ico('info') + '</button>' +
      '<button class="am-close-btn" data-am="close" aria-label="Close AnatoMotion">' + ico('close') + '</button></div>' +
    '<div class="am-scroll">' + livelyHtml() +
      heroHtml('upper_limb') + heroHtml('lower_limb') + heroHtml('trunk') + heroHtml('head_neck') +
      '<div class="am-stages" aria-label="Body stages">' +
        '<span class="am-stage on">Upper limb</span><span class="am-stage on">Lower limb</span><span class="am-stage on">Back and trunk</span><span class="am-stage on">Head and neck</span></div>' +
      '<label class="am-search"><span class="am-ic" aria-hidden="true">search</span><input id="amQ" type="search" placeholder="Search muscle, bone, nerve or root" value="' + esc(S.q) + '" autocomplete="off"></label>' +
      homeTabsHtml() + '<div id="amList">' + homeListHtml() + '</div>' +
      '<div class="am-foot">' + (F && F.status === 'draft' ? '<span class="am-draft">To be verified · draft</span> ' : '') + 'Educational reference only.</div>' +
    '</div>';
}
const HERO_ART = {
  upper_limb: '<path d="M34 18c10 10 14 22 14 38s-6 28-6 42" fill="none" stroke="#e8dcc6" stroke-width="7" stroke-linecap="round"/>' +
    '<path d="M52 20c20 8 30 24 28 44-1 14-10 22-22 34" fill="none" stroke="#e8dcc6" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
    '<ellipse cx="60" cy="54" rx="15" ry="27" fill="url(#amg)" transform="rotate(-8 60 54)"/>' +
    '<circle cx="47" cy="24" r="6" fill="#ff3b30"/><circle cx="62" cy="88" r="6" fill="#3d8bff"/>',
  lower_limb: '<path d="M50 12c4 16 6 30 6 46" fill="none" stroke="#e8dcc6" stroke-width="8" stroke-linecap="round"/>' +
    '<path d="M56 66c0 14-2 28-4 40" fill="none" stroke="#e8dcc6" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
    '<path d="M52 106l18 2" fill="none" stroke="#e8dcc6" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
    '<ellipse cx="62" cy="40" rx="13" ry="25" fill="url(#amg)" transform="rotate(6 62 40)"/>' +
    '<circle cx="54" cy="16" r="6" fill="#ff3b30"/><circle cx="58" cy="70" r="6" fill="#3d8bff"/>',
  trunk: '<path d="M60 10v100" fill="none" stroke="#e8dcc6" stroke-width="7" stroke-linecap="round" stroke-dasharray="7 4"/>' +
    '<path d="M58 30c-16 2-26 10-28 22M58 44c-15 2-24 10-26 20M58 58c-13 2-20 8-22 16M62 30c16 2 26 10 28 22M62 44c15 2 24 10 26 20M62 58c13 2 20 8 22 16" fill="none" stroke="#e8dcc6" stroke-width="4" stroke-linecap="round" opacity=".8"/>' +
    '<rect x="40" y="66" width="13" height="40" rx="6" fill="url(#amg)"/>' +
    '<circle cx="46" cy="104" r="6" fill="#3d8bff"/><circle cx="46" cy="66" r="6" fill="#ff3b30"/>',
  head_neck: '<path d="M60 16c-20 0-32 14-32 32 0 12 6 22 14 27v12h30V75c9-5 20-15 20-29 0-18-12-30-32-30z" fill="none" stroke="#e8dcc6" stroke-width="6" stroke-linejoin="round"/>' +
    '<path d="M54 87v24M66 87v24" fill="none" stroke="#e8dcc6" stroke-width="5" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M44 80l30 30" stroke="url(#amg)" stroke-width="11" stroke-linecap="round"/>' +
    '<circle cx="44" cy="80" r="6" fill="#3d8bff"/><circle cx="74" cy="110" r="6" fill="#ff3b30"/>',
};

function livelyHtml() {
  const total = F ? F.muscles.length : 169, regs = F ? F.regions.length : 19;
  const limbs = ['upper_limb','lower_limb','trunk','head_neck'].map(l => {
    const n = F ? F.muscles.filter(m => (m.limb || 'upper_limb') === l).length : {upper_limb:50,lower_limb:50,trunk:24,head_neck:45}[l];
    const rn = F ? F.regions.filter(r => (r.limb || 'upper_limb') === l).length : {upper_limb:5,lower_limb:5,trunk:4,head_neck:5}[l];
    return '<button class="am-limb" data-am="start" data-id="' + l + '"><span class="am-limb-t"><b>' + (LIMB_NAME[l] || l) + '</b><span><span data-am-count="' + n + '">' + n + '</span> muscles · ' + rn + ' regions</span></span>' +
      '<span class="am-arrow" aria-hidden="true">\u2197</span></button>';
  }).join('');
  return '<div class="am-lively"><p class="am-eyebrow">Anatomy in 3D</p>' +
    '<h2 class="am-headline">Move with <em>anatomy.</em></h2>' +
    '<p class="am-lede">Real muscles that contract and move real bones.</p>' +
    '<div class="am-stats"><div class="am-stat"><b data-am-count="' + total + '">' + total + '</b><span>Muscles</span></div>' +
    '<div class="am-stat"><b data-am-count="' + regs + '">' + regs + '</b><span>Regions</span></div>' +
    '<div class="am-stat"><b data-am-count="4">4</b><span>Body areas</span></div></div>' +
    '<div class="am-limbs" aria-label="Body areas">' + limbs + '</div></div>';
}
function animateCounts(scope) {
  if (!scope || !scope.querySelectorAll) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  scope.querySelectorAll('[data-am-count]').forEach(el => {
    const end = parseInt(el.getAttribute('data-am-count'), 10) || 0;
    if (reduce || !end) { el.textContent = String(end); return; }
    const t0 = performance.now(), dur = 900;
    const tick = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(end * e)); if (k < 1) requestAnimationFrame(tick); };
    el.textContent = '0'; requestAnimationFrame(tick);
  });
}
function heroHtml(l) {
  const n = F ? F.muscles.filter(m => (m.limb || 'upper_limb') === l).length : 50, info = limbInfo(l);
  const name = LIMB_NAME[l] || 'Upper limb';
  return '<button class="am-hero" data-am="start" data-id="' + l + '">' +
    '<span class="am-hero-art" aria-hidden="true"><svg viewBox="0 0 120 120"><defs><radialGradient id="amg" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#ff5a52"/><stop offset="1" stop-color="#7a0f22"/></radialGradient></defs>' +
    HERO_ART[l] + '</svg></span>' +
    '<span class="am-hero-t"><b>' + name + '</b><span><span data-am-count="' + n + '">' + n + '</span> muscles that contract and move real bones. Tap one to see it work.</span>' +
    '<span class="am-hero-cta">Open the 3D ' + info.noun + '</span></span></button>';
}
function shortRoots(m) { return String(m.roots || '').split('(')[0].trim(); }
function paintHome() { const h = $('amHome'); if (h) { h.innerHTML = homeHtml(); animateCounts(h); } }
function paintList() { const l = $('amList'); if (l) { const tmp = document.createElement('div'); tmp.innerHTML = homeHtml(); const n = tmp.querySelector('#amList'); l.innerHTML = n ? n.innerHTML : ''; } }

/* ---------- viewer shell */
function viewerHtml() {
  return '<div class="am-stage-wrap" id="amStage">' +
      '<div class="am-vtop">' +
        '<button class="am-back dark" data-am="back" aria-label="Back">‹</button>' +
        '<span class="am-vhd"><span class="am-vttl" id="amName">AnatoMotion</span><span class="am-vsub" id="amRegion"></span></span>' +
        '<button class="am-icon am-bgbtn" data-am="bg" aria-pressed="' + (S.bg === 'white') + '" aria-label="Light mode">' + ico(S.bg === 'white' ? 'light_mode' : 'dark_mode') + '</button>' +
        '<button class="am-icon" data-am="list" aria-label="All muscles">' + ico('format_list_bulleted') + '</button>' +
        '<button class="am-icon" data-am="reset" aria-label="Reset view">' + ico('center_focus_strong') + '</button>' +
        '<button class="am-icon" data-am="info" aria-label="About this model">' + ico('info') + '</button>' +
      '</div>' +
      '<div class="am-roots" id="amRoots" hidden></div>' +
      '<div class="am-labels" id="amLabels"></div>' +
      '<div class="am-tip" id="amTip" hidden></div>' +
      '<div class="am-hud"><div class="am-meters" id="amMeters"></div><div class="am-angle" id="amAngle"></div></div>' +
      '<div class="am-loading" id="amLoading"><b>Loading the 3D arm</b><span id="amLt">Getting ready…</span><div class="am-pb"><span id="amLp"></span></div></div>' +
    '</div>' +
    '<div class="am-panel" id="amPanel" data-detent="half">' +
      '<div class="am-grab" id="amGrab" role="slider" tabindex="0" aria-label="Panel height. Swipe up or down, or use arrow keys" aria-valuemin="0" aria-valuemax="2" aria-valuenow="1" aria-valuetext="Half"><span></span></div>' +
      '<div class="am-seg" role="tablist">' +
        '<button role="tab" data-tab="learn" aria-selected="true">Learn</button>' +
        '<button role="tab" data-tab="card" aria-selected="false">Card</button>' +
        '<button role="tab" data-tab="test" aria-selected="false">Test me</button></div>' +
      '<div class="am-body" id="amBody"></div>' +
    '</div>';
}

/* ---------------------------------------------------------------- draggable sheet detents
   Peek / Half / Full. The panel is a fixed-height (92%) overlay moved with transform only, so dragging
   never resizes the 3D canvas (a resize clears the drawing buffer and reads as a blink). Models untouched. */
const DETENTS = [0.28, 0.44, 0.92];
const DETENT_NAMES = ['Peek', 'Half', 'Full'];
let detentIdx = (() => { try { const v = +G.sessionStorage.getItem('smd_am_detent'); return v >= 0 && v <= 2 ? v : 1; } catch (e) { return 1; } })();
let sheetFrac = DETENTS[detentIdx];
/* Overlay boxes (labels, effort meters, movement, roots) fade light after 2s idle so they
   stop hiding the model; any click/touch on the stage brings them back, then they fade again. */
let boxFadeTm = 0;
function wakeBoxes() {
  const st = $('amStage'); if (st) st.classList.remove('am-boxes-faded');
  clearTimeout(boxFadeTm);
  boxFadeTm = setTimeout(() => { const s2 = $('amStage'); if (s2) s2.classList.add('am-boxes-faded'); }, 2000);
}
/* Pure snap: velocity is finger dy in px/ms (negative = swiping up). A fling moves one detent past
   the release point in its direction; a slow release settles on the nearest detent. */
function sheetSnap(frac, vel) {
  if (vel < -0.45) { const i = DETENTS.findIndex(d => d > frac + 0.02); return i < 0 ? 2 : i; }
  if (vel > 0.45) { for (let i = 2; i >= 0; i--) if (DETENTS[i] < frac - 0.02) return i; return 0; }
  let best = 0; DETENTS.forEach((d, i) => { if (Math.abs(d - frac) < Math.abs(DETENTS[best] - frac)) best = i; });
  return best;
}
function sheetRubber(frac) {           // 1:1 inside the ends, rubber-band beyond them
  const lo = DETENTS[0], hi = DETENTS[2];
  if (frac < lo) return lo + (frac - lo) * 0.35;
  if (frac > hi) return hi + (frac - hi) * 0.35;
  return frac;
}
function applySheet(frac) {
  const v = $('amViewer'), p = $('amPanel'); if (!v || !p) return;
  const H = v.clientHeight || G.innerHeight || 1;
  sheetFrac = frac;
  p.style.transform = 'translateY(' + Math.round((DETENTS[2] - frac) * H) + 'px)';
  v.style.setProperty('--am-sheet', Math.round(frac * H) + 'px');
  v.dataset.detent = frac > 0.68 ? 'full' : frac < 0.36 ? 'peek' : 'half';
  if (typeof eng !== 'undefined' && eng) applyViewOffset(eng);
}
function setDetent(i, save) {
  detentIdx = Math.max(0, Math.min(2, i));
  const p = $('amPanel'), g = $('amGrab');
  if (p) p.dataset.detent = DETENT_NAMES[detentIdx].toLowerCase();
  if (g) { g.setAttribute('aria-valuenow', String(detentIdx)); g.setAttribute('aria-valuetext', DETENT_NAMES[detentIdx]); }
  applySheet(DETENTS[detentIdx]);
  if (save !== false) { try { G.sessionStorage.setItem('smd_am_detent', String(detentIdx)); } catch (e) {} }
}
function wireSheet() {
  const p = $('amPanel'), g = $('amGrab'), body = $('amBody'), seg = p && p.querySelector('.am-seg');
  if (!p || !g || p.dataset.wired) return;
  p.dataset.wired = '1';
  let drag = null;
  const wide = () => G.matchMedia && G.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)').matches;
  const start = (e, fromBody) => {
    if (wide() || drag) return;
    drag = { id: e.pointerId, y0: e.clientY, f0: sheetFrac, y: e.clientY, t: performance.now(), v: 0, live: !fromBody, fromBody };
  };
  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (!drag.live) {
      if (Math.abs(dy) < 8) return;
      /* Body drags become sheet drags only when they cannot scroll: below Full the body does not
         scroll at all; at Full, only a pull-down from the very top hands over to the sheet. */
      if (detentIdx === 2 && !(dy > 0 && body.scrollTop <= 0)) { drag = null; return; }
      drag.live = true; drag.y0 = e.clientY; drag.f0 = sheetFrac;
    }
    const now = performance.now(), dt = Math.max(1, now - drag.t);
    drag.v = 0.7 * drag.v + 0.3 * ((e.clientY - drag.y) / dt);
    drag.y = e.clientY; drag.t = now;
    const H = ($('amViewer') || {}).clientHeight || G.innerHeight || 1;
    p.classList.add('dragging');
    applySheet(sheetRubber(drag.f0 - (e.clientY - drag.y0) / H));
    if (e.cancelable) e.preventDefault();
  };
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const wasLive = drag.live, v = drag.v; drag = null;
    p.classList.remove('dragging');
    if (wasLive) setDetent(sheetSnap(sheetFrac, v));
  };
  const bind = (el, fromBody) => {
    if (!el) return;
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('button, input, select, textarea, a')) return;   // tabs, play, Move slider keep their gestures
      start(e, fromBody);
      if (drag && el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (err) {} }
    });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  bind(g, false); bind(seg, false); bind(body, true);
  g.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { setDetent(detentIdx + 1); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { setDetent(detentIdx - 1); e.preventDefault(); }
    else if (e.key === 'Home') { setDetent(0); e.preventDefault(); }
    else if (e.key === 'End') { setDetent(2); e.preventDefault(); }
  });
  G.addEventListener('resize', () => { if (!wide()) applySheet(DETENTS[detentIdx]); });
  setDetent(detentIdx, false);
}

/* ---------------------------------------------------------------- 3D engine */
function makeEngine() {
  const stage = $('amStage');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('webgl');
  renderer.setPixelRatio(Math.min(G.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'am-canvas';
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const bgTex = stops => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 512; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const bgDark = bgTex(LOOKS.dark.bg), bgWhite = bgTex(LOOKS.white.bg);
  scene.background = S.bg === 'white' ? bgWhite : bgDark;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = true; controls.screenSpacePanning = true; controls.panSpeed = 0.85;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.minDistance = 0.12; controls.maxDistance = 3.4; controls.rotateSpeed = 0.7;

  // the lamps turn with the view, so a back or a sole is lit as well as the front (am15)
  const lamps = new THREE.Group(); scene.add(lamps);
  const key = new THREE.DirectionalLight(0xfff0e0, 2.4); key.position.set(-1.2, 2.2, 2.0); lamps.add(key);
  const fill = new THREE.DirectionalLight(0x8fa8ff, 0.45); fill.position.set(1.5, 0.6, 1.2); lamps.add(fill);
  const rim = new THREE.DirectionalLight(0x9cc0ff, 1.3); rim.position.set(0.6, 1.4, -2.2); lamps.add(rim);
  const rim2 = new THREE.DirectionalLight(0xff9a7a, 1.1); rim2.position.set(-2.0, 0.2, -1.4); lamps.add(rim2);
  const hemi = new THREE.HemisphereLight(0x9fb0d0, 0x4a3a3a, 1); scene.add(hemi);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.5, 1.15); composer.addPass(bloom); // gentler: strong bloom + pulsing glow read as screen blinking
  composer.addPass(new OutputPass());

  const E = { stage, renderer, scene, camera, controls, composer, clock: new THREE.Clock(), U: { uTime: { value: 0 }, uGlow: { value: 1 },
      uGhost: { value: new THREE.Vector4(0.5, 0.95, 0.13, 1.5) }, uSelLift: { value: 1 }, uWarm: { value: 0 }, uMask: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } },
    mask: new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), maskMat: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    bones: [], muscles: {}, art: null, nerves: [], segW: [], segBones: [], rig: new THREE.Group(), camGoal: null, raf: 0, dirtyPose: true, lost: false,
    bgDark, bgWhite, lights: { key, fill, rim, rim2, hemi }, lamps, bloom, boneMats: null, w: 0, h: 0 };
  E.U.uMask.value = E.mask.texture;
  scene.add(E.rig);
  applyBg(E);
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); E.lost = true; setLoading('The 3D view was paused by the phone. Close and open AnatoMotion again.'); });
  const ro = new ResizeObserver(() => resize(E)); ro.observe(stage); E.ro = ro;
  stage.addEventListener('pointerdown', e => { if (!e.target.closest('button')) wakeBoxes(); });
  stage.addEventListener('pointerup', () => wakeBoxes());
  wakeBoxes();
  bindPicking(E);
  return E;
}
/* Centre the model in the VISIBLE stage above the sheet, not the full stage behind it:
   positive view-offset y lifts the model up into the space the sheet does not cover. */
function applyViewOffset(E) {
  if (!E || !E.w || !E.h) return;
  const y = E.w > 700 ? 0 : E.h * Math.max(0, sheetFrac / 2 - 0.05);
  E.camera.setViewOffset(E.w, E.h, 0, y, E.w, E.h);
  E.camera.updateProjectionMatrix();
}
function resize(E) {
  const w = E.stage.clientWidth, h = E.stage.clientHeight;
  if (!w || !h || (w === E.w && h === E.h)) return; // setSize clears the drawing buffer: a same-size resize blinked the stage
  E.w = w; E.h = h;
  E.renderer.setSize(w, h, false); E.composer.setSize(w, h);
  E.renderer.getDrawingBufferSize(E.U.uRes.value); E.mask.setSize(Math.ceil(E.U.uRes.value.x / 6), Math.ceil(E.U.uRes.value.y / 6));
  E.camera.aspect = w / h;
  applyViewOffset(E);
}

/* ---------- look per mode (am15, owner 2026-12-24: muscles clear in dark and light, not too dark, not too light)
   Nearby muscles are see-through: `face` is how solid they are looking straight on, `edge` at the outline, so each one reads
   as its own shape while the bones still show through. Over the chosen muscle (and the arteries, when on) they open to
   `win`, so a deep muscle is never buried. `lift` brightens or deepens their colour for the background.
   Colours go through ACES tone mapping, so the background stops are not the colours seen on screen. */
const LOOKS = {
  dark: { bg: [[0, '#39404f'], [.5, '#2a303c'], [1, '#1b1f28']], bgK: 1, key: 2.2, fill: 0.7, rim: 1.3, rim2: 0.8, hemi: 1.1, sky: 0x9fb0d0, ground: 0x4a3a3a, env: 0.42, exp: 1.0, bloom: true,
    bone: 0xd8cab2, boneCtx: 0xaea28e, face: 0.54, edge: 0.95, win: 0.12, lift: 1.12, selLift: 1.5, nerve: 0xf6c94a, nerveE: 0x8a5d00, nerveOff: 0.34, warm: 0.35 },
  white: { bg: [[0, '#ffffff'], [.55, '#f6f8fb'], [1, '#e9edf4']], bgK: 1.25, key: 2.0, fill: 0.6, rim: 0.9, rim2: 0.4, hemi: 0.7, sky: 0xffffff, ground: 0x8a7a72, env: 0.5, exp: 1.0, bloom: false,
    bone: 0xd2c09c, boneCtx: 0xb3a283, face: 0.77, edge: 1.0, win: 0.12, lift: 1.0, selLift: 1.2, nerve: 0xd99a00, nerveE: 0x5c3b00, nerveOff: 0.5, warm: 1 }
};
const lookNow = () => LOOKS[S.bg === 'white' ? 'white' : 'dark'];

/* ---------- materials */
const PN = `
vec3 pnArb(vec3 sp, vec3 sn, vec2 dH, float fd){
  vec3 sx = normalize(dFdx(sp)); vec3 sy = normalize(dFdy(sp));
  vec3 r1 = cross(sy, sn); vec3 r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x*r1 + dH.y*r2);
  return normalize(abs(det)*sn - g);
}
`;
function boneMat(E, ctx) {
  const m = new THREE.MeshPhysicalMaterial({ color: ctx ? 0xb9ad98 : 0xe9dcc6, roughness: 0.6, metalness: 0, sheen: 0.35, sheenColor: 0xfff1da, sheenRoughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.5 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = E.U.uTime; sh.uniforms.uGlow = E.U.uGlow;
    sh.vertexShader = 'attribute vec2 aAtt;\nvarying vec2 vAtt;\nvarying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAtt = aAtt; vWP = position;');
    sh.fragmentShader = 'uniform float uTime; uniform float uGlow;\nvarying vec2 vAtt;\nvarying vec3 vWP;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float n1 = fract(sin(dot(floor(vWP*900.0), vec3(12.9898,78.233,37.719)))*43758.5453);
      diffuseColor.rgb *= 0.95 + 0.05*n1;
      vec2 at = vAtt * uGlow;
      float pulse = 0.9 + 0.1*sin(uTime*2.6);
      vec3 cR = vec3(1.0,0.10,0.07); vec3 cB = vec3(0.10,0.42,1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, cR*0.55, at.x*0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, cB*0.55, at.y*0.9);
      totalEmissiveRadiance += (cR*at.x + cB*at.y) * pulse * 2.2;`);
  };
  m.customProgramCacheKey = () => 'am-bone';
  return m;
}
function muscleMat(E, colour) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: 0xff8f80, sheenRoughness: 0.45 });
  m.userData.uAct = { value: 0 }; m.userData.uBulge = { value: 0 }; m.userData.uSel = { value: 0 };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = E.U.uTime; sh.uniforms.uAct = m.userData.uAct; sh.uniforms.uBulge = m.userData.uBulge; sh.uniforms.uSel = m.userData.uSel;
    sh.uniforms.uGhost = E.U.uGhost; sh.uniforms.uSelLift = E.U.uSelLift; sh.uniforms.uWarm = E.U.uWarm; sh.uniforms.uMask = E.U.uMask; sh.uniforms.uRes = E.U.uRes;
    sh.vertexShader = 'attribute vec4 aFib;\nvarying vec4 vFib;\nuniform float uBulge;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFib = aFib;\ntransformed += objectNormal * aFib.w * uBulge;');
    sh.fragmentShader = 'uniform float uTime; uniform float uAct; uniform float uSel;\nuniform vec4 uGhost; uniform float uWarm; uniform float uSelLift; uniform sampler2D uMask; uniform vec2 uRes;\nvarying vec4 vFib;\n' + PN + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float ang = atan(vFib.y, vFib.x);
        float belly = vFib.w;
        float f1 = ang*46.0 + 5.0*sin(vFib.z*8.0); float f2 = ang*118.0 + vFib.z*31.0;
        float aa1 = 1.0 - smoothstep(0.4, 1.2, fwidth(f1)); float aa2 = 1.0 - smoothstep(0.4, 1.2, fwidth(f2));
        float h = (0.6*sin(f1)*aa1 + 0.35*sin(f2)*aa2) * (0.25 + 0.75*belly);
        vec2 dH = vec2(dFdx(h), dFdy(h)) * 0.06 * mix(0.45, 1.0, uSel);
        normal = pnArb(-vViewPosition, normal, dH, faceDirection);
        diffuseColor.rgb *= mix(uGhost.w, uSelLift, uSel);
        diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.82) * mix(vec3(1.0), vec3(1.0, 0.66, 0.60), uWarm), diffuseColor.rgb, uSel);   // nearby muscles a little quieter than the chosen one
        if (uSel < 0.5) {
          float fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 1.6);
          float open = smoothstep(0.08, 0.7, texture2D(uMask, gl_FragCoord.xy / uRes).r);
          diffuseColor.a = mix(mix(uGhost.x, uGhost.y, fr), mix(uGhost.z, uGhost.z * 2.2, fr), open) * opacity;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float wave = 0.65 + 0.35*sin(uTime*9.0 - vFib.z*14.0);
        totalEmissiveRadiance += vec3(0.85,0.05,0.04) * uAct * belly * wave * 0.55 * uSel;`);
  };
  m.customProgramCacheKey = () => 'am-muscle2';
  return m;
}

/* ---------- geometry from the pack */
function deq(e) {
  const q = new Uint16Array(BUF, e.pos, e.n * 3), lo = M.qlo, hi = M.qhi, out = new Float32Array(e.n * 3);
  const s = [(hi[0] - lo[0]) / 65535, (hi[1] - lo[1]) / 65535, (hi[2] - lo[2]) / 65535];
  for (let i = 0; i < e.n; i++) { out[i * 3] = lo[0] + q[i * 3] * s[0]; out[i * 3 + 1] = lo[1] + q[i * 3 + 1] * s[1]; out[i * 3 + 2] = lo[2] + q[i * 3 + 2] * s[2]; }
  return out;
}
function geom(e) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(deq(e), 3));
  const idx = e.it === 'u2' ? new Uint16Array(BUF, e.idx, e.ni).slice() : new Uint32Array(BUF, e.idx, e.ni).slice();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}
function skinAttrs(g, e) {
  const ib = new THREE.InterleavedBuffer(new Uint8Array(BUF, e.skin, e.n * 8).slice(), 8);
  g.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(ib, 4, 0, false));
  g.setAttribute('skinWeight', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
}
// Fibre frame + belly weight per vertex: (across1, across2, t along origin->insertion, belly 0..1), and the colour ramp
// from tendon (ivory) to belly (the muscle's colour).
function fibreAttrs(g, O, I, colour) {
  const p = g.attributes.position.array, n = p.length / 3;
  const o = new THREE.Vector3().fromArray(O), d = new THREE.Vector3().fromArray(I).sub(o), L0 = Math.max(d.length(), 1e-4), u = d.clone().normalize();
  const ref = Math.abs(u.z) < .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const e1 = ref.clone().sub(u.clone().multiplyScalar(ref.dot(u))).normalize(), e2 = u.clone().cross(e1);
  const fib = new Float32Array(n * 4), col = new Float32Array(n * 3), v = new THREE.Vector3(), w = new THREE.Vector3();
  const NB = 40, bins = new Float32Array(NB), cnt = new Float32Array(NB), t = new Float32Array(n), rad = new Float32Array(n);
  let rsum = 0;
  for (let i = 0; i < n; i++) {
    v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).sub(o);
    const ti = v.dot(u) / L0; t[i] = ti;
    w.copy(v).addScaledVector(u, -ti * L0);
    fib[i * 4] = w.dot(e1); fib[i * 4 + 1] = w.dot(e2); fib[i * 4 + 2] = ti;
    rad[i] = w.length(); rsum += rad[i];
    const b = clamp(Math.floor(ti * NB), 0, NB - 1); bins[b] += rad[i]; cnt[b]++;
  }
  let mx = 0; for (let b = 0; b < NB; b++) { bins[b] = cnt[b] ? bins[b] / cnt[b] : 0; mx = Math.max(mx, bins[b]); }
  const c1 = new THREE.Color(colour).lerp(new THREE.Color(0x4a060d), 0.42), c2 = new THREE.Color(0xd8c9ae), c = new THREE.Color(); /* darker tint only; model geometry untouched */
  for (let i = 0; i < n; i++) {
    const b = clamp(Math.floor(t[i] * NB), 0, NB - 1);
    const belly = smooth(0.22, 0.5, mx ? bins[b] / mx : 1) * smooth(-0.05, 0.12, t[i]) * smooth(1.05, 0.88, t[i]);
    fib[i * 4 + 3] = belly;
    c.copy(c2).lerp(c1, Math.max(belly, 0.58)); const k = 0.9 + 0.1 * Math.sin(t[i] * 37 + fib[i * 4] * 400);
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('aFib', new THREE.BufferAttribute(fib, 4));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { L0, thick: rsum / Math.max(n, 1) };
}

function build(E) {
  const nseg = M.segs.length;
  for (let s = 0; s < nseg; s++) { E.segW.push(new THREE.Matrix4()); E.segBones.push([]); }
  E.skBones = M.segs.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
  E.skeleton = new THREE.Skeleton(E.skBones, M.segs.map(() => new THREE.Matrix4()));
  const bm = boneMat(E, false), cm = boneMat(E, true); E.boneMats = { bm, cm };
  M.bones.forEach((e, i) => {
    const g = geom(e); g.setAttribute('aAtt', new THREE.BufferAttribute(new Float32Array(e.n * 2), 2));
    const mesh = new THREE.Mesh(g, e.ctx ? cm : bm);
    mesh.matrixAutoUpdate = false; mesh.name = 'bone:' + e.key;
    mesh.userData = { kind: 'bone', i, key: e.key, label: e.label, seg: e.seg };
    if (e.hide) mesh.visible = false;
    E.bones.push(mesh); E.segBones[e.seg].push(mesh); E.rig.add(mesh);
  });
  const ident = new THREE.Matrix4();
  M.muscles.forEach(e => {
    if (!e.mesh) return;
    const f = FM[e.id] || { colour: '#c0392b', name: e.id };
    const g = geom(e); skinAttrs(g, e);
    const info = fibreAttrs(g, e.O, e.I, f.colour);
    const mat = muscleMat(E, f.colour);
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.bindMode = THREE.DetachedBindMode; mesh.bind(E.skeleton, ident);
    mesh.frustumCulled = false; mesh.name = 'muscle:' + e.id;
    mesh.userData = { kind: 'muscle', id: e.id, e, L0: restLen(e, info.L0), thick: info.thick, act: 0 };
    E.muscles[e.id] = mesh; E.rig.add(mesh);
  });
  if (M.arteries) {
    const e = M.arteries, g = geom(e); skinAttrs(g, e);
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xe0281f, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive: 0x7a0a05, emissiveIntensity: 0.6 });
    mat.onBeforeCompile = sh => { sh.uniforms.uTime = E.U.uTime; sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat hb = pow(max(0.0, sin(uTime*7.5)), 8.0);\ntotalEmissiveRadiance *= 1.0 + 1.6*hb;'); };
    const mesh = new THREE.SkinnedMesh(g, mat); mesh.bindMode = THREE.DetachedBindMode; mesh.bind(E.skeleton, ident);
    mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'arteries'; mesh.userData = { kind: 'artery' };
    E.art = mesh; E.rig.add(mesh);
  }
  (M.nerves || []).forEach(e => {
    const g = geom(e); skinAttrs(g, e);
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xf6c94a, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: 0x8a5d00, emissiveIntensity: 0.5 });
    // a little thicker than the scan (nerves are 2 to 4 mm tubes, hard to see on a phone) and drawn over the muscles when
    // lit, so a deep nerve (sciatic under the hamstrings) can still be traced from the plexus to the muscle
    mat.userData.uInflate = { value: 0.0012 };
    mat.onBeforeCompile = sh => { sh.uniforms.uInflate = mat.userData.uInflate; sh.vertexShader = 'uniform float uInflate;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += objectNormal * uInflate;'); };
    const mesh = new THREE.SkinnedMesh(g, mat); mesh.bindMode = THREE.DetachedBindMode; mesh.bind(E.skeleton, ident);
    mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'nerve:' + e.key;
    mesh.userData = { kind: 'nerve', key: e.key, label: e.label, re: new RegExp(e.match, 'i'), parent: e.parent || null, on: false };
    E.nerves.push(mesh); E.rig.add(mesh);
  });
  // origin (red) and insertion (blue) orbs
  const oc = document.createElement('canvas'); oc.width = oc.height = 128; const og = oc.getContext('2d');
  const rg = og.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.18, 'rgba(255,255,255,.9)'); rg.addColorStop(0.35, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  og.fillStyle = rg; og.fillRect(0, 0, 128, 128);
  const ot = new THREE.CanvasTexture(oc);
  E.orbs = [0xff3b30, 0x3d8bff].map(col => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ot, color: col, blending: THREE.AdditiveBlending, depthTest: false, transparent: true })); s.renderOrder = 10; E.scene.add(s); return s; });
  E.joints = M.joints;
  E.jointBySeg = M.segs.map(() => []);
  Object.keys(M.joints).forEach(k => { const j = M.joints[k]; E.jointBySeg[j.seg].push(k); });
  applyBg(E);
}

// Take the limb on screen apart so another limb's pack can be built in the same renderer (lights, camera and the
// post-processing stay).
function teardown(E) {
  const gone = new Set();
  E.rig.children.slice().forEach(o => { E.rig.remove(o); if (o.geometry) o.geometry.dispose(); const m = o.material; if (m && !gone.has(m)) { gone.add(m); m.dispose(); } });
  (E.orbs || []).forEach(o => { E.scene.remove(o); o.material.dispose(); });
  for (const k of ['ghostG', 'shapeG', 'surfaceG']) if (E[k]) { E.scene.remove(E[k]); E[k] = null; }
  if (E.skeleton) E.skeleton.dispose();
  if (E.bodySkeleton) E.bodySkeleton.dispose();
  Object.assign(E, { bones: [], muscles: {}, art: null, nerves: [], segW: [], segBones: [], skBones: [], skeleton: null, orbs: [], glowBones: null,
    built: false, limb: null, lastK: null, lastMove: null, dirtyPose: true, bodyMesh: null, bodyBones: [], bodySkeleton: null, bodyW: [], bodyPivots: null });
}

/* ---------- rig */
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), _ax = new THREE.Vector3();
function rotAbout(out, p, axis, ang) {
  _t.makeTranslation(p[0], p[1], p[2]); _r.makeRotationAxis(_ax.fromArray(axis), ang);
  out.multiply(_t).multiply(_r); _t.makeTranslation(-p[0], -p[1], -p[2]); out.multiply(_t);
}
function poseAt(mv, k) {
  const R = RESTS[LIMB] || REST;
  const P = Object.assign({}, R);
  const D = MOVES[mv];
  if (D) {
    const base = Object.assign({}, R, D.base || {});
    const keys = new Set(Object.keys(base).concat(Object.keys(D.to)));
    keys.forEach(key => { const a = base[key] || 0, b = key in D.to ? D.to[key] : a; P[key] = a + (b - a) * k; });
  }
  return P;
}
function applyPose(E, P) {
  const nseg = M.segs.length;
  for (let s = 0; s < nseg; s++) {
    const W = E.segW[s]; const par = M.parent[s];
    if (par >= 0) W.copy(E.segW[par]); else W.identity();
    for (const jk of E.jointBySeg[s]) {
      const j = M.joints[jk];
      for (const dof in j.dofs) { const a = P[jk + '.' + dof]; if (a) rotAbout(W, j.pivot, j.dofs[dof], a * DEG); }
    }
    E.skBones[s].matrixWorld.copy(W);
    for (const b of E.segBones[s]) { b.matrix.copy(W); b.matrixWorldNeedsUpdate = true; }
  }
  if (E.bodyMesh && E.bodyPivots) {
    for (let s = 0; s < nseg; s++) {
      const W = E.bodyW[s]; const par = M.parent[s];
      if (par >= 0) W.copy(E.bodyW[par]); else W.identity();
      for (const jk of E.jointBySeg[s]) {
        const j = M.joints[jk];
        for (const dof in j.dofs) { const a = P[jk + '.' + dof]; if (a) rotAbout(W, E.bodyPivots[s], j.dofs[dof], a * DEG); }
      }
      E.bodyBones[s].matrixWorld.copy(W);
    }
    E.bodyMesh.boundingSphere = null; E.bodyMesh.boundingBox = null;
  }
  for (const id in E.muscles) { const m = E.muscles[id]; m.boundingSphere = null; m.boundingBox = null; }
  if (E.art) { E.art.boundingSphere = null; }
}
// Current origin -> insertion length of a muscle (origin on its origin segment, insertion on its insertion segment).
// An attachment spread over several segments (FDP on four distal phalanges, pronator teres on humerus and ulna) follows
// the mean of where those segments carry it.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function attachPoint(E, p, segs, out) {
  out.set(0, 0, 0);
  for (const s of segs) out.add(_c.fromArray(p).applyMatrix4(E.segW[s]));
  return out.multiplyScalar(1 / segs.length);
}
// A tendon that wraps a joint (quadriceps over the femoral condyles, long toe flexors under the metatarsal heads) runs
// through a via point carried by its own segment.
const _d = new THREE.Vector3();
function muscleLen(E, e) {
  const o = attachPoint(E, e.O, e.oseg, _a), i = attachPoint(E, e.I, e.iseg, _b);
  if (!e.via) return o.distanceTo(i);
  const v = _d.fromArray(e.via).applyMatrix4(E.segW[e.vseg]);
  return o.distanceTo(v) + v.distanceTo(i);
}
const restLen = (e, L0) => e.via ? Math.hypot(...e.O.map((x, k) => x - e.via[k])) + Math.hypot(...e.via.map((x, k) => x - e.I[k])) : L0;

/* ---------- look */
function applyLook(E) {
  const sel = S.sel, test = !!S.test;
  for (const id in E.muscles) {
    const m = E.muscles[id], mat = m.material, on = id === sel;
    const helper = !on && S.move && ((FM[id] || {}).roles || {})[S.move] === 0.5;
    const op = S.body ? (on ? 0.45 : 0) : (on ? 1 : (!S.synergists && helper ? 0 : (S.ctx ? (test ? 0.42 : 1) : 0)));   // body surface: skin opaque, chosen muscle ghosted over it
    m.visible = op > 0;
    const tr = !on || S.body;
    m.layers.mask = on ? 3 : 1;                               // layer 1: drawn into the mask that opens the muscles in front
    if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; }
    mat.opacity = op; mat.depthWrite = true; m.renderOrder = tr ? 3 : 0; // depthWrite on context muscles stops transparent-sort flicker between overlapping muscles
    mat.userData.uSel.value = on ? 1 : 0;
    if (!on) { mat.userData.uAct.value = 0; mat.userData.uBulge.value = 0; }
  }
  if (E.art) { E.art.visible = S.artery; E.art.layers.mask = 3; }
  if (E.bodyMesh) { E.bodyMesh.visible = !!S.body && !test; E.bodyMesh.layers.mask = 3; }
  for (const b of E.bones) if (!b.userData.hide) b.visible = !S.body;
  const lit = litNerves(E, FM[sel]);
  for (const n of E.nerves) {
    const on = lit.has(n.userData.key), mat = n.material, tr = true;
    n.userData.on = on; n.visible = S.nerve && (on || (S.ctx && !test));
    if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; }
    mat.opacity = on ? 0.96 : lookNow().nerveOff; mat.depthWrite = false; mat.depthTest = !on; n.renderOrder = on ? 9 : 3; mat.emissiveIntensity = on ? 0.6 : 0.15;
  }
  setGlow(E);
  refreshOverlays(E);
}
// The nerves that supply a muscle: every drawn nerve whose pattern matches the muscle's nerve text, with the trunk each
// one branches from, back to the plexus (so the path reads from the spine to the muscle).
// Motor part of the nerve text: a clause that is only about sensation (diaphragm: "sensory also from the lower
// intercostal nerves") does not light a nerve.
const motorText = f => (f.nerve || '').split(';').filter(c => !/sensory|sensation/i.test(c)).join(';');
function litNerves(E, f) {
  const lit = new Set();
  if (!f || !E.nerves.length) return lit;
  const txt = motorText(f);
  const by = {}; E.nerves.forEach(n => { by[n.userData.key] = n; });
  for (const n of E.nerves) if (n.userData.re.test(txt)) { let k = n.userData.key; while (k && !lit.has(k)) { lit.add(k); k = by[k] && by[k].userData.parent; } }
  return lit;
}
function setGlow(E) {
  if (E.glowBones) for (const i of E.glowBones) { const a = E.bones[i].geometry.attributes.aAtt; a.array.fill(0); a.needsUpdate = true; }
  E.glowBones = [];
  const e = M.muscles.find(x => x.id === S.sel);
  if (!e || !e.glow) return;
  for (const gl of e.glow) {
    const a = E.bones[gl.b].geometry.attributes.aAtt, v = new Uint32Array(BUF, gl.v, gl.n), w = new Uint8Array(BUF, gl.w, gl.n), off = gl.k === 'i' ? 1 : 0;
    for (let i = 0; i < gl.n; i++) a.array[v[i] * 2 + off] = Math.max(a.array[v[i] * 2 + off], w[i] / 255);
    a.needsUpdate = true; if (E.glowBones.indexOf(gl.b) < 0) E.glowBones.push(gl.b);
  }
}

/* ---------- camera */
const _box = new THREE.Box3(), _v = new THREE.Vector3();
function frameFor(E) {
  _box.makeEmpty();
  const e = M.muscles.find(x => x.id === S.sel);
  const f = FM[S.sel];
  const mvRegion = (F && S.move && (F.moves.find(x => x.id === S.move) || {}).region) || (f && f.region) || 'arm';
  const lower = LIMB === 'lower_limb', trunk = LIMB === 'trunk', head = LIMB === 'head_neck', table = FRAME_SEGS[LIMB] || FRAME_SEGS.upper_limb;
  const dflt = head ? 'neck' : trunk ? 'trunk' : lower ? 'thigh' : 'arm';
  let frame = MOVE_FRAME[mvRegion] || dflt;
  if (!table[frame]) frame = dflt;
  const segsFor = table[frame];
  for (const s of segsFor) for (const b of E.segBones[s]) { b.geometry.computeBoundingBox(); _box.union(b.geometry.boundingBox.clone().applyMatrix4(b.matrix)); }
  if (frame === 'shoulder') { const h = E.bones.find(b => b.userData.key === 'manubrium'); if (h) { h.geometry.computeBoundingBox(); _box.union(h.geometry.boundingBox); } }
  // the whole movement must stay in view: include the far end of the moving part at the top of the movement
  if (e && E.muscles[e.id]) { const g = E.muscles[e.id].geometry; g.computeBoundingBox(); _box.union(g.boundingBox); }
  const ctr = _box.getCenter(new THREE.Vector3()), sz = _box.getSize(new THREE.Vector3());
  // back muscles are seen from behind
  let back = false, sole = false, above = false, side = false;
  if (head) {
    // the back of the neck from behind, chewing muscles from the side, the face and the front of the neck from the front
    back = !!f && f.region === 'neck_back';
    side = !!f && (f.region === 'jaw' || /scalen|sternocleido|splenius|longissimus/.test(f.id));
  } else if (trunk) {
    // the back muscles and the back wall of the abdomen from behind, the pelvic floor from above, the rest from the front
    back = !!f && (f.region === 'back' || /posterior/.test(f.group || '') || /serratus_posterior|levatores/.test(f.id));
    above = !!f && f.region === 'pelvic_floor';
  } else if (lower) {
    // the leg: buttock and back of thigh and calf from behind, the sole from below, everything else from the front
    back = !!f && /posterior|gluteal|rotators/.test(f.group || '');
    sole = !!f && /sole/.test(f.group || '') && frame === 'foot';
  } else {
    if (e && E.muscles[e.id]) { const c = E.muscles[e.id].geometry.boundingBox.getCenter(_v); const ref = frame === 'hand' ? null : ctr; if (ref && c.z < ref.z - 0.02 && f && f.region !== 'hand') back = true; }
    if (f && /posterior|dorsal|extensor/.test((f.group || '') + ' ' + f.id) && f.region !== 'hand') back = true;
    if (f && f.region === 'hand' && /extensor|dorsal_interossei/.test(f.id)) back = true;
  }
  let dir = back ? new THREE.Vector3(-0.55, 0.18, -1) : new THREE.Vector3(-0.75, 0.16, 0.95);
  if (frame === 'hand') dir = back ? new THREE.Vector3(-0.25, 0.25, -1) : new THREE.Vector3(-0.3, 0.2, 1);
  if (frame === 'foot') dir = sole ? new THREE.Vector3(-0.35, -0.9, 0.3) : new THREE.Vector3(-0.55, 0.6, 0.75);
  // the pelvic floor is seen from in front and below: from above the rib cage would be in the way
  if (trunk) dir = above ? new THREE.Vector3(-0.25, -0.7, 0.65) : back ? new THREE.Vector3(-0.45, 0.15, -1) : new THREE.Vector3(-0.6, 0.12, 1);
  if (head) dir = back ? new THREE.Vector3(-0.5, 0.15, -1) : side ? new THREE.Vector3(-1, 0.1, 0.35) : new THREE.Vector3(-0.45, 0.05, 1);
  const r = Math.max(sz.length() * 0.5, 0.05);
  const fov = E.camera.fov * DEG, asp = Math.max(E.camera.aspect || 1, 0.2);
  const eff = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * asp));
  const dist = r / Math.sin(eff / 2) * (frame === 'hand' || frame === 'foot' ? 1.0 : 0.92);
  return { t: ctr, p: ctr.clone().add(dir.normalize().multiplyScalar(dist)) };
}
function fitView(E, instant) {
  if (!E || !M) return;
  const v = frameFor(E);
  E.panHome = v.t.clone(); E.panMax = Math.max(0.18, v.p.distanceTo(v.t) * 0.45);
  wakeBoxes();
  if (instant) { E.controls.target.copy(v.t); E.camera.position.copy(v.p); E.controls.update(); E.camGoal = null; }
  else E.camGoal = { t: v.t, p: v.p, k: 0 };
}

/* ---------- dark or light viewer: the 3D look, and every control on the screen (am15: the sheet and its buttons too) */
function applyMode() {
  const white = S.bg === 'white';
  if (!root) return;
  root.classList.toggle('am-m-light', white); root.classList.toggle('am-m-dark', !white);
  const st = $('amStage'); if (st) st.classList.toggle('am-stage-light', white);
  root.querySelectorAll('[data-am="bg"]').forEach(b => { b.setAttribute('aria-pressed', String(white)); const i = b.querySelector('.am-ic'); if (i) i.textContent = white ? 'light_mode' : 'dark_mode'; });
  statusBar();
}
// Phone status bar: light text over the dark viewer, dark text over the light one; anywhere else the app's own theme.
function statusBar() {
  try {
    if (!S.open || S.view !== 'viewer') { if (G.SMD_THEME_REVEAL && G.SMD_THEME_REVEAL.syncSystemUI) G.SMD_THEME_REVEAL.syncSystemUI(); return; }
    const SB = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.StatusBar, white = S.bg === 'white';
    if (SB && SB.setStyle) SB.setStyle({ style: white ? 'LIGHT' : 'DARK' });          // Capacitor "DARK" = light text
    if (SB && SB.setBackgroundColor) { const p = SB.setBackgroundColor({ color: white ? '#eceff4' : '#1c202a' }); if (p && p.catch) p.catch(() => {}); }
  } catch (e) {}
}
function applyBg(E) {
  const white = S.bg === 'white', K = lookNow();
  if (E.scene) { E.scene.background = white ? E.bgWhite : E.bgDark; E.scene.backgroundIntensity = K.bgK; E.scene.environmentIntensity = K.env; }
  if (E.stage) E.stage.classList.toggle('am-stage-light', white);
  if (E.lights) { const L = E.lights; L.key.intensity = K.key; L.fill.intensity = K.fill; L.rim.intensity = K.rim; L.rim2.intensity = K.rim2; L.hemi.intensity = K.hemi; L.hemi.color.set(K.sky); L.hemi.groundColor.set(K.ground); }
  if (E.renderer) E.renderer.toneMappingExposure = K.exp;
  if (E.bloom) E.bloom.enabled = K.bloom;                    // a glow only shows on dark; on light it would just grey the picture
  if (E.boneMats) { E.boneMats.bm.color.set(K.bone); E.boneMats.cm.color.set(K.boneCtx); }
  if (E.U) { E.U.uWarm.value = K.warm; E.U.uGhost.value.set(K.face, K.edge, K.win, K.lift); E.U.uSelLift.value = K.selLift; }
  (E.nerves || []).forEach(n => { n.material.color.set(K.nerve); n.material.emissive.set(K.nerveE); if (!n.userData.on) n.material.opacity = K.nerveOff; });
  (E.orbs || []).forEach(o => { o.material.blending = white ? THREE.NormalBlending : THREE.AdditiveBlending; });
  applyMode();
}
// Silhouette of the chosen muscle (and the arteries) at low resolution: nearby muscles open over it.
function drawMask(E) {
  const R = E.renderer, sc = E.scene, bg = sc.background;
  sc.background = null; sc.overrideMaterial = E.maskMat; E.camera.layers.set(1);
  R.setRenderTarget(E.mask); R.setClearColor(0x000000, 1); R.clear(); R.render(sc, E.camera); R.setRenderTarget(null);
  E.camera.layers.set(0); sc.overrideMaterial = null; sc.background = bg;
}
function draw(E) { if (S.ctx) drawMask(E); E.composer.render(); }

/* ---------- labels */
function labelEls(E) {
  if (E.lab) return E.lab;
  const box = $('amLabels'); box.innerHTML = '';
  const mk = (cls, text) => { const ln = document.createElement('div'); ln.className = 'am-lead'; const d = document.createElement('div'); d.className = 'am-lab ' + cls; d.innerHTML = '<i></i><span>' + esc(text) + '</span>'; box.append(ln, d); return { el: d, ln }; };
  E.lab = { org: mk('org', 'Origin'), ins: mk('ins', 'Insertion'), mus: mk('mus', '') };
  return E.lab;
}
function placeLabel(E, L, p, side, w, h, placed) {
  // Sticky side + smoothed position + faded opacity: the old code flipped side the frame a point crossed centre and
  // toggled opacity 0/1 at the stage edges, so labels blinked and jumped during the movement.
  if (!p) { L.fade = 0; L.el.style.opacity = 0; L.ln.style.opacity = 0; return; }
  const q = p.clone().project(E.camera);
  const ax = (q.x * .5 + .5) * w, ay = (-q.y * .5 + .5) * h;
  const bw = L.el.offsetWidth || 90;
  if (L.side == null || Math.abs(ax - w / 2) > 42) L.side = side; // hysteresis: flip only well past centre
  const right = L.side > 0;
  let x = right ? Math.min(w - 10 - bw, ax + 34) : Math.max(10, ax - 34 - bw);
  let y = ay - 10;
  for (const o of placed) if (Math.abs(o.y - y) < 30 && Math.abs(o.x - x) < bw) y = o.y + 30;
  placed.push({ x, y });
  if (L.x == null || Math.hypot(x - L.x, y - L.y) > 140) { L.x = x; L.y = y; }
  else { L.x += (x - L.x) * 0.32; L.y += (y - L.y) * 0.32; }
  const inside = q.z < 1 && ay > 70 && ay < h - 50 && ax > 0 && ax < w;
  const outside = q.z >= 1 || ay < 46 || ay > h - 26 || ax < -24 || ax > w + 24;
  L.vis = inside ? true : outside ? false : !!L.vis; // bounds hysteresis, no edge flicker
  L.fade = (L.fade || 0) + ((L.vis ? 1 : 0) - (L.fade || 0)) * 0.22;
  if (L.fade < 0.02) L.fade = L.vis ? L.fade : 0;
  L.el.style.opacity = L.fade.toFixed(2); L.ln.style.opacity = L.fade.toFixed(2);
  L.el.style.transform = 'translate(' + L.x.toFixed(1) + 'px,' + L.y.toFixed(1) + 'px) translateY(-50%)';
  const ex = right ? L.x : L.x + bw, dx = ex - ax, dy = L.y - ay;
  L.ln.style.transform = 'translate(' + ax.toFixed(1) + 'px,' + ay.toFixed(1) + 'px) rotate(' + Math.atan2(dy, dx) + 'rad)';
  L.ln.style.width = Math.hypot(dx, dy).toFixed(1) + 'px';
}
function orbPoints(E) {
  const e = M.muscles.find(x => x.id === S.sel);
  if (!e || !e.mesh) return null;
  return { o: attachPoint(E, e.O, e.oseg, new THREE.Vector3()), i: attachPoint(E, e.I, e.iseg, new THREE.Vector3()) };
}
function updateLabels(E) {
  const L = labelEls(E), w = E.stage.clientWidth, h = E.stage.clientHeight, placed = [];
  const pts = orbPoints(E), show = S.labels && !S.test && pts;
  const f = FM[S.sel];
  if (f && L.mus.name !== f.name) { [L.org, L.ins, L.mus].forEach(x => { x.side = null; x.x = null; x.vis = false; x.fade = 0; }); L.mus.el.querySelector('span').textContent = f.name; L.mus.el.querySelector('i').style.background = f.colour; L.mus.name = f.name; }
  const side = (p) => { const c = E.controls.target.clone().project(E.camera); return p.clone().project(E.camera).x >= c.x ? 1 : -1; };
  if (show) {
    placeLabel(E, L.org, pts.o, side(pts.o), w, h, placed);
    placeLabel(E, L.ins, pts.i, side(pts.i), w, h, placed);
    const mid = pts.o.clone().lerp(pts.i, 0.5);
    placeLabel(E, L.mus, mid, -side(pts.i), w, h, placed);
  } else { [L.org, L.ins, L.mus].forEach(x => { x.el.style.opacity = 0; x.ln.style.opacity = 0; }); }
  const glowOn = E.U.uGlow.value > 0.5;
  E.orbs.forEach((o, k) => {
    o.visible = !!pts && glowOn && (S.labels || S.tab === 'card' || !!S.test);
    if (!pts) return; o.position.copy(k ? pts.i : pts.o);
    const s = 0.9 + 0.1 * Math.sin(E.U.uTime.value * 2.6 + k);
    const d = E.camera.position.distanceTo(o.position);
    o.scale.setScalar(0.024 * s * clamp(d / 1.2, 0.35, 1.4));
  });
}

/* ---------- effort */
function activations(mv, k, ph, dk) {
  // role x phase: lifting (concentric) works hardest, holding less, lowering under control (eccentric) least
  const out = {};
  if (!F || !mv) return out;
  const phase = ph === 1 ? 0.55 + 0.45 * clamp(Math.abs(dk) * 0.8, 0, 1) : ph === 2 ? 0.6 : ph === 3 ? 0.3 : 0.06;
  for (const m of F.muscles) { const r = (m.roles || {})[mv]; if (r) out[m.id] = r * phase; }
  return out;
}
function meters(act) {
  const list = Object.keys(act).filter(id => S.synergists || id === S.sel || ((FM[id] || {}).roles || {})[S.move] !== 0.5)
    .sort((a, b) => (b === S.sel) - (a === S.sel) || act[b] - act[a]);
  if (S.sel && list.indexOf(S.sel) < 0) list.unshift(S.sel);
  return list.slice(0, 3);
}

/* ---------- loop */
function loop() {
  const E = eng; if (!E || !S.open || S.view !== 'viewer') { if (E) E.raf = 0; return; }
  E.raf = G.requestAnimationFrame(loop);
  // dt drives the movement (capped so a stall does not jump it); dtv drives easing of the camera and the effort
  // fill, so a slow device still settles in the same wall-clock time
  const raw = E.clock.getDelta(), dt = Math.min(raw, 0.05), dtv = Math.min(raw, 0.25); E.U.uTime.value += dt;
  if (!M || !E.built) return;
  const k0 = S.k;
  if (S.playing && !S.test && S.move && !S.scrub) { S.t = ((S.t + dt * S.speed * S.dir) % DUR + DUR) % DUR; const c = curve(S.t); S.k = c.k; S.ph = c.ph; }
  if (S.playing && !S.scrub) { const pc = Math.round(S.k * 100); if (pc !== loop.pc) { loop.pc = pc; const ki = $('amK'), ko = $('amKo'); if (ki) ki.value = pc; if (ko) ko.textContent = pc + '%'; } }
  const dk = (S.k - k0) / Math.max(dt, 1e-3);
  if (!S.playing && !S.scrub) S.ph = S.k > 0.01 ? 2 : 0;
  if (S.scrub) S.ph = dk > 0.05 ? 1 : dk < -0.05 ? 3 : (S.k > 0.01 ? 2 : 0);
  if (S.k !== E.lastK || S.move !== E.lastMove || E.dirtyPose) {
    applyPose(E, poseAt(S.move, S.k)); E.lastK = S.k; E.lastMove = S.move; E.dirtyPose = false;
  }
  const act = activations(S.move, S.k, S.ph, dk);
  const sm = Math.min(1, dtv * 6);
  for (const id in E.muscles) {
    const m = E.muscles[id]; const target = act[id] || 0;
    m.userData.act += (target - m.userData.act) * sm;
    if (id === S.sel) {
      const u = m.material.userData; u.uAct.value = m.userData.act;
      const short = clamp((m.userData.L0 - muscleLen(E, m.userData.e)) / m.userData.L0, -0.3, 0.5);
      u.uBulge.value = clamp(m.userData.thick * (0.35 * m.userData.act + 0.9 * Math.max(0, short)), 0, 0.006);
    }
  }
  // HUD
  const ms = $('amMeters');
  if (ms) {
    const ids = meters(act);
    const key = ids.join(',');
    if (ms.dataset.k !== key) {
      ms.dataset.k = key;
      ms.innerHTML = ids.map(id => '<div class="am-meter"><span>' + esc((FM[id] || {}).name || id) + '</span><div class="am-bar"><span data-m="' + esc(id) + '" style="background:' + esc((FM[id] || {}).colour || '#d33') + '"></span></div></div>').join('');
    }
    ms.querySelectorAll('[data-m]').forEach(b => { const m = E.muscles[b.dataset.m]; const v = m ? m.userData.act : (act[b.dataset.m] || 0); b.style.transform = 'scaleX(' + clamp(v, 0, 1).toFixed(3) + ')'; });
  }
  const an = $('amAngle');
  if (an) { const mv = F && F.moves.find(x => x.id === S.move); const txt = mv ? mv.label : ''; if (an.dataset.t !== txt) { an.dataset.t = txt; an.innerHTML = mv ? '<span>Movement</span><b>' + esc(txt) + '</b>' : ''; an.hidden = !mv; } }
  const rs = $('amRoots');
  if (rs && S.nerve && !rs.hidden) {
    const a = (E.muscles[S.sel] || {}).userData; const lvl = a ? a.act : 0; rs.style.setProperty('--fire', lvl.toFixed(2));
    const k = 0.6 + 1.6 * clamp(lvl, 0, 1) * (0.75 + 0.25 * Math.sin(E.U.uTime.value * 9));   // the lit nerve brightens as it fires
    for (const n of E.nerves) if (n.userData.on) n.material.emissiveIntensity = k;
  }
  if (E.camGoal) { E.camGoal.k += dtv * 2.2; const kk = ease(Math.min(1, E.camGoal.k)); E.controls.target.lerp(E.camGoal.t, Math.min(1, kk * 0.2 * Math.max(1, dtv * 60))); E.camera.position.lerp(E.camGoal.p, Math.min(1, kk * 0.2 * Math.max(1, dtv * 60))); if (E.camGoal.k >= 1.4) E.camGoal = null; }
  E.controls.update();
  if (E.panHome) { const off = E.controls.target.clone().sub(E.panHome), d = off.length();
    if (d > E.panMax) { E.controls.target.copy(E.panHome).add(off.multiplyScalar(E.panMax / d)); } }
  _v.copy(E.camera.position).sub(E.controls.target); E.lamps.rotation.y = Math.atan2(_v.x, _v.z) + 0.67;   // 0 at the usual front view
  if (S.shape) refreshShape(E);
  if (S.surface) updateSurfacePoints(E);
  updateLabels(E);
  draw(E);
}
function start() { if (eng && !eng.raf) { eng.clock.getDelta(); eng.raf = G.requestAnimationFrame(loop); } }

/* ---------- picking */
function bindPicking(E) {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  const el = E.renderer.domElement;
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7 || !E.built) { down = null; return; }
    down = null;
    const r = el.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, E.camera);
    const cand = E.bones.filter(b => b.visible).concat(Object.values(E.muscles).filter(m => m.visible));
    const hits = ray.intersectObjects(cand, false);
    if (S.test) return testTap(E, hits);
    if (!hits.length) { tip(null); return; }
    const selHit = hits.find(h => h.object.userData.id === S.sel);
    const first = hits[0];
    if (selHit && (first.object.userData.kind !== 'bone' || selHit.distance - first.distance < 0.02)) { tip(FM[S.sel] ? FM[S.sel].name : null); return; }
    if (first.object.userData.kind === 'muscle') { select(first.object.userData.id); return; }
    if (first.object.userData.kind === 'bone') tip(first.object.userData.label);
  });
}
let tipT = 0;
function tip(text) {
  const t = $('amTip'); if (!t) return;
  clearTimeout(tipT);
  if (!text) { t.hidden = true; return; }
  t.textContent = text; t.hidden = false; tipT = setTimeout(() => { t.hidden = true; }, 2200);
}


/* ---------------------------------------------------------------- Phase 1 + 2 (owner ticked 2026-12-25, UI same)
   Whole-body search and contents, playback, ghost start pose, synergists, bone-first path, anatomy basics,
   simplified shape, single-page plate, progress, export and surface landmarks. Ideas only from the Anatobase
   teardown; every fact, label and shape here comes from our own dataset and meshes. Phase 3 (real-body photos,
   face and hand sets) is not in this build. Export watermark: OFF by default, owner decision pending. */
const EXPORT_WATERMARK = false;
const MANIFESTS = {};                                  // limb -> manifest (bones and nerves for search; geometry stays server only)
let manifestsP = null;
function loadManifests() {
  if (manifestsP) return manifestsP;
  manifestsP = Promise.all(Object.keys(LIMB_DEFAULT).map(l =>
    (PACKS[l] && PACKS[l].M ? Promise.resolve(PACKS[l].M) : json(limbInfo(l).pack).catch(() => null))
      .then(m => { if (m) MANIFESTS[l] = m; }))).then(() => MANIFESTS);
  return manifestsP;
}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Search every muscle (English and Latin name, nerve, roots, region, actions, attachments), every bone and
// every drawn nerve in the four manifests. Related = same nerve or region as the best muscle matches.
function searchAll(q, facts, manifests) {
  const out = { muscles: [], bones: [], nerves: [], related: [] };
  q = norm(q); if (!q || !facts) return out;
  const hit = s => norm(s).includes(q);
  out.muscles = facts.muscles.filter(m => hit(m.name) || hit(m.id) || hit(m.nerve) || hit(m.roots) ||
    hit(regionName(m.region)) || (m.actions || []).some(hit) || (m.origin || []).some(hit) || (m.insertion || []).some(hit));
  const seenB = new Set(), seenN = new Set();
  for (const limb of Object.keys(manifests || {})) {
    const man = manifests[limb]; if (!man) continue;
    (man.bones || []).forEach((b, i) => { const k = limb + ':' + i; if (!b.hide && hit(b.label) && !seenB.has(k)) { seenB.add(k); out.bones.push({ limb, i, label: b.label }); } });
    (man.nerves || []).forEach(n => { const k = limb + ':' + n.key; if (hit(n.label) && !seenN.has(k)) { seenN.add(k); out.nerves.push({ limb, key: n.key, label: n.label }); } });
  }
  const inMain = new Set(out.muscles.map(m => m.id));
  const nerves = new Set(out.muscles.slice(0, 3).map(m => m.nerve.split(/[;(]/)[0].trim().toLowerCase()));
  const regions = new Set(out.muscles.slice(0, 3).map(m => m.region));
  out.related = facts.muscles.filter(m => !inMain.has(m.id) &&
    (nerves.has(m.nerve.split(/[;(]/)[0].trim().toLowerCase()) || regions.has(m.region))).slice(0, 6);
  return out;
}
// Bone-first: which muscles attach to this bone, origin or insertion, from the manifest glow lists.
function boneMuscles(limb, boneIdx, manifests, facts) {
  const man = (manifests || MANIFESTS)[limb]; if (!man) return [];
  const out = [];
  for (const e of man.muscles || []) {
    const kinds = (e.glow || []).filter(g => g.b === boneIdx).map(g => g.k);
    if (!kinds.length) continue;
    const f = (facts || F).muscles.find(m => m.id === e.id); if (!f) continue;
    out.push({ f, origin: kinds.includes('o'), insertion: kinds.includes('i') });
  }
  return out.sort((a, b) => a.f.name.localeCompare(b.f.name));
}
/* Anatomy basics: standard definitions as in the references already cited in About
   (Gray's Anatomy for Students, Moore, Snell, Chaurasia). No new facts about any muscle. */
const BASICS = [
  ['Anatomical position and planes', [
    'Anatomical position: standing upright, facing forward, arms by the sides, palms facing forward. Every direction in anatomy is described from this position.',
    'Sagittal plane divides left from right. Flexion and extension happen in this plane.',
    'Coronal (frontal) plane divides front from back. Abduction and adduction happen in this plane.',
    'Transverse (horizontal) plane divides top from bottom. Rotation happens in this plane.',
    'Medial is towards the midline, lateral away from it. Proximal is nearer the trunk, distal farther. Superficial is nearer the skin, deep farther from it.']],
  ['Words for movement', [
    'Flexion bends a joint or brings two parts closer. Extension straightens it. Hyperextension goes past straight.',
    'Abduction moves a part away from the midline. Adduction brings it towards the midline.',
    'Medial rotation turns the front of a part towards the midline. Lateral rotation turns it away.',
    'Pronation turns the palm down or back. Supination turns the palm up or forward.',
    'Dorsiflexion lifts the foot up. Plantar flexion points the toes down. Inversion turns the sole in, eversion turns it out.',
    'Protraction pushes forward, retraction pulls back. Elevation lifts, depression lowers. Circumduction is a cone-shaped combination of movements.']],
  ['Joint types', [
    'Fibrous joints allow little or no movement: sutures of the skull, the teeth in their sockets, the interosseous membrane between radius and ulna.',
    'Cartilaginous joints allow slight movement: the pubic symphysis and the discs between vertebrae (secondary), growth plates (primary).',
    'Synovial joints move freely and have a capsule, cartilage and synovial fluid. Hinge (elbow, knee), ball and socket (shoulder, hip), pivot (atlanto-axial, radio-ulnar), condyloid (wrist, knuckles), saddle (thumb base) and plane (wrist and ankle small bones) are the shapes.']],
  ['How muscles are classified', [
    'By shape: flat (external oblique), pennate with feather-like fibres (deltoid, rectus femoris), fusiform spindle-shaped (biceps brachii), quadrate four-sided (pronator quadratus), circular around an opening (orbicularis oculi), and muscles with more than one belly or head (digastric, triceps).',
    'Origin is the attachment that usually stays still, often proximal. Insertion is the attachment that usually moves, often distal. Red marks origin and blue insertion in AnatoMotion.',
    'Prime mover (agonist) does most of the work. Synergists help it. Antagonists oppose it and relax or lengthen. Fixators steady the origin so the movement is clean.',
    'Concentric contraction shortens the muscle. Eccentric contraction lengthens it under control, like lowering a weight. Isometric contraction holds length while tension rises.']],
  ['Nerves and roots', [
    'A spinal nerve root value such as C5, C6 means fibres from those cord segments supply the muscle. Testing a movement tests its roots as well as its nerve.',
    'A plexus is where roots mix and resort into named nerves, for example the brachial plexus in the neck and axilla and the lumbosacral plexus in the pelvis.',
    'Cranial nerves supply most face, jaw and tongue muscles. Their root strip in AnatoMotion shows a note instead of spinal roots.']],
];
function basicsHtml() {
  return BASICS.map(([t, lines]) => '<article class="am-card am-basic"><h2>' + esc(t) + '</h2>' +
    lines.map(l => '<p>' + esc(l) + '</p>').join('') + '</article>').join('') +
    '<div class="am-foot">Standard definitions, as in the references in About.</div>';
}
/* Progress, kept on this phone only (localStorage): muscles studied, Test me scores, study days and streak. */
const PROG_KEY = 'smd_am_progress';
function progressLoad() {
  try { const p = JSON.parse(G.localStorage.getItem(PROG_KEY) || '{}');
    return { studied: p.studied || {}, tests: Array.isArray(p.tests) ? p.tests : [], days: Array.isArray(p.days) ? p.days : [] };
  } catch (e) { return { studied: {}, tests: [], days: [] }; }
}
function progressSave(p) { try { G.localStorage.setItem(PROG_KEY, JSON.stringify(p)); } catch (e) {} }
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function progressTouch(p, now) { const k = dayKey(now); if (!p.days.includes(k)) p.days.push(k); return p; }
function recordStudied(id) { if (!id) return; const p = progressTouch(progressLoad(), Date.now()); p.studied[id] = Date.now(); progressSave(p); }
function recordTest(id, score, total) {
  const p = progressTouch(progressLoad(), Date.now());
  p.tests.push({ id, score, total, ts: Date.now() }); if (p.tests.length > 300) p.tests = p.tests.slice(-300);
  progressSave(p);
}
function progressStats(p, now) {
  const studied = Object.keys(p.studied || {}).length;
  const byMuscle = {};
  for (const t of p.tests || []) { const b = byMuscle[t.id] || (byMuscle[t.id] = { got: 0, of: 0, n: 0 }); b.got += t.score; b.of += t.total; b.n++; }
  const weak = Object.keys(byMuscle).map(id => ({ id, pct: byMuscle[id].of ? byMuscle[id].got / byMuscle[id].of : 1, n: byMuscle[id].n }))
    .filter(w => w.pct < 1).sort((a, b) => a.pct - b.pct || b.n - a.n).slice(0, 8);
  const days = new Set(p.days || []); let streak = 0;
  for (let d = new Date(now); ; d.setDate(d.getDate() - 1)) {
    if (days.has(dayKey(d.getTime()))) streak++;
    else if (streak === 0 && dayKey(d.getTime()) === dayKey(now)) continue;   // today not studied yet does not break it
    else break;
    if (streak > 3650) break;
  }
  const got = (p.tests || []).reduce((a, t) => a + t.score, 0), of = (p.tests || []).reduce((a, t) => a + t.total, 0);
  return { studied, tests: (p.tests || []).length, pct: of ? Math.round(got / of * 100) : null, weak, streak };
}
function progressHtml() {
  const st = progressStats(progressLoad(), Date.now());
  const total = F ? F.muscles.length : 169;
  const weak = st.weak.filter(w => FM[w.id]).map(w =>
    '<button class="am-row" data-am="muscle" data-id="' + esc(w.id) + '"><i style="background:' + esc(FM[w.id].colour) + '"></i>' +
    '<span class="am-row-t"><b>' + esc(FM[w.id].name) + '</b><span>Test me ' + Math.round(w.pct * 100) + '% over ' + w.n + (w.n === 1 ? ' test' : ' tests') + '</span></span>' +
    '<span class="am-arrow" aria-hidden="true">\u2197</span></button>').join('');
  return '<div class="am-stats am-prog-stats">' +
    '<div class="am-stat"><b>' + st.studied + '</b><span>of ' + total + ' studied</span></div>' +
    '<div class="am-stat"><b>' + st.streak + '</b><span>' + (st.streak === 1 ? 'day' : 'days') + ' streak</span></div>' +
    '<div class="am-stat"><b>' + (st.pct == null ? '–' : st.pct + '%') + '</b><span>Test me score</span></div></div>' +
    (weak ? '<section class="am-grp"><h3>Weak muscles<span>tap to revise</span></h3>' + weak + '</section>'
      : '<div class="am-empty">Open a muscle to start. Test me scores and weak muscles will show here.</div>') +
    '<div class="am-foot">Progress is kept on this phone only.</div>';
}
/* Home contents: Muscles (search everything), Bones (bone-first), Basics, Progress. Same rows and chips as before. */
function muscleRow(m, sub) {
  return '<button class="am-row" data-am="muscle" data-id="' + esc(m.id) + '"><i style="background:' + esc(m.colour) + '"></i>' +
    '<span class="am-row-t"><b>' + esc(m.name) + '</b><span>' + esc(sub || (m.nerve.split(/[;(]/)[0].trim() + (m.roots ? ' · ' + shortRoots(m) : ''))) + '</span></span>' +
    '<span class="am-arrow" aria-hidden="true">\u2197</span></button>';
}
function homeListHtml() {
  if (!F) return '<div class="am-empty">Loading the muscles…</div>';
  if (S.homeTab === 'basics') return basicsHtml();
  if (S.homeTab === 'progress') return progressHtml();
  if (S.homeTab === 'bones') {
    if (!Object.keys(MANIFESTS).length) return '<div class="am-empty">Loading the bones…</div>';
    const q = norm(S.q);
    return Object.keys(LIMB_DEFAULT).map(limb => {
      const man = MANIFESTS[limb]; if (!man) return '';
      const bones = man.bones.map((b, i) => ({ b, i })).filter(x => !x.b.hide && (!q || norm(x.b.label).includes(q)));
      if (!bones.length) return '';
      return '<section class="am-grp"><h3>' + esc(LIMB_NAME[limb]) + ' bones<span>' + bones.length + '</span></h3>' +
        bones.map(({ b, i }) => {
          const key = limb + ':' + i, open = S.openBone === key;
          const ms = open ? boneMuscles(limb, i) : [];
          return '<button class="am-row" data-am="bone" data-id="' + esc(key) + '" aria-expanded="' + open + '"><i style="background:#d8cab2"></i>' +
            '<span class="am-row-t"><b>' + esc(b.label) + '</b><span>' + (open ? ms.length + ' muscles attach here' : 'Tap for the muscles that attach here') + '</span></span>' +
            '<span class="am-arrow" aria-hidden="true">' + (open ? '⌄' : '›') + '</span></button>' +
            (open ? (ms.length ? ms.map(x => muscleRow(x.f, (x.origin ? 'Origin' : '') + (x.origin && x.insertion ? ' and insertion' : x.insertion ? 'Insertion' : '') + ' · ' + regionName(x.f.region))).join('')
              : '<div class="am-empty">No muscle in this part attaches here.</div>') : '');
        }).join('') + '</section>';
    }).join('') || '<div class="am-empty">No bone matches that search.</div>';
  }
  const q = S.q.trim();
  if (!q) {
    return F.regions.map(r => ({ r, ms: F.muscles.filter(m => m.region === r.id) })).filter(g => g.ms.length)
      .map(g => '<section class="am-grp"><h3>' + esc(g.r.name) + '<span>' + g.ms.length + '</span></h3>' + g.ms.map(m => muscleRow(m)).join('') + '</section>').join('');
  }
  const r = searchAll(q, F, MANIFESTS);
  let html = '';
  if (r.muscles.length) html += '<section class="am-grp"><h3>Muscles<span>' + r.muscles.length + '</span></h3>' +
    r.muscles.map(m => muscleRow(m, regionName(m.region) + ' · ' + m.nerve.split(/[;(]/)[0].trim() + (m.roots ? ' · ' + shortRoots(m) : ''))).join('') + '</section>';
  if (r.bones.length) html += '<section class="am-grp"><h3>Bones<span>' + r.bones.length + '</span></h3>' +
    r.bones.map(b => '<button class="am-row" data-am="bone" data-id="' + esc(b.limb + ':' + b.i) + '"><i style="background:#d8cab2"></i>' +
      '<span class="am-row-t"><b>' + esc(b.label) + '</b><span>' + esc(LIMB_NAME[b.limb]) + ' · tap for attaching muscles</span></span>' +
      '<span class="am-arrow" aria-hidden="true">›</span></button>').join('') + '</section>';
  if (r.nerves.length) html += '<section class="am-grp"><h3>Nerves<span>' + r.nerves.length + '</span></h3>' +
    r.nerves.map(n => '<button class="am-row" data-am="nerveq" data-id="' + esc(n.label) + '"><i style="background:#f6c94a"></i>' +
      '<span class="am-row-t"><b>' + esc(n.label) + '</b><span>' + esc(LIMB_NAME[n.limb]) + ' · tap for its muscles</span></span>' +
      '<span class="am-arrow" aria-hidden="true">›</span></button>').join('') + '</section>';
  if (r.related.length) html += '<section class="am-grp"><h3>Related<span>same nerve or region</span></h3>' + r.related.map(m => muscleRow(m)).join('') + '</section>';
  return html || '<div class="am-empty">Nothing matches that search. Try a muscle, bone, nerve or root like C6.</div>';
}
function homeTabsHtml() {
  const tab = (id, label) => '<button class="am-chip" data-am="hometab" data-id="' + id + '" aria-pressed="' + (S.homeTab === id) + '">' + label + '</button>';
  return '<div class="am-row2 am-hometabs" role="group" aria-label="Contents">' +
    tab('muscles', 'Muscles') + tab('bones', 'Bones first') + tab('basics', 'Basics') + tab('progress', 'Progress') + '</div>';
}
/* Simplified shape: fan for broad sheet muscles, block for flat or quadrate ones, cone for the rest.
   A teaching abstraction from our own origin, insertion and thickness, never a traced plate. */
function shapeKind(f) {
  const s = ((f.group || '') + ' ' + f.id).toLowerCase();
  if (/pectoralis|trapezius|latissimus|gluteus|deltoid|temporalis|fan/.test(s)) return 'fan';
  if (/oblique|transversus|rectus_abdominis|quadratus|platysma|intercostal|diaphragm|sheet|abdominal/.test(s)) return 'block';
  return 'cone';
}
/* Surface landmarks: named bony points a doctor palpates, placed at the nearest point of that bone in our
   own model. Approximate by design; the panel says so. [name, bone label, corner x/y/z -1..1] */
const SURFACE = {
  upper_limb: [['Acromion', 'Scapula', [-1, 1, 0]], ['Spine of scapula', 'Scapula', [0, 1, -1]], ['Lateral epicondyle', 'Humerus', [-1, -1, 0]],
    ['Medial epicondyle', 'Humerus', [1, -1, 0]], ['Olecranon', 'Ulna', [0, 1, -1]], ['Radial styloid', 'Radius', [-1, -1, 0]], ['Pisiform', 'Pisiform', [0, 0, 1]]],
  lower_limb: [['Anterior superior iliac spine', 'Hip bone', [0, 1, 1]], ['Iliac crest', 'Hip bone', [0, 1, 0]], ['Greater trochanter', 'Femur', [-1, 1, 0]],
    ['Patella', 'Patella', [0, 0, 1]], ['Tibial tuberosity', 'Tibia', [0, 1, 1]], ['Medial malleolus', 'Tibia', [1, -1, 0]],
    ['Lateral malleolus', 'Fibula', [-1, -1, 0]], ['Calcaneus', 'Calcaneus', [0, 0, -1]]],
  trunk: [['Xiphoid process', 'Xiphoid process', [0, -1, 1]], ['Costal margin', 'Right 7th costal cartilage', [-1, -1, 1]],
    ['Iliac crest', 'Right hip bone', [-1, 1, 0]], ['Anterior superior iliac spine', 'Right hip bone', [-1, 0, 1]], ['L3 spinous process', 'L3 vertebra', [0, 0, -1]]],
  head_neck: [['Mastoid process', 'Right temporal bone', [-1, -1, -1]], ['Angle of mandible', 'Mandible', [-1, -1, -1]],
    ['Zygomatic arch', 'Right zygomatic bone', [-1, 0, 0]], ['Hyoid bone', 'Hyoid bone', [0, 0, 1]], ['Thyroid cartilage', 'Thyroid cartilage', [0, 0, 1]]],
};
function surfaceHtml() {
  if (!S.surface) return '';
  const pts = SURFACE[LIMB] || [];
  return '<div class="am-sec"><h3>Surface landmarks</h3><p>' + pts.map(p => esc(p[0])).join(' · ') +
    '</p><p class="am-soft-note">Shown at the nearest bone point on the model, so positions are approximate. Palpate on the person, not the model.</p></div>';
}
/* 3D overlays: ghost start pose, simplified shape with line of pull, surface shell and landmark points. */
function overlayGroup(E, key) {
  if (!E[key]) { E[key] = new THREE.Group(); E[key].visible = false; E.scene.add(E[key]); }
  return E[key];
}
function refreshGhost(E) {
  const g = overlayGroup(E, 'ghostG');
  g.visible = !!S.ghost && !!E.built && !S.test;
  if (!g.visible) return;
  const key = S.sel + '|' + S.move + '|' + LIMB;
  if (g.userData.key === key) return;
  g.userData.key = key;
  while (g.children.length) { const c = g.children.pop(); g.remove(c); if (c.geometry && c.userData.own) c.geometry.dispose(); }
  const mat = new THREE.MeshBasicMaterial({ color: S.bg === 'white' ? 0x0a5cc7 : 0x8bb9ff, wireframe: true, transparent: true, opacity: 0.16, depthWrite: false });
  applyPose(E, poseAt(S.move, 0));                       // start pose matrices, restored by the loop (dirtyPose)
  for (const b of E.bones) {
    if (!b.visible || b.userData.seg == null) continue;
    const m = new THREE.Mesh(b.geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(b.matrix); m.renderOrder = 2; g.add(m);
  }
  const pts = orbPoints(E);
  if (pts) {
    const geo = new THREE.BufferGeometry().setFromPoints([pts.o, pts.i]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd775, transparent: true, opacity: 0.8 }));
    line.userData.own = true; line.renderOrder = 3; g.add(line);
  }
  E.dirtyPose = true;
}
function refreshShape(E) {
  const g = overlayGroup(E, 'shapeG');
  const f = FM[S.sel], mesh = E.muscles[S.sel];
  g.visible = !!S.shape && !!E.built && !!f && !!mesh && !S.test;
  if (!g.visible) return;
  const kind = shapeKind(f), key = S.sel + '|' + kind;
  if (g.userData.key !== key) {
    g.userData.key = key;
    while (g.children.length) { const c = g.children.pop(); g.remove(c); if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }
    const geo = kind === 'block' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.ConeGeometry(1, 1, 28, 1, true);
    const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(f.colour), transparent: true, opacity: 0.5, roughness: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 4; m.name = 'am-shape'; g.add(m);
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, 0xffd775, 0.02, 0.012);
    arrow.name = 'am-pull'; g.add(arrow);
  }
  const pts = orbPoints(E); if (!pts) { g.visible = false; return; }
  const dir = pts.i.clone().sub(pts.o), len = Math.max(dir.length(), 0.01); dir.normalize();
  const r = clamp((mesh.userData.thick || 0.01) * 1.5, 0.008, 0.055);
  const m = g.children.find(c => c.name === 'am-shape'), arrow = g.children.find(c => c.name === 'am-pull');
  m.position.copy(pts.o).lerp(pts.i, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  m.scale.set(kind === 'block' ? r * 1.7 : r, len, kind === 'fan' ? r * 0.35 : r);
  arrow.position.copy(pts.o); arrow.setDirection(dir); arrow.setLength(len, Math.min(0.03, len * 0.25), 0.014);
}
function refreshSurface(E) {
  const g = overlayGroup(E, 'surfaceG');
  g.visible = !!S.surface && !!E.built && !S.test;
  if (!g.visible) return;
  const key = LIMB + '|' + S.sel;
  if (g.userData.key === key) { updateSurfacePoints(E); return; }
  g.userData.key = key;
  while (g.children.length) { const c = g.children.pop(); g.remove(c); if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }
  // translucent skin shell around the bones on screen, plus a point at each palpable landmark
  _box.makeEmpty();
  for (const b of E.bones) { if (!b.visible) continue; b.geometry.computeBoundingBox(); _box.union(b.geometry.boundingBox.clone().applyMatrix4(b.matrix)); }
  if (!_box.isEmpty()) {
    const ctr = _box.getCenter(new THREE.Vector3()), sz = _box.getSize(new THREE.Vector3());
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 20),
      new THREE.MeshPhysicalMaterial({ color: 0xe8b48f, transparent: true, opacity: 0.10, roughness: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    shell.position.copy(ctr); shell.scale.set(sz.x * 1.12, sz.y * 1.04, sz.z * 1.25); shell.renderOrder = 1; shell.name = 'am-skin'; g.add(shell);
  }
  const dotGeo = new THREE.SphereGeometry(0.006, 14, 10);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffd775, depthTest: false, transparent: true, opacity: 0.95 });
  for (const [name, label, corner] of SURFACE[LIMB] || []) {
    const bone = E.bones.find(b => b.userData.label === label); if (!bone) continue;
    const d = new THREE.Mesh(dotGeo, dotMat); d.renderOrder = 8; d.name = 'am-landmark';
    d.userData = { label: name, bone, corner }; g.add(d);
  }
  updateSurfacePoints(E);
}
function updateSurfacePoints(E) {
  const g = E.surfaceG; if (!g || !g.visible) return;
  for (const d of g.children) {
    if (d.name !== 'am-landmark') continue;
    const b = d.userData.bone; b.geometry.computeBoundingBox();
    const bb = b.geometry.boundingBox, c = d.userData.corner;
    _v.set(c[0] < 0 ? bb.min.x : c[0] > 0 ? bb.max.x : (bb.min.x + bb.max.x) / 2,
           c[1] < 0 ? bb.min.y : c[1] > 0 ? bb.max.y : (bb.min.y + bb.max.y) / 2,
           c[2] < 0 ? bb.min.z : c[2] > 0 ? bb.max.z : (bb.min.z + bb.max.z) / 2);
    d.position.copy(_v.applyMatrix4(b.matrix));
  }
}
function refreshOverlays(E) { if (!E || !E.built) return; refreshGhost(E); refreshShape(E); refreshSurface(E); }
/* Snapshot, plate and export. The 3D canvas is copied in the same task as a render, so no
   preserveDrawingBuffer change (that costs performance on every frame). */
function snapshotCanvas(crop) {
  if (!eng || !eng.built) return null;
  draw(eng);
  const src = eng.renderer.domElement;
  const sw = crop === 'centre' ? Math.round(src.width * 0.62) : src.width;
  const sh = crop === 'centre' ? Math.round(src.height * 0.62) : src.height;
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, sw, sh);
  return c;
}
function wrapText(g, text, x, y, maxW, lh) {
  const words = String(text || '').split(/\s+/); let line = '';
  for (const w of words) {
    if (g.measureText(line + ' ' + w).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) { g.fillText(line, x, y); y += lh; }
  return y;
}
function plateCanvas(scope) {
  const f = FM[S.sel]; if (!f) return null;
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#14161c'; g.font = '700 54px -apple-system, Inter, sans-serif';
  const region = scope === 'region';
  g.fillText(region ? regionName(f.region) : f.name, 72, 110);
  g.font = '400 30px -apple-system, Inter, sans-serif'; g.fillStyle = '#4a5060';
  g.fillText(region ? LIMB_NAME[f.limb] + ' · AnatoMotion plate' : regionName(f.region) + ' · ' + LIMB_NAME[f.limb] + ' · AnatoMotion plate', 72, 158);
  const snap = snapshotCanvas('full');
  let y = 196;
  if (snap) { const h = Math.min(620, W - 144); g.drawImage(snap, 72, y, W - 144, h); y += h + 44; }
  g.fillStyle = '#14161c';
  const sec = (title, body) => {
    if (y > H - 150) return;
    g.font = '700 30px -apple-system, Inter, sans-serif'; g.fillText(title, 72, y); y += 40;
    g.font = '400 29px -apple-system, Inter, sans-serif';
    for (const line of [].concat(body)) y = wrapText(g, line, 72, y, W - 144, 38);
    y += 22;
  };
  if (region) {
    for (const m of regionMuscles(f.region)) {
      if (y > H - 170) { sec('More', 'See the app for the rest of this region.'); break; }
      sec(m.name, m.nerve.split(/[;(]/)[0].trim() + (m.roots ? ' · Roots ' + shortRoots(m) : '') + ' · ' + (m.actions[0] || ''));
    }
  } else {
    sec('Origin', f.origin); sec('Insertion', f.insertion);
    sec('Nerve', f.nerve + (f.roots ? ' Roots: ' + f.roots : ''));
    sec('Main blood supply', f.blood); sec('Actions', f.actions);
    sec('Clinical link', f.clinical);
  }
  g.font = '400 24px -apple-system, Inter, sans-serif'; g.fillStyle = '#5c6271';
  g.fillText('AnatoMotion by StewardMD. Educational reference only.' + (EXPORT_WATERMARK ? ' AnatoMotion' : ''), 72, H - 64);
  return c;
}
/* A one-page PDF holding the plate as a JPEG, built by hand so no library is bundled. */
function pdfFromJpeg(jpeg, w, h) {
  const enc = s => new TextEncoder().encode(s);
  const parts = [], offs = []; let len = 0;
  const push = b => { parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; push(enc(n + ' 0 obj\n')); push(body); push(enc('\nendobj\n')); };
  push(enc('%PDF-1.4\n'));
  obj(1, enc('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, enc('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>'));
  offs[4] = len; push(enc('4 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h +
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'));
  push(jpeg); push(enc('\nendstream\nendobj\n'));
  const content = 'q 595 0 0 842 0 0 cm /Im Do Q';
  obj(5, enc('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
  const xref = len;
  push(enc('xref\n0 6\n0000000000 65535 f \n' + [1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')));
  push(enc('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF'));
  const out = new Uint8Array(len); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return new Blob([out], { type: 'application/pdf' });
}
/* Animated GIF with a fixed 3-3-2 palette and LZW, small enough to bundle and honest about quality:
   a teaching clip, not a master. Frames are RGBA ImageData-like {data,width,height}. */
function gifEncode(frames, delayCs) {
  const w = frames[0].width, h = frames[0].height, bytes = [];
  const put = (...bs) => bs.forEach(b => bytes.push(b & 255));
  const put16 = v => put(v, v >> 8);
  'GIF89a'.split('').forEach(ch => put(ch.charCodeAt(0)));
  put16(w); put16(h); put(0xF7, 0, 0);
  for (let i = 0; i < 256; i++) put((i >> 5) * 36, ((i >> 2) & 7) * 36, (i & 3) * 85);
  put(0x21, 0xFF, 11); 'NETSCAPE2.0'.split('').forEach(ch => put(ch.charCodeAt(0)));
  put(3, 1, 0, 0, 0);                                            // loop forever
  for (const fr of frames) {
    put(0x21, 0xF9, 4, 0); put16(delayCs); put(0, 0);
    put(0x2C); put16(0); put16(0); put16(w); put16(h); put(0);
    const idx = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) idx[i] = ((fr.data[i * 4] >> 5) << 5) | ((fr.data[i * 4 + 1] >> 5) << 2) | (fr.data[i * 4 + 2] >> 6);
    put(8);                                                      // LZW minimum code size
    let dict = new Map(), next = 258, codeSize = 9;
    const reset = () => { dict = new Map(); next = 258; codeSize = 9; };
    let bitBuf = 0, bitLen = 0; const packed = [];
    const emit = code => {
      bitBuf |= code << bitLen; bitLen += codeSize;
      while (bitLen >= 8) { packed.push(bitBuf & 255); bitBuf >>= 8; bitLen -= 8; }
    };
    emit(256);
    let cur = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = cur * 256 + k;
      if (dict.has(key)) { cur = dict.get(key); continue; }
      emit(cur);
      if (next < 4096) { dict.set(key, next++); if (next > (1 << codeSize) && codeSize < 12) codeSize++; }
      else { emit(256); reset(); }
      cur = k;
    }
    emit(cur); emit(257);
    if (bitLen > 0) packed.push(bitBuf & 255);
    for (let i = 0; i < packed.length; i += 255) { const chunk = packed.slice(i, i + 255); put(chunk.length); chunk.forEach(b => put(b)); }
    put(0);
  }
  put(0x3B);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}
function saveBlob(blob, name) {
  try {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(() => {}); return; }
  } catch (e) {}
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function exportStatus(text) { const el = $('amExpStatus'); if (el) el.textContent = text; }
function labelledCanvas(c) {
  if (!S.exp.labels) return c;
  const f = FM[S.sel], g = c.getContext('2d');
  g.font = '700 ' + Math.max(18, Math.round(c.width * 0.035)) + 'px -apple-system, Inter, sans-serif';
  const label = f.name + '  ·  Origin red, insertion blue';
  const w = g.measureText(label).width + 36, h = Math.max(40, c.width * 0.07);
  g.fillStyle = 'rgba(10,12,16,.72)'; g.beginPath(); g.roundRect(16, c.height - h - 16, w, h, 14); g.fill();
  g.fillStyle = '#ffffff'; g.fillText(label, 34, c.height - 16 - h / 2 + Math.max(7, c.width * 0.012));
  return c;
}
/* Drive the movement frame by frame for GIF, or in real time for MP4 recording, then put the play state back. */
async function driveMovement(frames, onFrame) {
  const was = { t: S.t, k: S.k, playing: S.playing };
  S.playing = false;
  for (let i = 0; i < frames; i++) {
    S.t = (i / frames) * DUR * S.exp.loops % DUR;
    const c = curve(S.t); S.k = c.k; S.ph = c.ph;
    if (eng) eng.dirtyPose = true;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    await onFrame(i);
  }
  S.t = was.t; S.k = was.k; S.playing = was.playing;
  if (eng) eng.dirtyPose = true;
  renderPanel();
}
async function exportNow() {
  const f = FM[S.sel]; if (!f || !eng || !eng.built) { exportStatus('Open the 3D muscle first, then export.'); return; }
  const base = 'anatomotion-' + f.id;
  try {
    exportStatus('Making your ' + S.exp.format.toUpperCase() + '…');
    if (S.exp.format === 'png') {
      const c = labelledCanvas(snapshotCanvas(S.exp.crop));
      c.toBlob(b => { saveBlob(b, base + '.png'); exportStatus('PNG ready. Check your downloads or share sheet.'); }, 'image/png');
      return;
    }
    if (S.exp.format === 'gif') {
      const frames = [];
      await driveMovement(28 * S.exp.loops, () => {
        const snap = snapshotCanvas(S.exp.crop); if (!snap) return;
        const w = 360, h = Math.round(360 * snap.height / snap.width);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(labelledCanvas(snap), 0, 0, w, h);
        frames.push(c.getContext('2d').getImageData(0, 0, w, h));
      });
      saveBlob(gifEncode(frames, Math.max(3, Math.round(14 / S.speed))), base + '.gif');
      exportStatus('GIF ready. Check your downloads or share sheet.');
      return;
    }
    const canvas = eng.renderer.domElement;
    const mime = ['video/mp4', 'video/webm'].find(m => G.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime || !canvas.captureStream) { exportStatus('Video recording is not available on this phone. GIF and PNG still work.'); return; }
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime });
    const chunks = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start();
    const totalMs = DUR * 1000 * S.exp.loops / S.speed, t0 = performance.now(), was = { t: S.t, playing: S.playing };
    S.playing = false;
    await new Promise(resolve => {
      const step = now => {
        const el = now - t0;
        if (el >= totalMs) return resolve();
        S.t = (el / 1000 * S.speed) % DUR; const c = curve(S.t); S.k = c.k; S.ph = c.ph;
        if (eng) eng.dirtyPose = true;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    rec.stop(); await done;
    S.t = was.t; S.playing = was.playing; renderPanel();
    const ext = mime === 'video/mp4' ? 'mp4' : 'webm';
    saveBlob(new Blob(chunks, { type: mime }), base + '.' + ext);
    exportStatus(ext === 'mp4' ? 'MP4 ready. Check your downloads or share sheet.'
      : 'This phone records WebM, not MP4, so the file is WebM. GIF and PNG are exact.');
  } catch (e) {
    exportStatus('Export did not finish. Try PNG, or close and open AnatoMotion again.');
  }
}
function plateNow(format) {
  const f = FM[S.sel]; if (!f) return;
  const c = plateCanvas(S.plateScope); if (!c) { exportStatus('Open the 3D muscle first, then make the plate.'); return; }
  const base = 'anatomotion-plate-' + (S.plateScope === 'region' ? f.region : f.id);
  if (format === 'png') { c.toBlob(b => { saveBlob(b, base + '.png'); exportStatus('Plate PNG ready.'); }, 'image/png'); return; }
  const b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1];
  const bin = atob(b64), jpeg = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
  saveBlob(pdfFromJpeg(jpeg, c.width, c.height), base + '.pdf');
  exportStatus('Plate PDF ready.');
}
function exportHtml(f) {
  const chip = (group, val, label) => '<button class="am-chip" data-am="exp" data-id="' + group + ':' + val + '" aria-pressed="' +
    (String(S.exp[group]) === String(val)) + '">' + label + '</button>';
  return '<div class="am-sec"><h3>Plate and export</h3>' +
    '<div class="am-row2">' +
      '<button class="am-chip" data-am="plateScope" data-id="muscle" aria-pressed="' + (S.plateScope === 'muscle') + '">Muscle plate</button>' +
      '<button class="am-chip" data-am="plateScope" data-id="region" aria-pressed="' + (S.plateScope === 'region') + '">Region plate</button>' +
      '<button class="am-btn ghost" data-am="plate" data-id="png">Plate PNG</button>' +
      '<button class="am-btn ghost" data-am="plate" data-id="pdf">Plate PDF</button></div>' +
    '<div class="am-row2 am-exp-row">' + chip('format', 'png', 'PNG') + chip('format', 'gif', 'GIF') + chip('format', 'mp4', 'MP4') +
      chip('loops', 1, '1 loop') + chip('loops', 2, '2 loops') + chip('loops', 3, '3 loops') + '</div>' +
    '<div class="am-row2 am-exp-row">' +
      '<button class="am-chip" data-am="exp" data-id="labels:' + (!S.exp.labels) + '" aria-pressed="' + S.exp.labels + '">Labels</button>' +
      chip('crop', 'full', 'Full view') + chip('crop', 'centre', 'Centre crop') +
      '<button class="am-btn" data-am="export">Export</button></div>' +
    '<p class="am-soft-note" id="amExpStatus" role="status">Exports use the current view and speed. No watermark.</p></div>';
}
function playbackHtml() {
  const speed = v => '<button class="am-chip" data-am="speed" data-id="' + v + '" aria-pressed="' + (S.speed === v) + '">' + v + '×</button>';
  return '<div class="am-row2 am-playback" role="group" aria-label="Playback">' +
    '<button class="am-btn am-play" data-am="step" data-id="-1" aria-label="Step back">' + ico('skip_previous') + '</button>' +
    '<button class="am-btn am-play" data-am="step" data-id="1" aria-label="Step forward">' + ico('skip_next') + '</button>' +
    '<button class="am-chip" data-am="reverse" aria-pressed="' + (S.dir < 0) + '">' + ico('swap_horiz') + 'Reverse</button>' +
    speed(0.25) + speed(0.5) + speed(1) + speed(2) + '</div>';
}
function pathHtml(f) {
  return '<div class="am-path" aria-label="Learning path"><span>Bone</span><i>›</i><span class="on">' + esc(f.name) + '</span><i>›</i><span>Function</span><i>›</i><span>Motion</span></div>';
}

/* ---------------------------------------------------------------- panel */
function rootsHtml(f) {
  const lit = f.rootsLit || {};
  const none = !Object.keys(lit).length;
  const info = limbInfo(f.limb || 'upper_limb');
  let roots = info.roots || ROOTS;
  const chip = r => '<span class="am-rt' + (lit[r] ? ' on' : '') + '" style="--lit:' + (lit[r] || 0) + '">' + r + '</span>';
  // a muscle of the trunk or neck with a cranial nerve shows the note alone (its own strip would be all unlit)
  if (info.window && none) return '<div class="am-rootnote">Motor supply is a cranial nerve, not the spinal roots.</div>';
  if (info.window && !none) {
    const idx = roots.map((r, i) => lit[r] ? i : -1).filter(i => i >= 0), a = idx[0], b = idx[idx.length - 1];
    if (b - a + 1 > 8) return '<div class="am-rootrow" aria-label="Spinal nerve roots">' + chip(roots[a]) + '<span class="am-rtto">to</span>' + chip(roots[b]) + '</div>';
    roots = roots.slice(Math.max(0, a - 1), Math.min(roots.length, b + 2));
  }
  return '<div class="am-rootrow" aria-label="Spinal nerve roots">' + roots.map(chip).join('') + '</div>' +
    (none ? '<div class="am-rootnote">Motor supply is a cranial nerve, not these spinal roots.</div>' : '');
}
function factsHtml(f) {
  return '<div class="am-facts">' +
    '<div class="am-fact"><span class="am-dot org"></span><div><span class="am-k">Origin</span>' + f.origin.map(esc).join('<br>') + '</div></div>' +
    '<div class="am-fact"><span class="am-dot ins"></span><div><span class="am-k">Insertion</span>' + f.insertion.map(esc).join('<br>') + '</div></div>' +
    '<div class="am-fact"><span class="am-dot nrv"></span><div><span class="am-k">Nerve</span>' + esc(f.nerve) + (f.roots ? '<span class="am-roots-t">Roots: ' + esc(f.roots) + '</span>' : '') + '</div></div>' +
    '<div class="am-fact"><span class="am-dot art"></span><div><span class="am-k">Main blood supply</span>' + esc(f.blood) + '</div></div></div>';
}
function regionMuscles(r) { return F.muscles.filter(m => m.region === r); }
function navHtml(f) {
  const list = regionMuscles(f.region), i = list.findIndex(m => m.id === f.id);
  const prev = list[(i - 1 + list.length) % list.length], next = list[(i + 1) % list.length];
  return '<div class="am-nav"><button class="am-navb" data-am="muscle" data-id="' + esc(prev.id) + '" aria-label="Previous muscle: ' + esc(prev.name) + '">‹ ' + esc(prev.name) + '</button>' +
    '<span class="am-navc">' + (i + 1) + ' of ' + list.length + '</span>' +
    '<button class="am-navb r" data-am="muscle" data-id="' + esc(next.id) + '" aria-label="Next muscle: ' + esc(next.name) + '">' + esc(next.name) + ' ›</button></div>';
}
function movesFor(f) { return Object.keys(f.roles || {}).sort((a, b) => f.roles[b] - f.roles[a]); }
function learnHtml(f) {
  const mvs = movesFor(f);
  const noMesh = !hasMesh(f.id);
  return navHtml(f) + pathHtml(f) +
    (noMesh ? '<div class="am-note">No 3D model for this muscle yet. Its facts are below.</div>' : '') +
    (mvs.length ? '<div class="am-row2">' +
      '<button class="am-btn am-play" data-am="play" aria-label="' + (S.playing ? 'Pause' : 'Play') + '">' + ico(S.playing ? 'pause' : 'play_arrow') + '</button>' +
      mvs.map(id => { const mv = F.moves.find(x => x.id === id); return '<button class="am-chip" data-am="move" data-id="' + esc(id) + '" aria-pressed="' + (S.move === id) + '">' + esc(mv ? mv.label : id) + (f.roles[id] < 1 ? '<em>helps</em>' : '') + '</button>'; }).join('') +
      '</div>' +
      '<label class="am-sl"><span>Move</span><input id="amK" type="range" min="0" max="100" step="1" value="' + Math.round(S.k * 100) + '" aria-label="Move the joint"><output id="amKo">' + Math.round(S.k * 100) + '%</output></label>' + playbackHtml() : '') +
    '<div class="am-row2 am-togs">' +
      '<button class="am-chip" data-am="tog" data-id="nerve" aria-pressed="' + S.nerve + '"><i class="nrv"></i>Nerve</button>' +
      '<button class="am-chip" data-am="tog" data-id="artery" aria-pressed="' + S.artery + '"><i class="art"></i>Artery</button>' +
      '<button class="am-chip" data-am="tog" data-id="ctx" aria-pressed="' + S.ctx + '"><i class="ctx"></i>Nearby muscles</button>' +
      '<button class="am-chip" data-am="tog" data-id="labels" aria-pressed="' + S.labels + '">Labels</button></div>' +
    '<div class="am-row2 am-togs">' +
      '<button class="am-chip" data-am="tog" data-id="ghost" aria-pressed="' + S.ghost + '">Ghost start</button>' +
      '<button class="am-chip" data-am="tog" data-id="synergists" aria-pressed="' + S.synergists + '">Synergists</button>' +
      '<button class="am-chip" data-am="tog" data-id="shape" aria-pressed="' + S.shape + '">Simple shape</button>' +
      '<button class="am-chip" data-am="tog" data-id="surface" aria-pressed="' + S.surface + '">Surface</button>' +
      '<button class="am-chip" data-am="tog" data-id="body" aria-pressed="' + S.body + '">Body surface</button></div>' +
    (S.bodyNote ? '<div class="am-note">' + esc(S.bodyNote) + '</div>' : '') +
    (LIMB === 'upper_limb' ? '<div class="am-row2 am-grips" role="group" aria-label="Hand grips">' +
      [['fist', 'Fist'], ['hook_grip', 'Hook grip'], ['power_grip', 'Power grip'], ['precision_grip', 'Precision grip'], ['oppose', 'Opposition'], ['spread', 'Spread fingers']]
        .map(g => '<button class="am-chip" data-am="move" data-id="' + g[0] + '" aria-pressed="' + (S.move === g[0]) + '">' + g[1] + '</button>').join('') + '</div>' : '') +
    (S.shape ? '<div class="am-note">Simple shape: ' + shapeKind(f) + ' from origin to insertion. The arrow is the line of pull.</div>' : '') +
    surfaceHtml() +
    '<div class="am-sec"><h3>How it works</h3><p>' + esc(f.how) + '</p></div>' +
    factsHtml(f) +
    '<div class="am-sec"><h3>Clinical link</h3><p>' + esc(f.clinical) + '</p></div>' +
    '<div class="am-sec"><h3>In daily life and the gym</h3><p>' + esc(f.daily) + (f.gym ? ' Gym: ' + esc(f.gym) : '') + '</p></div>';
}
function cardHtml(f) {
  return navHtml(f) + '<article class="am-card"><span class="am-tag">Muscle card · ' + esc(regionName(f.region)) + '</span><h2>' + esc(f.name) + '</h2>' +
    factsHtml(f) + rootsHtml(f) +
    '<div class="am-sec"><h3>Actions</h3><ul>' + f.actions.map(a => '<li>' + esc(a) + '</li>').join('') + '</ul></div>' +
    '<div class="am-sec"><h3>Clinical link</h3><p>' + esc(f.clinical) + '</p></div>' +
    '<div class="am-sec"><h3>Daily life · Gym</h3><p>' + esc(f.daily) + (f.gym ? ' · ' + esc(f.gym) : '') + '</p></div>' +
    (f.notes && f.notes.length ? '<div class="am-sec am-texts"><h3>Where texts differ</h3><p>' + f.notes.map(esc).join('<br>') + '</p></div>' : '') +
    (F.status === 'draft' ? '<span class="am-draft">To be verified · draft</span>' : '') + exportHtml(f) + '</article>';
}
function renderPanel() {
  const body = $('amBody'); if (!body || !F) return;
  const f = FM[S.sel]; if (!f) return;
  root.querySelectorAll('.am-seg button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
  if (S.tab === 'learn') body.innerHTML = learnHtml(f);
  else if (S.tab === 'card') body.innerHTML = cardHtml(f);
  else renderTest();
  const n = $('amName'), r = $('amRegion');
  if (n) n.textContent = S.test ? 'Test me' : f.name;
  if (r) r.textContent = S.test ? f.name : regionName(f.region) + ' · Right side';
  const rs = $('amRoots');
  if (rs) {
    rs.hidden = !S.nerve || !!S.test;
    // judge from the selected muscle's own pack (the panel can render before a switched limb's pack is in use);
    // a pack not loaded yet says nothing either way, and the panel is drawn again once it is built
    const PM = (PACKS[limbOf(f.id)] || {}).M, nv = PM ? PM.nerves || [] : [];
    const drawn = !PM || !nv.length || nv.some(e => new RegExp(e.match, 'i').test(motorText(f)));
    if (S.nerve) rs.innerHTML = '<span class="am-rootn">' + esc(f.nerve.split(/[;(]/)[0].trim()) + '</span>' + rootsHtml(f) +
      (drawn ? '' : '<div class="am-rootnote am-nodraw">No 3D model of this nerve yet, so its roots are shown.</div>');
  }
}

/* ---------- test me */
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function pickOthers(f, get, n, seed) {
  const mine = get(f), seen = new Set([mine]), out = [];
  const pool = F.muscles.filter(m => m.id !== f.id && (m.limb || 'upper_limb') === (f.limb || 'upper_limb')).sort((a, b) => hash(a.id + seed) - hash(b.id + seed));
  const near = pool.filter(m => m.region === f.region).concat(pool.filter(m => m.region !== f.region));
  for (const m of near) { const v = get(m); if (v && !seen.has(v)) { seen.add(v); out.push(v); if (out.length >= n) break; } }
  return out;
}
function mcq(q, right, wrong, seed) {
  const opts = [right].concat(wrong).sort((a, b) => hash(a + seed) - hash(b + seed));
  return { q, type: 'mcq', opts, ans: opts.indexOf(right) };
}
function buildTest(f) {
  const seed = String(Date.now() % 997);
  const nerveName = m => m.nerve.split(/[;(]/)[0].trim();
  const mainAction = m => m.actions[0];
  const qs = [];
  if (hasMesh(f.id)) {
    qs.push({ q: 'Tap where the ' + f.name.toLowerCase() + ' starts.', hint: f.origin[0], type: 'tap', which: 'o' });
    qs.push({ q: 'Tap where the ' + f.name.toLowerCase() + ' ends.', hint: f.insertion[0], type: 'tap', which: 'i' });
  }
  qs.push(mcq('Which nerve supplies the ' + f.name.toLowerCase() + '?', nerveName(f), pickOthers(f, nerveName, 3, seed), seed));
  if (f.roots) qs.push(mcq('Which nerve roots supply it?', shortRoots(f), pickOthers(f, shortRoots, 3, seed + 'r'), seed + 'r'));
  qs.push(mcq('What is its main action?', mainAction(f), pickOthers(f, mainAction, 3, seed + 'a'), seed + 'a'));
  qs.push(mcq('Which clinical point belongs to the ' + f.name.toLowerCase() + '?', f.clinical, pickOthers(f, m => m.clinical, 2, seed + 'c'), seed + 'c'));
  qs.push(mcq('What is its main blood supply?', f.blood, pickOthers(f, m => m.blood, 3, seed + 'b'), seed + 'b'));
  return qs.slice(0, 6);
}
function startTest() {
  const f = FM[S.sel];
  S.test = { qs: buildTest(f), i: 0, res: [], done: false, answered: false };
  S.tab = 'test'; S.playing = false; S.k = 0; S.ph = 0;
  if (eng) { eng.U.uGlow.value = 0; applyLook(eng); }
  renderPanel();
  testLayout();
}
function endTest() { S.test = null; if (eng) { eng.U.uGlow.value = 1; applyLook(eng); } testLayout(); }
// Test me gives the 3D view more room: the effort bars go, and on a phone a sheet pulled up to Full drops to Half so the model is there to tap on.
// The sheet moves by transform only (am12), so the canvas never resizes; frame the model again once the sheet has settled.
function testLayout() {
  const on = !!S.test;
  if (root.classList.contains('testing') === on) return;
  root.classList.toggle('testing', on);
  if (on && detentIdx === 2 && !(G.matchMedia && G.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)').matches)) setDetent(1, false);
  requestAnimationFrame(() => requestAnimationFrame(() => { if (eng && eng.built) fitView(eng, false); }));
}
function renderTest() {
  const T = S.test, body = $('amBody'); if (!T || !body) return;
  const dots = '<div class="am-dots">' + T.qs.map((_, i) => '<i class="' + (T.res[i] === true ? 'ok' : T.res[i] === false ? 'no' : i === T.i ? 'cur' : '') + '"></i>').join('') + '</div>';
  if (T.done) {
    const sc = T.res.filter(Boolean).length;
    body.innerHTML = dots + '<div class="am-q">You got ' + sc + ' of ' + T.qs.length + '.</div><p class="am-qs">' + (sc === T.qs.length ? 'All correct. Well done.' : 'Try again to beat your score, or go back to Learn.') + '</p>' +
      '<div class="am-row2"><button class="am-btn" data-am="again">Try again</button><button class="am-btn ghost" data-am="tolearn">Back to Learn</button></div>';
    return;
  }
  const Q = T.qs[T.i];
  body.innerHTML = dots + '<div class="am-q">' + esc(Q.q) + '</div><div class="am-qs">' + (Q.type === 'tap' ? 'Tap on the 3D model. You can turn it with one finger.' : 'Pick one.') + '</div>' +
    (Q.type === 'mcq' ? '<div class="am-opts">' + Q.opts.map((o, i) => '<button class="am-opt" data-am="opt" data-id="' + i + '">' + esc(o) + '</button>').join('') + '</div>' : '') +
    '<div class="am-fb" id="amFb" role="status"></div><div class="am-row2">' + (T.answered ? '<button class="am-btn" data-am="next">' + (T.i === T.qs.length - 1 ? 'See score' : 'Next') + '</button>' : '') + '</div>';
}
function answer(ok, msg) {
  const T = S.test; if (!T || T.answered) return;
  T.answered = true; T.res[T.i] = ok;
  if (eng) eng.U.uGlow.value = 1;
  const Q = T.qs[T.i]; const picked = T.picked;
  renderTest();
  const fb = $('amFb'); if (fb) { fb.className = 'am-fb ' + (ok ? 'ok' : 'no'); fb.textContent = ok ? 'Correct.' : msg; }
  if (Q.type === 'mcq') root.querySelectorAll('.am-opt').forEach((b, k) => { b.disabled = true; if (k === Q.ans) b.classList.add('ok'); else if (k === picked) b.classList.add('no'); });
}
function testTap(E, hits) {
  const T = S.test; if (!T || T.done || T.answered) return;
  const Q = T.qs[T.i]; if (Q.type !== 'tap') return;
  const pts = orbPoints(E); const target = pts ? (Q.which === 'o' ? pts.o : pts.i) : null;
  let ok = false;
  for (const h of hits.slice(0, 3)) {
    const ud = h.object.userData;
    if (ud.kind === 'bone' && h.face) {
      const a = h.object.geometry.attributes.aAtt.array, off = Q.which === 'i' ? 1 : 0;
      if (Math.max(a[h.face.a * 2 + off], a[h.face.b * 2 + off], a[h.face.c * 2 + off]) > 0.12) ok = true;
    }
    if (target && h.point.distanceTo(target) < 0.02) ok = true;
    if (ok) break;
  }
  answer(ok, 'Not quite. It is: ' + Q.hint + '. The right spot is glowing now.');
}

/* ---------------------------------------------------------------- muscles sheet */
function sheetHtml() {
  return '<div class="am-sheet-card" role="dialog" aria-label="All muscles"><div class="am-sheet-h"><b>All muscles</b><button class="am-icon light" data-am="sheetclose" aria-label="Close list">' + ico('close') + '</button></div>' +
    '<div class="am-sheet-b">' + F.regions.map(r => '<section class="am-grp"><h3>' + esc(r.name) + '</h3>' +
      regionMuscles(r.id).map(m => '<button class="am-row' + (m.id === S.sel ? ' on' : '') + '" data-am="muscle" data-id="' + esc(m.id) + '"><i style="background:' + esc(m.colour) + '"></i><span class="am-row-t"><b>' + esc(m.name) + '</b></span></button>').join('') + '</section>').join('') + '</div></div>';
}
function openSheet(on) {
  const s = $('amSheet'); if (!s) return;
  S.sheet = on; s.classList.toggle('on', on); s.setAttribute('aria-hidden', String(!on));
  if (on) { s.innerHTML = sheetHtml(); const r = s.querySelector('.am-row.on'); const b = s.querySelector('.am-sheet-b');
    if (r && b) b.scrollTop += r.getBoundingClientRect().top - b.getBoundingClientRect().top - (b.clientHeight - r.offsetHeight) / 2; }   // scroll the list only: scrollIntoView also pushed the whole screen up
}

/* ---------------------------------------------------------------- info */
function infoText() {
  const credit = ((M && M.credit) || []).concat(['Body surface: MakeHuman core assets (base mesh, default rig and weights), CC0 1.0, posed and rigged by StewardMD.']);
  const creditBase = ['Bones, muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. Smoothed, recoloured, rigged and animated by StewardMD.', 'Latissimus dorsi: Z-Anatomy, CC BY-SA 4.0.'];
  return '<p>Real 3D anatomy of the whole body in four parts: upper limb, lower limb, back and trunk, head and neck (right-side muscles, the diaphragm whole). Facial muscles move the soft tissue they pull on (the mouth corner, lips, chin and eyebrow), which is not drawn. The bones move at their joints and the muscles are stretched and shortened with them; the belly thickens as a muscle works. This is an animation of real shapes, not a physics simulation.</p>' +
    '<p>Turn on Nerve to see the nerves in yellow: the chosen muscle\'s nerve lights up with the trunk it branches from, and glows as the muscle works. They are drawn from Z-Anatomy and placed on the BodyParts3D bones. A few nerves have no 3D model (the phrenic nerve, ansa cervicalis, the dorsal rami, the inferior gluteal nerve, the nerve to obturator internus and the small direct branches of the spinal nerves), so those muscles show the nerve name and its roots only. Palmaris brevis has no scanned model in either 3D source, so it is modelled from its textbook position: a thin sheet from the palmar aponeurosis over the hypothenar muscles to the skin of the ulnar border.</p>' +
    (F ? '<p>' + esc(F.statusNote) + '</p><p><b>References</b></p><ol class="am-refs">' + (F.references || F.sources || []).map(r => '<li>' + esc(r) + '</li>').join('') + '</ol>' : '') +
    '<p class="am-credit">' + (credit.length > 1 ? credit : creditBase.concat(credit)).map(esc).join('<br>') + '</p>';
}
// A sheet from the bottom, like the muscle list: Done sits in its header, so it stays on screen however long the text is.
function toggleInfo() {
  let p = root.querySelector('.am-infop');
  if (p) { p.remove(); return; }
  p = document.createElement('div'); p.className = 'am-infop';
  p.innerHTML = '<div class="am-sheet-card am-info-card" role="dialog" aria-label="About AnatoMotion"><div class="am-sheet-h"><b>About AnatoMotion</b>' +
    '<button class="am-done" data-am="infoclose">Done</button></div><div class="am-sheet-b am-info-b">' + infoText() + '</div></div>';
  p.addEventListener('click', e => { if (e.target === p) p.remove(); });
  root.appendChild(p);
}

/* ---------------------------------------------------------------- actions */
function select(id, keepMove) {
  const f = FM[id]; if (!f) return;
  if (S.test) endTest();                                   // leave Test me first, also when the muscle is on another limb
  if (S.view === 'viewer' && eng && (eng.limb || eng.buildLimb) && limbOf(id) !== (eng.buildLimb || eng.limb)) { openViewer(id); return; }
  if (S.tab === 'test') S.tab = 'learn';
  S.sel = id;
  if (!keepMove) { S.move = movesFor(f)[0] || null; S.t = 0; S.k = 0; S.playing = !reduced() && !!S.move; }
  if (eng && eng.built) { applyLook(eng); eng.dirtyPose = true; fitView(eng, false); }
  renderPanel();
  remember(id); recordStudied(id);
}
function setLoading(text, frac, done) {
  const l = $('amLoading'); if (!l) return;
  if (done) { l.classList.add('gone'); setTimeout(() => { if (l.classList.contains('gone')) l.hidden = true; }, 500); return; }
  l.hidden = false; l.classList.remove('gone');
  if (text) $('amLt').textContent = text;
  if (frac != null) $('amLp').style.width = (clamp(frac, 0, 1) * 100).toFixed(0) + '%';
}
function openViewer(id) {
  S.view = 'viewer';
  root.classList.add('viewer');
  const v = $('amViewer');
  if (!v.firstChild) v.innerHTML = viewerHtml();
  applyMode();
  wireSheet();
  S.sel = id; S.tab = 'learn';
  const f = FM[id]; S.move = f ? movesFor(f)[0] || null : null; S.t = 0; S.k = 0; S.playing = !reduced() && !!S.move;
  renderPanel();
  if (!eng) {
    try { eng = makeEngine(); } catch (e) { setLoading('This phone cannot show 3D right now (WebGL is off). The facts are below.'); return; }
  }
  resize(eng);
  remember(id); recordStudied(id);
  const limb = limbOf(id), noun = limbInfo(limb).noun;
  // back to the limb already built: a pending build of another limb must not replace it when it lands
  if (eng.built && eng.limb === limb) { eng.buildLimb = limb; applyLook(eng); eng.dirtyPose = true; fitView(eng, true); setLoading(null, null, true); start(); return; }
  // One build per limb: opening a second muscle of the same limb while its load is still running must not build twice
  // (two skeletons, duplicate meshes). Later calls share the same promise and only re-aim the view.
  if (eng.buildP && eng.buildLimb === limb) { eng.buildP.then(() => { if (S.view === 'viewer' && S.sel === id) { applyLook(eng); eng.dirtyPose = true; fitView(eng, true); } }, () => {}); return; }
  setLoading('Getting ready…', 0.02);
  $('amLoading').querySelector('b').textContent = 'Loading the 3D ' + noun;
  const mb = x => (x / 1048576).toFixed(1);
  eng.buildLimb = limb;
  const p = loadGeometry((g, t) => { if (eng.buildLimb === limb) setLoading(t ? 'Loading the 3D ' + noun + ', ' + mb(g) + ' of ' + mb(t) + ' MB' : 'Loading the 3D ' + noun + ', ' + mb(g) + ' MB', t ? g / t * 0.9 : 0.5); }, limb)
    .then(() => {
      if (eng.buildLimb === limb) setLoading('Building the muscles…', 0.95);
      return new Promise(r => setTimeout(r, 30));
    })
    .then(() => {
      if (eng.buildLimb !== limb) return;                    // another limb was asked for meanwhile
      if (eng.built) teardown(eng);
      useLimb(limb);
      build(eng); eng.built = true; eng.limb = limb; if (S.body) ensureSurface(eng);
      applyPose(eng, poseAt(S.move, 0));
      applyLook(eng); resize(eng); fitView(eng, true);
      if (S.nerve) renderPanel();                            // the nerve note now knows this pack's nerves
      setLoading(null, null, true); start();
    })
    .catch(err => {
      if (eng.buildP === p) eng.buildP = null;
      if (eng.buildLimb === limb) {
        eng.buildLimb = eng.limb;
        const refused = err && (err.status === 401 || err.status === 403), SSO = G.SMD_SSO;
        /* One sign-in (owner 2026-12-19): this screen never asks for its own sign-in. Really signed out: the app's one
         * sign-in sheet comes up, and the 3D loads by itself once the doctor is back. Still signed in: say so plainly. */
        if (refused && SSO && SSO.signedIn && (!SSO.signedIn() || (SSO.state && SSO.state() !== 'restoring' && !SSO.uid()))) {
          setLoading('Sign in to load the 3D muscles. The facts are below.');
          SSO.signIn('module').then(() => { if (S.view === 'viewer' && S.sel === id) openViewer(id); });
        } else {
          setLoading(refused ? (SSO ? 'Could not confirm your sign-in with the server just now. Close and open again.' : 'Sign in to load the 3D muscles. The facts are below.') : err && err.status === 429 ? 'Too many downloads just now. Please try again in a few minutes.' : 'Could not load the 3D ' + noun + '. Check your connection, then close and open again.');
        }
      }
      try { console.warn('[anatomotion]', err); } catch (e) {}
      throw err;
    });
  eng.buildP = p;
  p.catch(() => {});
}
function showHomeView() {
  S.view = 'home'; root.classList.remove('viewer'); statusBar();
  if (S.test) endTest();
  openSheet(false);
  paintHome();
}
function onClick(e) {
  const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
  const a = b.dataset.am, id = b.dataset.id;
  if (b.dataset.tab) {
    const tab = b.dataset.tab;
    if (tab === 'test') startTest();
    else { if (S.test) endTest(); S.tab = tab; if (tab === 'card') { S.playing = false; S.k = 0; } renderPanel(); if (eng) fitView(eng, false); }
    return;
  }
  switch (a) {
    case 'close': close(); break;
    case 'back': back(); break;
    case 'info': toggleInfo(); break;
    case 'infoclose': toggleInfo(); break;
    case 'start': openViewer(lastMuscle(id)); break;
    case 'muscle': if (S.view !== 'viewer') openViewer(id); else { openSheet(false); select(id); } break;
    case 'list': openSheet(true); break;
    case 'sheetclose': openSheet(false); break;
    case 'reset': if (eng) fitView(eng, false); break;
    case 'bg': S.bg = S.bg === 'white' ? 'dark' : 'white'; try { G.localStorage.setItem('smd_am_bg', S.bg); } catch (e) {} if (eng) applyBg(eng); else applyMode(); break;
    case 'play': S.playing = !S.playing; renderPanel(); break;
    case 'move': S.move = id; S.t = 0; S.k = 0; S.playing = true; renderPanel(); if (eng && eng.built) { applyLook(eng); fitView(eng, false); } break;
    case 'tog': S[id] = !S[id]; if (id === 'body' && S.body) ensureSurface(eng); if (eng && eng.built) applyLook(eng); b.setAttribute('aria-pressed', String(S[id])); if (id === 'nerve' || id === 'shape' || id === 'surface' || id === 'body') renderPanel(); break;
    case 'hometab': { S.homeTab = id; const sc = root.querySelector('.am-scroll'), y = sc ? sc.scrollTop : 0;
      paintHome(); const sc2 = root.querySelector('.am-scroll'); if (sc2) sc2.scrollTop = y;
      if (id === 'bones') loadManifests().then(() => { if (S.view === 'home') paintList(); }); break; }
    case 'bone': S.openBone = S.openBone === id ? null : id; S.homeTab = 'bones';
      if (S.view !== 'home') showHomeView(); else { paintHome(); } break;
    case 'nerveq': S.q = id.replace(/ \(CN [^)]+\)$/, ''); S.homeTab = 'muscles'; paintHome(); break;
    case 'speed': S.speed = +id; renderPanel(); break;
    case 'reverse': S.dir = -S.dir; renderPanel(); break;
    case 'step': { S.playing = false; S.t = ((S.t + (+id) / 30) % DUR + DUR) % DUR; const c = curve(S.t); S.k = c.k; S.ph = c.ph;
      if (eng) eng.dirtyPose = true; renderPanel(); break; }
    case 'plateScope': S.plateScope = id; renderPanel(); break;
    case 'plate': plateNow(id); break;
    case 'exp': { const [g, v] = id.split(':'); S.exp[g] = g === 'loops' ? +v : g === 'labels' ? v === 'true' : v; renderPanel(); break; }
    case 'export': exportNow(); break;
    case 'opt': if (S.test) { S.test.picked = +id; const Q = S.test.qs[S.test.i]; answer(+id === Q.ans, 'Not quite. The answer is: ' + Q.opts[Q.ans]); } break;
    case 'next': { const T = S.test; if (!T) break; if (eng) eng.U.uGlow.value = 0; T.answered = false; T.picked = null;
      if (T.i === T.qs.length - 1) { T.done = true; if (!T.recorded) { T.recorded = true; recordTest(S.sel, T.res.filter(Boolean).length, T.qs.length); } }
      else T.i++; renderTest(); break; }
    case 'again': startTest(); break;
    case 'tolearn': endTest(); S.tab = 'learn'; renderPanel(); break;
  }
}
function onInput(e) {
  const t = e.target;
  if (t.id === 'amQ') { S.q = t.value; paintList(); }
  if (t.id === 'amK') { S.playing = false; S.scrub = true; S.k = +t.value / 100; const o = $('amKo'); if (o) o.textContent = t.value + '%'; const p = root.querySelector('.am-play'); if (p) { p.innerHTML = ico('play_arrow'); p.setAttribute('aria-label', 'Play'); } clearTimeout(onInput.tm); onInput.tm = setTimeout(() => { S.scrub = false; }, 250); }
}
// The last muscle opened, per limb (a limb's hero card reopens where that limb was left).
function remember(id) { try { G.localStorage.setItem('smd_anatomotion_last' + (limbOf(id) === 'upper_limb' ? '' : '_' + limbOf(id)), id); } catch (e) {} }
function lastMuscle(limb) {
  limb = limb || 'upper_limb';
  let id = null; try { id = G.localStorage.getItem('smd_anatomotion_last' + (limb === 'upper_limb' ? '' : '_' + limb)); } catch (e) {}
  return FM[id] && limbOf(id) === limb ? id : limbInfo(limb).first;
}

/* ---------------------------------------------------------------- public surface */
function open(opts) {
  opts = opts || {};
  rootEl();
  S.from = opts.from === 'atlas' ? 'atlas' : 'home';
  if (!S.open) { try { S.prevFocus = document.activeElement; } catch (e) {} }
  S.open = true;
  root.classList.add('on');
  document.body.classList.add('am-lock');
  if (S.from === 'home') { try { if (G.SMD_hideHome) G.SMD_hideHome(); } catch (e) {} }
  showHomeView();
  loadFacts().then(() => { if (S.view === 'home') paintHome(); if (opts.muscle && FM[opts.muscle]) openViewer(opts.muscle);
    loadManifests().then(() => { if (S.view === 'home' && (S.q || S.homeTab === 'bones')) paintList(); }); })
    .catch(() => { const l = $('amList'); if (l) l.innerHTML = '<div class="am-empty">Could not load the muscles. Check your connection and try again.</div>'; });
  // start the 3D download early (the limb last used): the module home is usually a short stop
  loadFacts().then(() => loadGeometry(null, limbOf(opts.muscle && FM[opts.muscle] ? opts.muscle : lastMuscle('upper_limb')))).catch(() => {});
  setTimeout(() => { const b = root.querySelector('.am-top .am-close-btn'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }, 60);
  return true;
}
function openMuscle(id, opts) { return open(Object.assign({}, opts || {}, { muscle: id })); }
function isOpen() { return !!S.open; }
function back() {
  if (!S.open) return false;
  if (root.querySelector('.am-infop')) { toggleInfo(); return true; }
  if (S.sheet) { openSheet(false); return true; }
  if (S.view === 'viewer') { showHomeView(); return true; }
  close(); return true;
}
function close() {
  if (!root) return;
  S.open = false;
  root.classList.remove('on');
  document.body.classList.remove('am-lock');
  statusBar();
  if (eng && eng.raf) { G.cancelAnimationFrame(eng.raf); eng.raf = 0; }
  // Opened from Home: Home was hidden, so bring it back (see SMD_showHome in home.js). From RadioAnatome: it is still open underneath.
  if (S.from === 'home') { try { if (G.SMD_showHome) G.SMD_showHome(); } catch (e) {} }
  try { if (S.prevFocus && S.prevFocus.focus) S.prevFocus.focus({ preventScroll: true }); } catch (e) {}
}

G.ANATOMOTION = { open, openMuscle, isOpen, back, close, enabled: () => !!(G.ANATOMOTION_LOADER && G.ANATOMOTION_LOADER.enabled ? G.ANATOMOTION_LOADER.enabled() : true),
  // For unit tests (test/anatomotion.test.mjs): load the data without a screen and pose the rig on plain matrices.
  _test: { S, renderTest, renderNow() { if (eng && eng.built) draw(eng); }, MOVES, REST, poseAt, curve, activations, buildTest, applyPose, muscleLen, select, litNerves, applyBg, DETENTS, sheetSnap, sheetRubber, setDetent, detent: () => detentIdx,
    searchAll, boneMuscles, BASICS, shapeKind, progressStats, gifEncode, pdfFromJpeg, SURFACE, EXPORT_WATERMARK, SURF, loadSurface, buildSurface, attach(man, buf, facts) { M = man; BUF = buf; F = facts; FM = {}; facts.muscles.forEach(m => { FM[m.id] = m; }); LIMB = man.region || 'upper_limb'; PACKS[LIMB] = { M: man, BUF: buf, p: Promise.resolve() }; },
    rig() {
      const E = { segW: M.segs.map(() => new THREE.Matrix4()), skBones: M.segs.map(() => ({ matrixWorld: new THREE.Matrix4() })), segBones: M.segs.map(() => []),
        jointBySeg: M.segs.map(() => []), muscles: {}, art: null };
      Object.keys(M.joints).forEach(k => E.jointBySeg[M.joints[k].seg].push(k));
      return E;
    },
    get engine() { return eng; }, get manifest() { return M; }, get facts() { return F; }, THREE } };
