# Bakes patient/derm.webp (1024x1024 lossless RGBA on MakeHuman base.obj UVs) using scripts/narke-derm/classify.py.
# Channels:
#   R = side bit (0 patient RIGHT x<0, 255 patient LEFT x>=0)
#   G = dermatome code * 8 (0 plain skin, 1..29 = C2..S5, 30 = face V)
#   B = patch bitmask (1 radial, 2 ulnar, 4 median, 8 peroneal, 16 feet)
#   A = 255 on body UV islands, 0 elsewhere (after gutter dilation)
# Run: python3 tools/patient/derm.py [out.webp] [preview.png]
import gzip, importlib.util, json, os, sys, tempfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
DEFAULT_MPFB = '/Users/mkk/.claude/jobs/ccc562de/tmp/patient/blender/extensions/user_default/mpfb/data'
MPFB = os.environ.get('DERM_MPFB', DEFAULT_MPFB)
BASE_OBJ = os.environ.get('DERM_BASE_OBJ', os.path.join(MPFB, '3dobjs', 'base.obj'))
TARGET_DIR = os.environ.get('DERM_TARGETS', os.path.join(MPFB, 'targets', 'macrodetails'))
SIZE = 1024
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'patient', 'derm.webp')
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None

# Patch bit flags
P_RADIAL, P_ULNAR, P_MEDIAN, P_PERONEAL, P_FEET = 1, 2, 4, 8, 16


def load_base(path):
    V, UV, F, FU, G = [], [], [], [], {}
    g = None
    with open(path) as fh:
        for line in fh:
            if line.startswith('v '):
                V.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('vt '):
                UV.append([float(x) for x in line.split()[1:3]])
            elif line.startswith('g '):
                g = line.split()[1]
            elif line.startswith('f ') and g:
                ps = line.split()[1:]
                if g == 'body':
                    vi = [int(q.split('/')[0]) - 1 for q in ps]
                    ti = [int(q.split('/')[1]) - 1 for q in ps]
                    for i in range(1, len(vi) - 1):
                        F.append([vi[0], vi[i], vi[i + 1]])
                        FU.append([ti[0], ti[i], ti[i + 1]])
                elif g.startswith('joint'):
                    s = G.setdefault(g, set())
                    for q in ps:
                        s.add(int(q.split('/')[0]) - 1)
    return np.array(V), np.array(UV), np.array(F), np.array(FU), G


def load_target(name, n):
    d = np.zeros((n, 3))
    p = os.path.join(TARGET_DIR, name + '.target.gz')
    with gzip.open(p, 'rt') as fh:
        for line in fh:
            s = line.strip()
            if not s or s.startswith('#'):
                continue
            q = s.split()
            d[int(q[0])] = (float(q[1]), float(q[2]), float(q[3]))
    return d


def morph_male(V):
    # Matches scripts/narke-derm/morph.py exactly.
    n = len(V)
    D = np.zeros_like(V)
    for e in ('african', 'asian', 'caucasian'):
        D += load_target(f'{e}-male-young', n) / 3.0
    D += load_target('universal-male-young-averagemuscle-averageweight', n)
    return V + D


def vertex_normals(V, F):
    N = np.zeros_like(V)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for i in range(3):
        np.add.at(N, F[:, i], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)


def poly_dist(P, pts):
    """Returns (min_dist, param_along_polyline [0..len-1], closest_point)."""
    n = len(P)
    best_d = np.full(n, 1e9)
    best_t = np.zeros(n)
    best_c = np.zeros((n, 3))
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        ab = b - a
        l2 = float(ab @ ab)
        raw_t = ((P - a) @ ab) / max(l2, 1e-12)
        u = np.clip(raw_t, 0.0, 1.0)
        c = a + u[:, None] * ab
        d = np.linalg.norm(P - c, axis=1)
        m = d < best_d
        best_d[m] = d[m]
        best_t[m] = i + u[m]
        best_c[m] = c[m]
    return best_d, best_t, best_c


def poly_raw_t0(P, a, b):
    ab = b - a
    return ((P - a) @ ab) / max(float(ab @ ab), 1e-12)


