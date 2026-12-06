# round 20: brown pelican (breeding plumage), on the mute swan's body at 0.72 of its size (refit.py: swan.py runs in a
# private copy, C; the shapes and paints here are in the swan's units, the game's SPEC.pelican uses the same k). Its
# own: the huge bill (a long flat upper mandible with a ridge and a hooked tip, the lower mandible's thin rami with the
# throat pouch hanging between them), the head turned further down (50 degrees) so the bill lies down along the front
# of the S neck as a resting pelican holds it, no knob, and the pelican's colors: a white head with a pale yellow
# crown, a white stripe down each side of the neck, the back of the neck dark chestnut, a silvery gray-brown body (each
# feather darker in the middle, paler at its edges) with a dark brown belly, a gray bill washed pink and red toward
# the hooked tip, a dark olive pouch, black legs and feet, pale eyes. The chick: white down.
# Make it with: VOXEL=0.003 TRIS=6400 TEX=768 BLENDER_PY=... python3 tools/blender/make.py pelican
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, loft, fbm
import bird as B
from bird import mirror, hexc, mix
import refit

ID = 'pelican'
KS = 0.72
_M = sys.modules[__name__]
C = refit.load('swan', ID + '_base')

# ---------- shape (swan units) ----------
C.HEAD_PITCH = np.radians(50.0)
C.HEAD_K = 1.12
C.HF = V(0, -np.sin(C.HEAD_PITCH), np.cos(C.HEAD_PITCH))
C.HU = V(0, np.cos(C.HEAD_PITCH), np.sin(C.HEAD_PITCH))
C.UPPER = [
    (0.07, 0.0125, 0.0, -0.0105, 0.0172, 2.2, 2.2),
    (0.12, 0.0075, -0.002, -0.0092, 0.0156, 2.6, 2.4),
    (0.2, 0.0045, -0.003, -0.0082, 0.0146, 3.0, 2.6),
    (0.3, 0.0025, -0.0035, -0.0077, 0.0141, 3.0, 2.6),
    (0.38, 0.0018, -0.004, -0.0077, 0.0137, 2.8, 2.4),
    (0.414, 0.0008, -0.005, -0.0092, 0.0112, 2.4, 2.2),
    (0.43, -0.0035, -0.0078, -0.0132, 0.0062, 2.0, 2.0),
    (0.437, -0.0088, -0.0108, -0.0162, 0.003, 2.0, 2.0),
]
C.LOWER = [
    (0.07, -0.0105, -0.014, -0.031, 0.0142, 2.2, 2.0),
    (0.12, -0.0094, -0.0155, -0.042, 0.0136, 2.2, 1.8),
    (0.2, -0.0084, -0.0148, -0.04, 0.0131, 2.2, 1.8),
    (0.3, -0.0079, -0.013, -0.029, 0.0126, 2.2, 1.9),
    (0.38, -0.0079, -0.0112, -0.019, 0.0116, 2.1, 2.0),
    (0.42, -0.0092, -0.0112, -0.0145, 0.0078, 2.0, 2.0),
]
C.TOMIUM = [(0.075, -0.0098), (0.2, -0.0083), (0.38, -0.0078), (0.425, -0.0093)]
# (a first pass read thin at the game camera: the bill wider and the pouch deeper)
C.UPPER = [(r[0], r[1], r[2], r[3], r[4] * 1.3) + tuple(r[5:]) for r in C.UPPER]
C.LOWER = [(r[0], r[1], r[2], r[3] * (1.0 + 0.4 * float(np.exp(-((r[0] - 0.17) / 0.09) ** 2))), r[4] * 1.3) + tuple(r[5:]) for r in C.LOWER]
C.NOSTRIL_H = V(0.0095, 0.0025, 0.1)
C.EYE_H = (0.0185, 0.0062, 0.054)
C.EYE_C = C.hw(*C.EYE_H)
C.EYE_R = 0.0054 * C.HEAD_K
C.EYE_DIR = C.hdir(0.92, 0.18, 0.34)
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0043 * C.HEAD_K
C.MOUTH = C.hw(0.0, -0.011, 0.436)
C.EYE_BOX = (V(-C.EYE_C[0] - 0.022, C.EYE_C[1] - 0.022, C.EYE_C[2] - 0.022), C.EYE_C + V(0.022, 0.022, 0.022))
C.HEAD_BOX = (V(-0.08, 0.56, 0.29), V(0.08, 1.075, 0.8))
C.BOUNDS = (V(-0.76, -0.002, -0.66), V(0.76, 1.08, 0.8))
C.PATCHES = [(V(0.0, 0.93, 0.36), V(0.042, 1.07, 0.5), 0.0011), C.PATCHES[1]]
C.knob = lambda P: np.full(len(P), 1.0, F)
C.nail = lambda P: np.full(len(P), 1.0, F)
_bill0 = C.bill


