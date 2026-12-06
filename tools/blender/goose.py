# round 20: Canada goose, on the mute swan's body at 0.8 of its size with legs 7 cm (swan units) longer (refit.py:
# swan.py runs in a private copy, C; the shapes and paints here are in the swan's units, the game's SPEC.goose uses the
# same numbers). Its own: a straighter, slimmer neck held up (not the swan's S), the head level (pitched 12 degrees, not
# 34) and its real size (HEAD_K 1), no knob, a short wedge shaped black bill (the swan's bill pressed to 0.7 of its
# length), the swan's folded wing rows as brown feathers with pale tips (the goose's barred back), a black head and
# neck with the white chinstrap, a sharp edge where the black neck meets the pale breast, brown-gray flanks barred
# pale, a whiter belly and undertail, black legs. The gosling: yellow-olive down with a darker olive crown and back.
# Make it with: VOXEL=0.0035 TRIS=6200 TEX=768 BLENDER_PY=... python3 tools/blender/make.py goose
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, loft, sweep, fbm, length
import bird as B
from bird import mirror, hexc, mix
import refit

ID = 'goose'
KS = 0.8
DROP, YA, YB = -0.07, 0.02, 0.2
_M = sys.modules[__name__]
C = refit.load('swan', ID + '_base')

# ---------- shape (swan units) ----------
# the head level and real size: everything made from the head frame at load time is made again
C.HEAD_PITCH = np.radians(12.0)
C.HEAD_K = 1.0
C.H0 = V(0, 1.03, 0.372)
C.HF = V(0, -np.sin(C.HEAD_PITCH), np.cos(C.HEAD_PITCH))
C.HU = V(0, np.cos(C.HEAD_PITCH), np.sin(C.HEAD_PITCH))
BK = 0.7                                                             # the bill's length as a part of the swan's


def _bu(u):
    """the swan's bill u (from its base at 0.077) pressed to the goose's shorter bill"""
    return 0.077 + (u - 0.077) * BK


C.UPPER = [(_bu(r[0]),) + tuple(r[1:4]) + (r[4] * 0.95,) + tuple(r[5:]) for r in C.UPPER]
C.LOWER = [(_bu(r[0]),) + tuple(r[1:4]) + (r[4] * 0.95,) + tuple(r[5:]) for r in C.LOWER]
C.TOMIUM = [(_bu(u), v) for u, v in C.TOMIUM]
C.NOSTRIL_H = V(0.0082, 0.0042, _bu(0.104))
C.EYE_H = (0.0188, 0.0062, 0.0585)
C.EYE_C = C.hw(*C.EYE_H)
C.EYE_R = 0.0052
C.EYE_DIR = C.hdir(0.93, 0.14, 0.33)
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0041
C.MOUTH = C.hw(0.0, -0.0105, _bu(0.156))
C.EYE_BOX = (V(-C.EYE_C[0] - 0.022, C.EYE_C[1] - 0.022, C.EYE_C[2] - 0.022), C.EYE_C + V(0.022, 0.022, 0.022))
# the neck: up out of the breast and only a little curved, slim (the swan's is thick at the base and an S)
C.NECK_KEYS = [
    (0.4, 0.235, 0.09, 0.094, 0.088, 2.0, 2.0),
    (0.46, 0.3, 0.066, 0.07, 0.064, 2.0, 2.0),
    (0.53, 0.345, 0.049, 0.051, 0.046, 2.0, 2.0),
    (0.61, 0.368, 0.04, 0.042, 0.038, 2.0, 2.0),
    (0.7, 0.381, 0.036, 0.037, 0.034, 2.0, 2.0),
    (0.8, 0.385, 0.034, 0.035, 0.032, 2.0, 2.0),
    (0.9, 0.382, 0.032, 0.033, 0.03, 2.0, 2.0),
    (0.97, 0.376, 0.031, 0.031, 0.029, 2.0, 2.0),
    (1.015, 0.372, 0.03, 0.03, 0.028, 2.0, 2.0),
    (1.035, 0.378, 0.029, 0.029, 0.027, 2.0, 2.0),
]
C.BABY_NECK_Z = [(0.4, 0.235), (0.45, 0.3), (0.6, 0.37), (0.7, 0.38), (0.8, 0.385), (0.9, 0.385), (0.97, 0.385), (1.03, 0.385)]
_head0 = C.head


def head(P):
    """the swan's skull, a little rounder and shorter, the forehead sloping smoothly into the culmen"""
    L = C.hl(mirror(P))
    d = ellipsoid(L, V(0, 0.004, 0.042), V(0.0215, 0.0235, 0.044))
    d = smax(d, L[:, 1] - 0.0235, 0.008)
    d = smin(d, ellipsoid(L, V(0, 0.002, 0.07), V(0.0148, 0.0152, 0.026)), 0.012)
    d = smin(d, ellipsoid(L, V(0.005, -0.009, 0.053), V(0.0185, 0.018, 0.032)), 0.01)
    d = smin(d, ellipsoid(L, V(0, -0.016, 0.064), V(0.011, 0.0105, 0.028)), 0.01)
    return d * C.HEAD_K