def classify_patches(P, N, J):
    """Peripheral nerve and stocking patches on the morphed male body, mirrored to the left side."""
    n = len(P)
    s = np.where(P[:, 0] >= 0, 1.0, -1.0)
    Pm = P * np.stack([s, np.ones(n), np.ones(n)], 1)
    Nm = N * np.stack([s, np.ones(n), np.ones(n)], 1)
    out = np.zeros(n, dtype=np.uint8)

    # Hand basis on the left side: axis distal along forearm->hand->middle finger.
    el = J['joint-l-elbow']
    hd = J['joint-l-hand']
    f = {i: [J[f'joint-l-finger-{i}-{k}'] for k in range(1, 5)] for i in range(1, 6)}
    # Palm normal pointing toward dorsum of the left hand.
    v_idx = f[2][0] - hd
    v_pnk = f[5][0] - hd
    dors = np.cross(v_idx, v_pnk)
    dors /= np.linalg.norm(dors)
    palm_n = -dors  # points inward (volar/palmar)

    # Distal direction along hand (wrist -> middle MCP)
    hdir = f[3][0] - hd
    hdir /= np.linalg.norm(hdir)
    # Radial direction (pinky -> index, projected perpendicular to hand axis & palm normal)
    rdir = np.cross(palm_n, hdir)
    if rdir @ (f[1][0] - f[5][0]) < 0:
        rdir = -rdir
    rdir /= np.linalg.norm(rdir)

    # Check proximity to the hand (exclude trunk/hip/thigh near wrist!)
    fd_list = [poly_dist(Pm, f[i]) for i in range(1, 6)]
    f_dists = np.stack([x[0] for x in fd_list], axis=1)  # (n, 5)
    min_fdist = f_dists.min(axis=1)
    near_digit = np.argmin(f_dists, axis=1) + 1  # 1..5
    # Distance to palm region (between wrist hd and MCPs)
    t_hand = (Pm - hd) @ hdir
    d_hand = np.linalg.norm(Pm - (hd + np.clip(t_hand, 0.0, 1.3)[:, None] * hdir), axis=1)
    in_hand = (Pm[:, 0] > 3.6) & (Pm[:, 1] > 0.6) & (Pm[:, 1] < 3.6) & ((min_fdist < 0.36) | (d_hand < 0.68))

    # Signed dot with dorsum/palm normal
    is_palm = (Nm @ palm_n) > 0.08
    is_dors = ~is_palm

    # Ring finger (digit 4) radial (thumb) vs ulnar (pinky) half
    d4_t = fd_list[3][1]
    d4_c = fd_list[3][2]
    ring_radial = ((Pm - d4_c) @ rdir) >= 0.0

    # For each finger, check whether point is strictly distal to its MCP base (not on the palm!)
    on_finger = np.zeros(n, dtype=bool)
    for i in range(1, 6):
        # Use proximal phalanx origin; thumb uses MCP (1-2) to spare thenar eminence completely.
        a = f[i][1] if i == 1 else f[i][0]
        b = f[i][2] if i == 1 else f[i][1]
        # Shift start slightly distal on palmar digits 2-4 so palmar crease / palm stays spared.
        t0 = poly_raw_t0(Pm, a, b)
        thresh = -0.05 if i == 1 else 0.02
        on_finger |= (near_digit == i) & (f_dists[:, i - 1] < 0.24) & (t0 >= thresh)

    # Which digit is the point distal enough on?
    is_thumb = (near_digit == 1) & on_finger
    is_idx = (near_digit == 2) & on_finger
    is_mid = (near_digit == 3) & on_finger
    is_ring = (near_digit == 4) & on_finger
    is_pinky = (near_digit == 5) & on_finger

    # Palm body (between wrist crease and MCP bases, not distal on fingers)
    t_ring_rel = (Pm - f[4][0]) @ rdir
    # Split line along the axis of the ring finger across the hand
    ring_mcp_proj = ((f[4][0] - hd) @ rdir)
    pt_r_proj = ((Pm - hd) @ rdir)
    ulnar_side_palm = (pt_r_proj <= ring_mcp_proj + 0.02)
    radial_side_palm = ~ulnar_side_palm
    in_palm_body = in_hand & (t_hand >= -0.10) & (~on_finger)

    # MEDIAN: strictly spares the palm (palmar cutaneous branch):
    # palmar aspect of thumb, index, middle, and thumb (radial) side of ring finger ONLY.
    # Also distal dorsal fingertips of index, middle, radial ring (beyond PIP/DIP).
    distal_tip = np.zeros(n, dtype=bool)
    for i in (2, 3, 4):
        d_tip = fd_list[i - 1][1] >= 1.85  # near DIP/tip
        distal_tip |= (near_digit == i) & on_finger & d_tip & ((i != 4) | ring_radial)
    med_palmar = (is_thumb | is_idx | is_mid | (is_ring & ring_radial)) & is_palm
    med_dorsal_tip = distal_tip & is_dors
    median = in_hand & (med_palmar | med_dorsal_tip)

    # ULNAR: both palmar and dorsal surfaces of pinky, ulnar half of ring, and ulnar hand to wrist crease.
    ulnar_fingers = is_pinky | (is_ring & (~ring_radial))
    ulnar = in_hand & (ulnar_fingers | (in_palm_body & ulnar_side_palm))

    # RADIAL: dorsum of radial hand (wrist to proximal phalanges/PIP of thumb, index, middle, radial ring).
    rad_fingers_prox = (
        (is_thumb & is_dors)
        | ((is_idx | is_mid | (is_ring & ring_radial)) & is_dors & (~distal_tip))
    )
    # Include proximal dorsal hand & anatomical snuffbox on radial side
    rad_dors_hand = in_palm_body & radial_side_palm & is_dors & (t_hand >= -0.25)
    # Slight wrap around lateral border of thumb web / snuffbox (proximal to MCP)
    radial = in_hand & (rad_fingers_prox | rad_dors_hand)

    out |= np.where(radial, P_RADIAL, 0).astype(np.uint8)
    out |= np.where(ulnar, P_ULNAR, 0).astype(np.uint8)
    out |= np.where(median, P_MEDIAN, 0).astype(np.uint8)

    # PERONEAL (common peroneal): anterolateral/lateral lower leg below knee + dorsum of foot.
    hp, kn, an = J['joint-l-upper-leg'], J['joint-l-knee'], J['joint-l-ankle']
    ax = Pm[:, 0]
    y, z = Pm[:, 1], Pm[:, 2]
    in_leg = (y < kn[1] - 0.12) & (ax > 0.25) & (ax < 3.2)
    u2 = (kn[1] - y) / (kn[1] - an[1])
    lx = kn[0] + (an[0] - kn[0]) * np.clip(u2, 0.0, 1.0)
    lz = kn[2] + (an[2] - kn[2]) * np.clip(u2, 0.0, 1.0)
    ang = np.degrees(np.arctan2(ax - lx, z - lz))  # 0 front, +90 lateral, -90 medial, +-180 back
    # Check radial/dorsum/palm cleanly and smooth anterior ankle transition for peroneal.
    lat_shin = (y >= an[1] + 0.0) & (ang > 8.0) & (ang < 142.0)
    foot_zone = y < an[1] + 0.25
    fm = (ax - 1.62) / (2.55 - 1.62)  # 0 medial border, 1 lateral border
    # Dorsum of foot (upper/anterior surface, sparing sole & posterior heel & medial strip)
    foot_dorsum = foot_zone & (z > 0.25) & (fm > 0.10) & (fm < 0.92) & (Nm[:, 1] > -0.25) & (y > -8.12)
    # Bridge lateral ankle crease so lateral shin connects cleanly to dorsum of foot.
    ankle_bridge = (y >= an[1] - 0.35) & (y < an[1] + 0.25) & (ang > 5.0) & (ang < 120.0) & (z > 0.0)
    peroneal = in_leg & (lat_shin | foot_dorsum | ankle_bridge)
    out |= np.where(peroneal, P_PERONEAL, 0).astype(np.uint8)

    # FEET (stocking): whole foot at and below ankle malleoli.
    feet = (y < an[1] + 0.30) & (ax > 0.25) & (ax < 3.2)
    out |= np.where(feet, P_FEET, 0).astype(np.uint8)
    return out