def head(P):
    """a smaller skull, the forehead sloping straight into the culmen"""
    L = C.hl(mirror(P))
    d = ellipsoid(L, V(0, 0.003, 0.04), V(0.021, 0.022, 0.042))
    d = smax(d, L[:, 1] - 0.0215, 0.008)
    d = smin(d, ellipsoid(L, V(0, 0.002, 0.066), V(0.0155, 0.0145, 0.026)), 0.012)
    d = smin(d, ellipsoid(L, V(0.004, -0.01, 0.054), V(0.0175, 0.017, 0.03)), 0.01)
    return d * C.HEAD_K


def bill(P):
    """the swan's bill code on the pelican's lofts, with a ridge along the culmen"""
    L = C.hl(mirror(P))
    d = _bill0(P)
    ridge = sstep(0.0035, 0.0, np.abs(L[:, 0])) * sstep(0.09, 0.12, L[:, 2]) * sstep(0.42, 0.39, L[:, 2])
    return d - 0.0012 * ridge * C.HEAD_K


C.head, C.bill = head, bill

# ---------- the pelican's colors (swan units) ----------
K = {
    'white': hexc(0xE8E6E0), 'yellow': hexc(0xE8D896), 'chest': hexc(0x4A2A1E), 'gray': hexc(0x8C8478), 'grayLt': hexc(0xB8B2A6),
    'grayDk': hexc(0x55493E), 'belly': hexc(0x463C34), 'bill': hexc(0x8E8A86), 'billPk': hexc(0xC88678), 'tip': hexc(0xC8482A),
    'pouch': hexc(0x3A3828), 'leg': hexc(0x1E1C1A), 'lid': hexc(0xC8A494),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 20, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    wf = pl['wing']
    # silvery gray-brown: each feather darker along its middle, paler at its edges; the folded wing's rows the same
    col = np.tile(K['gray'], (len(P), 1))
    mid = sstep(0.5, 0.1, np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)) * pl['cov']
    col = mix(col, K['grayDk'], mid * 0.55)
    col = mix(col, K['grayLt'], sstep(0.004, 0.001, np.minimum(pl['e'], pl.get('et', pl['e']))) * pl['cov'] * 0.7)
    col = mix(col, K['grayDk'] * 0.8, pl['shadow'] * 0.6)
    col = mix(col, K['belly'], sstep(-0.15, -0.6, Nm[:, 1]) * (1 - C._wing_mask(Pm, R)))
    col *= (0.95 + 0.1 * fid)[:, None]
    # the neck: dark chestnut behind, a white stripe down each side and in front up high, browner low in front
    nk = np.clip(R['neck'], 0, 1)
    back = sstep(0.2, -0.15, Nm[:, 2] + 0.15 * np.abs(Nm[:, 0]))
    ncol = mix(np.tile(K['white'], (len(P), 1)), K['chest'], back)
    ncol = mix(ncol, K['belly'], sstep(0.62, 0.5, y) * (1 - back) * 0.8)
    col = mix(col, ncol, nk * sstep(0.42, 0.5, y))
    # the head white with a pale yellow crown
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    L = C.hl(Pm)
    hcol = mix(np.tile(K['white'], (len(P), 1)), K['yellow'], sstep(0.008, 0.018, L[:, 1]) * 0.8)
    col = mix(col, hcol, hd)
    # bill gray, pinker toward the tip, the hook red; the pouch dark olive; pink skin round the eye
    bl = np.clip(R['bill'], 0, 1)
    u, v = L[:, 2], L[:, 1]
    bcol = mix(np.tile(K['bill'], (len(P), 1)), K['billPk'], sstep(0.2, 0.4, u) * 0.6)
    bcol = mix(bcol, K['tip'], sstep(0.41, 0.425, u))
    pouch = sstep(C._tom_v(u) - 0.004, C._tom_v(u) - 0.009, v) * sstep(0.0115, 0.006, np.abs(L[:, 0]) + 0.004 * sstep(-0.012, -0.03, v))
    bcol = mix(bcol, K['pouch'], np.clip(pouch, 0, 1))
    col = mix(col, bcol, bl)
    ring = sstep(C.EYE_R + 0.004, C.EYE_R + 0.0025, np.linalg.norm(Pm - C.EYE_C, axis=1)) * hd
    col = mix(col, K['lid'], np.maximum(ring, R['lids']) * 0.8)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'] + R['claws'], 0, 1)
    col = mix(col, K['leg'], lg)
    rough = 0.84 + 0.05 * (n1 - 0.5)
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.52, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    dn, tip = B.down(Pm, C._flow(Pm, Nm, R), Nm, 0.003, 73)
    col = mix(np.tile(hexc(0xE4E2DC), (len(P), 1)), hexc(0xC8C6C0), sstep(-0.3, -0.8, Nm[:, 1]) * 0.5)
    col *= (0.8 + 0.28 * dn + 0.08 * tip)[:, None]
    bl = np.clip(R['bill'] + R['nail'], 0, 1)
    col = mix(col, hexc(0x8A8682), bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'] + R['claws'], 0, 1)
    col = mix(col, hexc(0x5A5654), lg)
    col = mix(col, hexc(0x6A6460), R['lids'] * 0.6)
    rough = np.where(bl + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint_baby = paint_baby


# ---------- feather blades ----------
def _cells():
    F_ = B.FeatherCell
    vn = C._vn

    def prim(s, t, side):
        return vn(s, t, hexc(0x24201C), hexc(0x34302A), 0.5)

    def sec(s, t, side):
        return vn(s, t, hexc(0x3E3830), hexc(0x524A40), 0.5)

    def cov(s, t, side):
        c = vn(s, t, hexc(0x8A8276), hexc(0xBCB6AA), 0.7)
        return mix(c, hexc(0x5A5044), sstep(0.25, 0.0, np.abs(s)) * 0.5)

    def tail(s, t, side):
        return vn(s, t, hexc(0x5A5248), hexc(0x6E665A), 0.5)

    return [F_('flight', prim, w=0.62, outer=0.55, tip=0.42, shaft=hexc(0x1A1816)),
            F_('round', sec, w=0.72, outer=0.8, tip=0.45, shaft=hexc(0x2A2622)),
            F_('round', cov, w=0.8, outer=0.85, tip=0.8, shaft=hexc(0xD0CCC4)),
            F_('round', cov, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0xD0CCC4)),
            F_('round', cov, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0xD0CCC4)),
            F_('round', tail, w=0.62, outer=0.85, tip=0.7, shaft=hexc(0x3A342E)),
            F_('round', cov, w=0.7, outer=0.9, tip=0.9, shaft=hexc(0xD0CCC4)),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=hexc(0xD0CCC4))]


def _baby_cells():
    F_ = B.FeatherCell

    def dn(s, t, side):
        return mix(np.tile(hexc(0xE4E2DC), (len(s), 1)), hexc(0xC4C2BC), sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells, quality=(64, 70, 62))
C.MAP_QUALITY = (70, 54)
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xE8E2C0, 'irisR': 0.82, 'pupilR': 0.4, 'rim': 0x2A2410, 'babyLidCol': 0x9A9690})
    m['flat'] = 0x8C8478
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0xC8A494}
refit.api(globals(), C, KS)


# (the swan's own hooks that refit.api leaves out)
def uv_regions(P):
    Q = _fw(P)
    lab = C.uv_regions(Q)
    lab[(mirror(Q)[:, 2] > 0.36) & (mirror(Q)[:, 1] > 0.56) & (np.abs(Q[:, 0]) < 0.06) & (C.hl(mirror(Q))[:, 2] > 0.06)] = 0
    return lab


def uv_weight(P):
    lab = uv_regions(P)
    return np.choose(lab, [1.6, 1.05, 0.9, 0.85, 0.85, 0.4]).astype(F)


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
