# round 20: great blue heron, on the American flamingo's body at 0.9 of its size with legs 17 cm (flamingo units)
# shorter (refit.py: flamingo.py runs in a private copy, C; the shapes and paints here are in the flamingo's units, the
# game's SPEC.heron uses the same numbers). Its own: a long straight dagger bill (yellow, darker along the top) on a
# longer, flatter head with the eye at the base of the bill, a thicker S neck, and the heron's colors: blue-gray back
# and wings, a white face and crown with a broad black stripe over each eye running back into the plumes (the game's
# feather blades, as the long plumes on the breast and back), a gray neck with a white front streaked black, a black
# patch at the bend of the wing, dark gray flanks and belly streaked white, rusty thighs, dull greenish-yellow legs,
# yellow eyes. The chick: shaggy gray down (the flamingo chick's), a short straight bill.
# Make it with: VOXEL=0.0032 TRIS=6200 TEX=768 BLENDER_PY=... python3 tools/blender/make.py heron
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, loft, sweep, fbm, length
import bird as B
from bird import mirror, hexc, mix
import refit

ID = 'heron'
KS = 0.9
DROP, YA, YB = 0.17, 0.05, 0.7
_M = sys.modules[__name__]
C = refit.load('flamingo', ID + '_base')

# ---------- shape (flamingo units) ----------
# the bill in the head frame (u forward from the back of the skull, v up): (u, top, vw, bottom, half width, exponents)
HBILL = [
    (0.058, 0.0085, -0.0035, -0.0165, 0.0094, 2.2, 2.2),
    (0.09, 0.006, -0.0045, -0.0135, 0.0078, 2.2, 2.2),
    (0.12, 0.0035, -0.005, -0.011, 0.0062, 2.2, 2.1),
    (0.15, 0.001, -0.0055, -0.0092, 0.0046, 2.1, 2.0),
    (0.175, -0.0016, -0.0058, -0.0078, 0.003, 2.0, 2.0),
    (0.195, -0.0042, -0.006, -0.0068, 0.0016, 2.0, 2.0),
    (0.205, -0.0058, -0.0062, -0.0065, 0.0006, 2.0, 2.0),
]
C.EYE_C = C.H0 + V(0.0182, 0.0035, 0.05)
C.EYE_R = 0.0056
C.EYE_DIR = nrm(V(0.88, 0.16, 0.36))
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0045
C.MOUTH = C.H0 + V(0, -0.0062, 0.205)
C.EYE_BOX = (V(-C.EYE_C[0] - 0.016, C.EYE_C[1] - 0.016, C.EYE_C[2] - 0.016), C.EYE_C + V(0.016, 0.016, 0.016))
C.HEAD_BOX = (V(-0.05, 1.3, 0.12), V(0.05, 1.44, 0.4))
C.BOUNDS = (V(-0.52, -0.002, -0.42), V(0.52, 1.44, 0.42))
C.PATCHES = [(V(0.0, 1.33, 0.16), V(0.034, 1.43, 0.385), 0.0008), C.PATCHES[1], C.PATCHES[2]]
C.NECK_KEYS = [(y, z, t * 1.3, b * 1.35, w * 1.25, e1, e2) for (y, z, t, b, w, e1, e2) in C.NECK_KEYS]


def head(P):
    """a longer, flatter head than the flamingo's, running forward into the bill"""
    L = C.hl(mirror(P))
    d = ellipsoid(L, V(0, 0.001, 0.034), V(0.019, 0.02, 0.038))
    d = smin(d, ellipsoid(L, V(0, -0.004, 0.056), V(0.0145, 0.0155, 0.026)), 0.01)
    return smax(d, L[:, 1] - 0.018, 0.008)


def bill(P):
    L = C.hl(mirror(P))
    d = loft(L, HBILL)
    # the mouth line: a groove along the side; the nostril: a slit near the base
    x, v, u = L[:, 0], L[:, 1], L[:, 2]
    vt = np.interp(u, [r[0] for r in HBILL], [r[2] for r in HBILL]).astype(F)
    d = d + B.groove(v - vt, 0.0006, 0.0006) * sstep(0.065, 0.075, u)
    nq = np.sqrt(((u - 0.082) / 0.01) ** 2 + ((v - 0.0015) / 0.0016) ** 2)
    return d + 0.001 * sstep(1.0, 0.4, nq) * sstep(0.005, 0.0, np.abs(x - 0.0068))


C.head, C.bill = head, bill