def rasterize(UV, FU, F, attrs, W, H):
    """Rasterizes triangles in UV space (flipping V so row 0 is v_gltf=0 at top)."""
    out = [np.zeros((H, W, a.shape[1]), dtype=np.float32) for a in attrs]
    cov = np.zeros((H, W), dtype=np.uint8)
    pts = np.stack([UV[:, 0] * W, (1.0 - UV[:, 1]) * H], axis=1)
    tri_uv = pts[FU]
    for k in range(len(F)):
        a, b, c = tri_uv[k]
        x0 = max(0, int(np.floor(min(a[0], b[0], c[0]))))
        x1 = min(W - 1, int(np.ceil(max(a[0], b[0], c[0]))))
        y0 = max(0, int(np.floor(min(a[1], b[1], c[1]))))
        y1 = min(H - 1, int(np.ceil(max(a[1], b[1], c[1]))))
        if x1 < x0 or y1 < y0:
            continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        l3 = 1.0 - l1 - l2
        m = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
        if not m.any():
            continue
        cov[y0:y1 + 1, x0:x1 + 1][m] = 1
        fk = F[k]
        for at, o in zip(attrs, out):
            va = at[fk]
            val = l1[..., None] * va[0] + l2[..., None] * va[1] + l3[..., None] * va[2]
            o[y0:y1 + 1, x0:x1 + 1][m] = val[m]
    return cov > 0, out