def nail(P):
    L = C.hl(mirror(P))
    return ellipsoid(L, V(0, -0.0068, _bu(0.1545)), V(0.0078, 0.0038, 0.0062)) * C.HEAD_K


C.head, C.nail = head, nail
C.knob = lambda P: np.full(len(P), 1.0, F)                           # no knob

# ---------- plumage (swan units) ----------
K = {
    'brown': hexc(0x66574A), 'brownDk': hexc(0x4A3E34), 'edge': hexc(0xC2B39C), 'flank': hexc(0x8A7C6A), 'breast': hexc(0xCBBFAC),
    'belly': hexc(0xE2DCD0), 'white': hexc(0xE4E2DC), 'black': hexc(0x151414), 'blackHi': hexc(0x2A2928), 'leg': hexc(0x1C1B1A),
    'bill': hexc(0x141312), 'lid': hexc(0x121110),
}


def _zones(Pm, Nm, R):
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    L = C.hl(Pm)
    hx, v, u = L[:, 0], L[:, 1], L[:, 2]
    nk = np.clip(R['neck'] + R['head'] + R['lids'], 0, 1)
    # the black neck ends in a sharp line low on the neck, a little lower in front
    edge = 0.47 + 0.035 * sat((0.3 - z) / 0.1)
    blk = sstep(edge - 0.004, edge + 0.004, y) * np.maximum(nk, sstep(0.5, 0.52, y) * sstep(0.2, 0.26, z))
    # the white chinstrap: from one cheek under the chin to the other, rising behind the eye to about eye level
    # (a band from behind and below the eye down and forward to under the chin, where the two sides meet)
    p0, p1 = np.array([0.044, 0.005], F), np.array([0.061, -0.025], F)
    dv = p1 - p0
    t = np.clip(((u - p0[0]) * dv[0] + (v - p0[1]) * dv[1]) / float(dv @ dv), 0, 1)
    dist = np.hypot(u - p0[0] - t * dv[0], v - p0[1] - t * dv[1])
    strap = sstep(0.0135, 0.0105 + 0.002 * t, dist) * np.clip(R['head'] + R['neck'], 0, 1) * sstep(0.93, 0.96, y)
    # the pale breast and belly, the white undertail and the narrow white band over the tail
    breast = sstep(0.16, 0.28, z) * sstep(0.5, 0.42, y) * (1 - blk)
    belly = sstep(-0.3, -0.75, Nm[:, 1]) * (1 - blk)
    under = sstep(-0.4, -0.47, z) * sstep(0.48, 0.44, y)
    over = sstep(-0.5, -0.53, z) * sstep(0.48, 0.5, y) * sstep(0.56, 0.54, y)
    rump = sstep(-0.53, -0.56, z) * sstep(0.47, 0.5, y)
    return blk, strap, breast, belly, under, over, rump


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 20, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    blk, strap, breast, belly, under, over, rump = _zones(Pm, Nm, R)
    wg = C._wing_mask(Pm, R)
    wf = pl['wing']
    # brown-gray body; the flanks barred with pale feather tips, the folded wing's rows brown with pale buff tips
    col = mix(np.tile(K['flank'], (len(P), 1)), K['brown'], sstep(0.1, 0.6, Nm[:, 1]))
    col = mix(col, K['brown'], wg)
    col = mix(col, K['brownDk'], sstep(0.55, 0.1, np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)) * sstep(-0.2 * cfa, -0.8 * cfa, pl['a']) * 0.4 * pl['cov'])
    et = pl.get('et', np.full(len(P), 9.0, F))
    tipb = sstep(0.0045, 0.0015, et) * wf
    col = mix(col, K['edge'], np.maximum(tipb, sstep(0.0035, 0.001, pl['e']) * sstep(-1.0 * cfa, -0.2 * cfa, pl['a']) * pl['cov'] * (1 - wf)) * 0.85)
    col = mix(col, K['brownDk'] * 0.8, pl['shadow'] * 0.6)
    col *= (0.95 + 0.1 * fid)[:, None]
    # pale breast into a whiter belly, white undertail, the white band over the black tail
    bcol = mix(np.tile(K['breast'], (len(P), 1)), K['edge'], sstep(0.003, 0.0008, pl['e']) * 0.3)
    col = mix(col, bcol, breast * (1 - wg))
    col = mix(col, K['belly'], belly * (1 - wg) * 0.85)
    col = mix(col, K['white'], np.clip(under + over, 0, 1))
    col = mix(col, K['black'] * 1.3, rump * (1 - over))
    # the black neck and head with a faint sheen, the white chinstrap
    gcol = mix(np.tile(K['black'], (len(P), 1)), K['blackHi'], sstep(0.4, 0.95, np.abs(Nm[:, 0])) * 0.5 * (0.7 + 0.6 * n1))
    col = mix(col, gcol, blk)
    col = mix(col, K['white'], strap)
    # bill, nail and lids black, the legs and feet black
    bl = np.clip(R['bill'] + R['nail'], 0, 1)
    col = mix(col, K['bill'], bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'] + R['claws'], 0, 1)
    col = mix(col, mix(np.tile(K['leg'], (len(P), 1)), K['blackHi'], sstep(0.5, 0.9, n1) * 0.4), lg)
    col = mix(col, K['lid'], R['lids'] * 0.8)
    rough = 0.84 + 0.05 * (n1 - 0.5) - 0.12 * blk
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.52, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint
C.finish = lambda Cc, ao, valid: B.finish_ao(Cc, ao, 0.28)

# ---------- the gosling ----------
KB = {'yel': hexc(0xC8BC5A), 'pale': hexc(0xDCD49A), 'olive': hexc(0x847A44), 'dark': hexc(0x5E5634), 'bill': hexc(0x2E2C2A), 'leg': hexc(0x3A3834)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    dn, tip = B.down(Pm, C._flow(Pm, Nm, R), Nm, 0.003, 73)
    col = mix(np.tile(KB['yel'], (len(P), 1)), KB['pale'], sstep(-0.2, -0.7, Nm[:, 1]))
    col = mix(col, KB['olive'], sstep(0.1, 0.7, Nm[:, 1]) * 0.7)
    # a darker olive cap and a dusky line through the eye
    L = C.hl(Pm)
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    col = mix(col, KB['dark'], hd * sstep(0.006, 0.014, L[:, 1]) * 0.8)
    col *= (0.74 + 0.38 * dn + 0.1 * tip)[:, None]
    bl = np.clip(R['bill'] + R['nail'], 0, 1)
    col = mix(col, KB['bill'], bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'] + R['claws'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['dark'] * 0.6, R['lids'] * 0.6)
    rough = np.where(bl + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint_baby = paint_baby


# ---------- feather blades ----------
def _cells():
    F_ = B.FeatherCell
    vn = C._vn
    dk, br, ed = hexc(0x2E2822), hexc(0x605242), hexc(0xBCAC92)

    def prim(s, t, side):
        return mix(vn(s, t, dk, hexc(0x3A332C), 0.5), hexc(0x5A5046), sstep(0.3, 0.0, t) * 0.4)

    def sec(s, t, side):
        return vn(s, t, hexc(0x3A332C), hexc(0x4A4238), 0.5)

    def cov(s, t, side):
        c = vn(s, t, br, hexc(0x5E5242), 0.4)
        return mix(c, ed, sstep(0.8, 0.95, t) * 0.8)

    def tert(s, t, side):
        c = vn(s, t, hexc(0x62564A), hexc(0x4E4338), 0.5)
        return mix(c, ed, sstep(0.86, 0.97, t) * 0.7)

    def tail(s, t, side):
        return vn(s, t, hexc(0x161514), hexc(0x24221F), 0.5)

    return [F_('flight', prim, w=0.62, outer=0.55, tip=0.42, shaft=hexc(0x24201C)),
            F_('round', sec, w=0.72, outer=0.8, tip=0.45, shaft=hexc(0x2A2520)),
            F_('round', cov, w=0.8, outer=0.85, tip=0.8, shaft=hexc(0x4A4034)),
            F_('round', cov, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x4A4034)),
            F_('round', tert, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0x3A3229)),
            F_('round', tail, w=0.62, outer=0.85, tip=0.7, shaft=hexc(0x1A1918)),
            F_('round', cov, w=0.7, outer=0.9, tip=0.9, shaft=hexc(0x4A4034)),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=hexc(0x4A4034))]


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0xBCB058), hexc(0x8A8048)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.5)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells, quality=(66, 72, 64))
C.MAP_QUALITY = (70, 56)
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x221610, 'irisR': 0.9, 'pupilR': 0.5, 'babyLidCol': 0x6A6236})
    m['collar'] = {'at': ['neck', 'neck2', 0.45], 'babyAt': 0.6, 'hug': True, 'babyK': 1.8, 'lift': 0.35}
    m['flat'] = 0x6E6050
    return m


C.meta = meta
refit.api(globals(), C, KS, DROP, YA, YB)


# (the swan's own hooks that refit.api leaves out: its head and bill get more texels, stray decimated vertices go back
# on the sculpt, and the gosling's maps use the smooth game normals on the body and neck)
def uv_regions(P):
    return C.uv_regions(_fw(P))


def uv_weight(P):
    return C.uv_weight(_fw(P))


UV_AVERAGE = True
lowpoly_fix = C.lowpoly_fix


def extra_maps(X):
    R = C._own(X['comps'])
    body = np.clip(R['trunk'] + R['neck'], 0, 1)[:, None] * 0.85
    Nh = X['Nh'] * (1 - body) + X['Nl'] * body
    Nh = (Nh / np.linalg.norm(Nh, axis=1, keepdims=True)).astype(F)
    m = np.zeros((X['R'], X['R'], 1), F)
    m[X['valid']] = body
    m = X['down2'](X['pad'](m, X['valid'], 24))
    ao = 1 - (1 - X['ao']) * (1 - 0.6 * np.clip(m[..., 0] / 0.85, 0, 1))
    B.extra_maps(_M, dict(X, Nh=Nh, ao=ao))