def baby_offset(P, N, c):
    """the flamingo chick's offsets without its bill turned straight (the heron's bill is straight already)"""
    R0 = C._own(c)
    R = dict(R0); R['neck'] = np.zeros(len(P), F)
    Q = mirror(P)
    e = 0.002
    g = np.stack([C._baby_body(Q + V(*o)) - C._baby_body(Q - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    g[:, 0] *= np.sign(P[:, 0] + 1e-9)
    tr = R0['trunk'][:, None]
    N = (N * (1 - tr) + g * tr).astype(F)
    R['drum'] = R0['drum'] * sstep(0.72, 0.78, P[:, 1]) * 0.4
    d = B.baby_shape(P, N, R, C._baby_body, (V(0.062, 0.7, 0.03), V(0.05, 0.82, -0.01), 0.026, 1.5), C.SH + V(-0.04, -0.03, -0.02), (0.006, 0.008), maxd=0.1)
    y, z = P[:, 1], P[:, 2]
    k = np.clip(R0['neck'] + R0['trunk'] + R0['head'], 0, 1) * sstep(0.93, 1.0, y) * sstep(1.43, 1.39, y) * sstep(0.12, 0.18, z)
    k = k * np.where(y < 1.33, 1.0, 1 - sstep(1.33, 1.37, y) * sstep(0.17, 0.2, z))
    d[:, 2] += (C._interp(C.BABY_NECK_Z, y) - C._neck_z(y)) * k
    t = sstep(0.24, 0.32, z) * np.clip(R0['bill'], 0, 1)
    d[:, 0] -= P[:, 0] * 0.3 * t
    lg = R0['drum'] * sstep(0.74, 0.7, y) + R0['tarsus']
    ax = np.where(y[:, None] > C.HMETA[1], C.SHIN + (C.HMETA - C.SHIN) * sat((C.SHIN[1] - y) / (C.SHIN[1] - C.HMETA[1]))[:, None],
                  C.HMETA + (C.HPAW - C.HMETA) * sat((C.HMETA[1] - y) / (C.HMETA[1] - C.HPAW[1]))[:, None])
    r = Q - ax; r[:, 1] = 0
    r[:, 0] *= np.sign(P[:, 0] + 1e-9)
    d += r * (0.35 * lg)[:, None]
    return d


C.baby_offset = baby_offset

# ---------- the heron's colors (flamingo units) ----------
K = {
    'blue': hexc(0x6E7E90), 'blueLt': hexc(0x93A2B2), 'blueDk': hexc(0x4E5A68), 'neck': hexc(0x5E5A68), 'white': hexc(0xEDEDE8),
    'black': hexc(0x18191C), 'belly': hexc(0x3E4248), 'rust': hexc(0x9A5634), 'bill': hexc(0xD8B23C), 'billDk': hexc(0x6A5A36),
    'leg': hexc(0x7E7A58), 'legDk': hexc(0x4E4A38), 'lid': hexc(0x8A8A50),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 20, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    wg = C._wing_mask(Pm, R)
    # blue-gray above, paler gray on the wing coverts, dark gray below streaked white
    col = mix(np.tile(K['blue'], (len(P), 1)), K['blueLt'], wg * sstep(0.0, 0.1, z) * 0.4)
    col = mix(col, K['blueDk'], sstep(0.004, 0.0012, pl['e']) * pl['cov'] * 0.35)
    below = sstep(-0.1, -0.55, Nm[:, 1]) * (1 - wg)
    stk = sstep(0.0018, 0.0006, np.abs(pl['b'])) * sstep(-0.05, -0.4, Nm[:, 1])
    col = mix(col, K['belly'], below)
    col = mix(col, K['white'], below * stk * 0.8)
    # the black patch at the bend of the wing (on the side of the breast)
    bend = sstep(0.022, 0.012, np.hypot(z - 0.15, y - 0.875)) * sstep(0.03, 0.06, np.abs(x))
    col = mix(col, K['black'], bend)
    # the neck gray, its front white streaked black
    nk = np.clip(R['neck'], 0, 1)
    ncol = np.tile(K['neck'], (len(P), 1))
    # (round 20 fix: the first neck gray, 0x8C8A94, rendered nearly white on the thin, sunlit neck under the game's
    # tone mapping, and the white front was wide: a darker gray-lavender, and only a narrow white stripe down the front)
    front = sstep(0.62, 0.88, Nm[:, 2] - 0.7 * np.abs(Nm[:, 0]))
    streak = sstep(0.3, 0.7, np.sin(x * 1400 + fbm(Pm * 90, 2, 7) * 2)) * sstep(1.0, 1.3, y)
    ncol = mix(ncol, K['white'], front * (1 - 0.7 * streak))
    col = mix(col, ncol, nk)
    # the head: white face and crown, a broad black stripe over each eye back to the nape
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    L = C.hl(Pm)
    hv, hu = L[:, 1], L[:, 2]
    stripe = sstep(0.006, 0.01, np.abs(x)) * sstep(0.003, 0.007, hv) * sstep(0.0145, 0.011, hv) * sstep(0.064, 0.056, hu)
    hcol = mix(np.tile(K['white'], (len(P), 1)), K['black'], stripe)
    col = mix(col, hcol, hd)
    # rusty thighs, bare legs
    lgb = C._bare_leg(Pm, R)
    col = mix(col, K['rust'], np.clip(R['drum'], 0, 1) * (1 - lgb))
    col = mix(col, mix(np.tile(K['leg'], (len(P), 1)), K['legDk'], sstep(0.3, 0.1, y) * 0.4), lgb)
    lg = np.clip(R['toes'] + R['web'] + R['tarsus'], 0, 1)
    col = mix(col, K['leg'], lg)
    col = mix(col, K['black'], R['claws'])
    col *= (0.96 + 0.08 * fid)[:, None] * feath[:, None] + (1 - feath)[:, None]
    # bill yellow, darker along the culmen
    bl = R['bill']
    bcol = mix(np.tile(K['bill'], (len(P), 1)), K['billDk'], sstep(0.002, 0.007, hv + 0.004 - 0.02 * sat((hu - 0.06) / 0.14)) * 0.8)
    col = mix(col, bcol, bl)
    col = mix(col, K['lid'], R['lids'] * 0.6)
    rough = 0.84 + 0.05 * (n1 - 0.5)
    rough = np.where(bl > 0.5, 0.4, rough)
    rough = np.where(lg + lgb > 0.5, 0.55, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint


# ---------- feather blades ----------
def _cells():
    F_ = B.FeatherCell
    vn = C._vn

    def prim(s, t, side):
        return vn(s, t, hexc(0x2A2E36), hexc(0x3A3F48), 0.5)

    def sec(s, t, side):
        return vn(s, t, hexc(0x4A5462), hexc(0x5A6574), 0.5)

    def cov(s, t, side):
        return vn(s, t, hexc(0x7A8A9C), hexc(0x95A4B4), 0.5)

    def tert(s, t, side):
        return vn(s, t, hexc(0x8494A6), hexc(0xA0AEBC), 0.5)

    def tail(s, t, side):
        return vn(s, t, hexc(0x5E6A78), hexc(0x6E7A88), 0.5)

    def plume(s, t, side):
        # long loose pale gray plumes (breast and back)
        return mix(vn(s, t, hexc(0xB8BCC4), hexc(0xD8DADE), 0.7), hexc(0x8A909A), sstep(0.3, 0.0, t) * 0.5)

    def blk(s, t, side):
        return vn(s, t, hexc(0x141518), hexc(0x24262A), 0.5)

    return [F_('flight', prim, w=0.62, outer=0.55, tip=0.42, shaft=hexc(0x1A1C20)),
            F_('round', sec, w=0.72, outer=0.8, tip=0.45, shaft=hexc(0x2A3038)),
            F_('round', cov, w=0.8, outer=0.85, tip=0.8, shaft=hexc(0x5A6878)),
            F_('round', cov, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x5A6878)),
            F_('round', tert, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0x5A6878)),
            F_('round', tail, w=0.62, outer=0.85, tip=0.7, shaft=hexc(0x3A4450)),
            F_('flight', plume, w=0.4, outer=0.5, tip=0.25, shaft=hexc(0xA0A4AA)),
            F_('flight', blk, w=0.36, outer=0.5, tip=0.25, shaft=hexc(0x101012))]


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells)
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xE8D040, 'irisR': 0.8, 'pupilR': 0.34, 'rim': 0x3A3010, 'lidCol': 0x8A8A50, 'babyLidCol': 0x5A5652})
    m['flat'] = 0x6E7E90
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x8A8A50}
refit.api(globals(), C, KS, DROP, YA, YB)


# (the flamingo's own hooks that refit.api leaves out)
def uv_regions(P):
    return C.uv_regions(_fw(P))


def uv_weight(P):
    return C.uv_weight(_fw(P))


UV_AVERAGE = True
lowpoly_fix = C.lowpoly_fix


def extra_maps(X):
    """(as the flamingo's: the chick's maps over the adult's)"""
    C_extra = C.extra_maps
    g = C_extra.__globals__
    old = g['sys'].modules.get(C.__name__)
    try:
        g['sys'].modules[C.__name__] = _M
        C_extra(X)
    finally:
        g['sys'].modules[C.__name__] = old