def dilate(rgba, mask, iters=6):
    """Flood-fills UV gutters from island borders so edge texels never read 0."""
    m = mask.copy()
    out = rgba.copy()
    for _ in range(iters):
        empty = ~m
        if not empty.any():
            break
        filled = np.zeros_like(m)
        cand = np.zeros_like(out)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(m, (dy, dx), axis=(0, 1))
            sc = np.roll(out, (dy, dx), axis=(0, 1))
            # Avoid wrapping around texture edges
            if dy == 1:
                sm[0, :] = False
            elif dy == -1:
                sm[-1, :] = False
            if dx == 1:
                sm[:, 0] = False
            elif dx == -1:
                sm[:, -1] = False
            take = empty & (~filled) & sm
            if take.any():
                cand[take] = sc[take]
                filled[take] = True
        out[filled] = cand[filled]
        m |= filled
    return out


def make_preview(Vm, Fn, UV, FU, mask, img, path):
    """Quick orthographic preview of dermatomes, V face, and peripheral patches."""
    sys.path.insert(0, os.path.join(ROOT, 'scripts', 'narke-derm'))
    from colors import dermColor
    N = vertex_normals(Vm, Fn)
    H, W = 720, 320
    # Sample img at vertex UVs using triangle UV interpolation
    def render_view(V_view, col_fn, title, scale=42.0, cx=W / 2, ytop=9.5, hand_zoom=None):
        if hand_zoom is not None:
            c3, ax, tw, up, sc, h, w = hand_zoom
            P = np.stack([(V_view - c3) @ ax * sc + w / 2, (c3 - V_view) @ up * sc + h / 2, (V_view - c3) @ tw], 1)
            mk, (pos, nor, uv2) = raster(P, Fn, [Vm, N, UV_v], w, h)
        else:
            ax, tw = V_view
            P = np.stack([Vm @ ax * scale + cx, (ytop - Vm[:, 1]) * scale, Vm @ tw], 1)
            mk, (pos, nor, uv2) = raster(P, Fn, [Vm, N, UV_v], W, H)
            h, w = H, W
        rgb = np.full((h, w, 3), 240, dtype=np.float32)
        if mk.any():
            px = np.clip((uv2[mk, 0] * SIZE).astype(int), 0, SIZE - 1)
            py = np.clip(((1.0 - uv2[mk, 1]) * SIZE).astype(int), 0, SIZE - 1)
            samp = img[py, px]
            c = col_fn(samp)
            shade = 0.35 + 0.65 * np.clip(nor[mk] @ (np.array([0.2, 0.4, 0.9]) if hand_zoom else tw), 0, 1)
            rgb[mk] = c * shade[:, None]
        return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))

    # Build per-vertex UV from first loop referencing each vertex (good enough for quick preview)
    UV_v = np.zeros((len(Vm), 2))
    # Rasterize with triangle UVs directly via a small wrapper
    def render_uv(ax, up, tw, c3, scale, w, h, col_fn, clip_z=None):
        P = np.stack([(Vm - c3) @ ax * scale + w / 2, (c3 - Vm) @ up * scale + h / 2, (Vm - c3) @ tw], 1)
        zb = np.full((h, w), -1e9)
        uvm = np.zeros((h, w, 2))
        nm = np.zeros((h, w, 3))
        tri = P[Fn]
        for k in range(len(Fn)):
            a, b, c = tri[k]
            x0, x1 = max(0, int(np.floor(min(a[0], b[0], c[0])))), min(w - 1, int(np.ceil(max(a[0], b[0], c[0]))))
            y0, y1 = max(0, int(np.floor(min(a[1], b[1], c[1])))), min(h - 1, int(np.ceil(max(a[1], b[1], c[1]))))
            if x1 < x0 or y1 < y0:
                continue
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-12:
                continue
            xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
            l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
            l3 = 1 - l1 - l2
            m = (l1 >= -1e-5) & (l2 >= -1e-5) & (l3 >= -1e-5)
            if not m.any():
                continue
            z = l1 * a[2] + l2 * b[2] + l3 * c[2]
            if clip_z is not None:
                m &= np.abs(z) < clip_z
            sub = zb[y0:y1 + 1, x0:x1 + 1]
            m &= z > sub
            if not m.any():
                continue
            sub[m] = z[m]
            uvt = UV[FU[k]]
            nt = N[Fn[k]]
            uvm[y0:y1 + 1, x0:x1 + 1][m] = (l1[..., None] * uvt[0] + l2[..., None] * uvt[1] + l3[..., None] * uvt[2])[m]
            nm[y0:y1 + 1, x0:x1 + 1][m] = (l1[..., None] * nt[0] + l2[..., None] * nt[1] + l3[..., None] * nt[2])[m]
        mk = zb > -1e8
        rgb = np.full((h, w, 3), 240, dtype=np.float32)
        if mk.any():
            px = np.clip((uvm[mk, 0] * SIZE).astype(int), 0, SIZE - 1)
            py = np.clip(((1.0 - uvm[mk, 1]) * SIZE).astype(int), 0, SIZE - 1)
            samp = img[py, px]
            shade = 0.4 + 0.6 * np.clip(nm[mk] @ tw, 0, 1)
            rgb[mk] = col_fn(samp) * shade[:, None]
        return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))

    pal = np.zeros((32, 3), dtype=np.float32)
    pal[0] = [210, 190, 175]
    for i, lv in enumerate(LV):
        pal[i + 1] = np.array(dermColor(lv)) * 255.0
    pal[30] = [255, 195, 50]  # V = yellow

    def col_derm(s):
        code = np.clip(np.rint(s[:, 1] / 8.0).astype(int), 0, 30)
        c = pal[code].copy()
        # Slightly darken right side (r==0) so L/R side bit is immediately visible
        c[s[:, 0] < 128] *= 0.85
        return c

    def col_patch(s):
        b = s[:, 2].astype(int)
        c = np.full((len(b), 3), [215, 195, 180], dtype=np.float32)
        c[(b & P_FEET) != 0] = [120, 190, 240]
        c[(b & P_PERONEAL) != 0] = [220, 90, 200]
        c[(b & P_RADIAL) != 0] = [50, 190, 90]
        c[(b & P_ULNAR) != 0] = [60, 110, 240]
        c[(b & P_MEDIAN) != 0] = [245, 70, 55]
        return c

    c0 = np.array([0.0, 0.5, 0.0])
    up = np.array([0.0, 1.0, 0.0])
    im_f = render_uv(np.array([1, 0, 0]), up, np.array([0, 0, 1]), c0, 38.0, 360, 720, col_derm)
    im_b = render_uv(np.array([-1, 0, 0]), up, np.array([0, 0, -1]), c0, 38.0, 360, 720, col_derm)
    im_p = render_uv(np.array([1, 0, 0]), up, np.array([0, 0, 1]), c0, 38.0, 360, 720, col_patch)

    # Hand zoom: palm and dorsum of left hand
    hc = np.array([5.15, 1.9, 2.85])
    # Palm viewer looks from medial (-x) toward +x (clipped to left hand so right hand is excluded)
    im_hp = render_uv(np.array([0, 0, 1]), up, np.array([-1, 0, 0]), hc, 110.0, 360, 360, col_patch, clip_z=1.5)
    # Dorsum viewer looks from lateral (+x) toward -x
    im_hd = render_uv(np.array([0, 0, -1]), up, np.array([1, 0, 0]), hc, 110.0, 360, 360, col_patch, clip_z=1.5)
    im_foot = render_uv(np.array([1, 0, 0]), up, np.array([0, 0, 1]), np.array([2.0, -7.8, 1.2]), 130.0, 360, 360, col_patch, clip_z=2.0)
    im_fside = render_uv(np.array([0, 0, 1]), up, np.array([1, 0, 0]), np.array([2.0, -6.5, 0.8]), 70.0, 360, 360, col_patch, clip_z=1.5)

    sheet = Image.new('RGB', (360 * 5, 720), (255, 255, 255))
    sheet.paste(im_f, (0, 0))
    sheet.paste(im_b, (360, 0))
    sheet.paste(im_p, (720, 0))
    sheet.paste(im_hp, (1080, 0))
    sheet.paste(im_hd, (1080, 360))
    sheet.paste(im_foot, (1440, 0))
    sheet.paste(im_fside, (1440, 360))
    sheet.save(path)
    print('PREVIEW', path)


def main():
    V0, UV, F, FU, G = load_base(BASE_OBJ)
    Vm = morph_male(V0)
    Vn = vertex_normals(Vm, F)
    J = {k: Vm[list(v)].mean(0) for k, v in G.items()}

    # Write joints.json into temp DERM_WORK so scripts/narke-derm/classify.py loads the exact same joints.
    with tempfile.TemporaryDirectory() as tmp:
        os.environ['DERM_WORK'] = tmp
        with open(os.path.join(tmp, 'joints.json'), 'w') as fh:
            json.dump({k: v.round(3).tolist() for k, v in J.items()}, fh)
        spec = importlib.util.spec_from_file_location('narke_classify', os.path.join(ROOT, 'scripts', 'narke-derm', 'classify.py'))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        global LV
        LV = mod.LV
        classify = mod.classify

        mask, (pos, nor) = rasterize(UV, FU, F, [Vm, Vn], SIZE, SIZE)
        P = pos[mask].astype(np.float64)
        N = nor[mask].astype(np.float64)
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)

        lab = classify(P)
        code = np.where(lab >= 0, lab + 1, 0).astype(np.uint8)
        # Trigeminal face V = 30: anterior head pixels where classify.py left -1 (not occiput C2).
        face_v = (lab < 0) & (P[:, 1] > 6.7)
        code = np.where(face_v, 30, code).astype(np.uint8)

        side = np.where(P[:, 0] >= 0, 255, 0).astype(np.uint8)
        patch = classify_patches(P, N, J)

        rgba = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
        rgba[mask, 0] = side
        rgba[mask, 1] = code * 8
        rgba[mask, 2] = patch
        rgba[mask, 3] = 255

        # Flood-fill gutters (RGB) so UV seam pixels carry valid dermatome codes.
        # Keep alpha 0 on unfilled pixels outside islands, 255 on dilated band too so texture lookup never zeroes.
        rgba_d = dilate(rgba, mask, iters=6)
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        Image.fromarray(rgba_d).save(OUT, lossless=True, quality=100, method=6)
        print('DERM', OUT, os.path.getsize(OUT), 'bytes')
        print('CODES', {('V' if c == 30 else ('plain' if c == 0 else LV[c - 1])): int((code == c).sum()) for c in np.unique(code)})
        print('PATCH_BITS', {name: int(((patch & bit) != 0).sum()) for name, bit in [('radial', P_RADIAL), ('ulnar', P_ULNAR), ('median', P_MEDIAN), ('peroneal', P_PERONEAL), ('feet', P_FEET)]})
        print('SIDE_PX', {'R(0)': int((side == 0).sum()), 'L(255)': int((side == 255).sum())})

        if PREVIEW:
            make_preview(Vm, F, UV, FU, mask, rgba_d, PREVIEW)


if __name__ == '__main__':
    main()
