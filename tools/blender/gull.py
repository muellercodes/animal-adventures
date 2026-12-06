# round 20: herring gull, on the bald eagle's body at 0.72 of its size (refit.py: eagle.py runs in a private copy, C;
# the shapes and paints here are in the eagle's units, the game's SPEC.gull uses the same k), as the raven. Its own: a
# smaller rounded head with a smooth forehead, a stout yellow bill (a straight culmen curving down into a small hook,
# the lower bill deepest at the gonys angle, where it has a red spot), a pale yellow eye in an orange-red ring, no brow,
# a slimmer body, short feathered thighs over bare pink legs, three front toes joined by webs and a tiny hind toe. White
# head, neck, underparts and tail, a pale blue-gray back and wings (the black wingtips with white spots are the atlas'
# primaries). The chick: gray-brown down with dark blotches.
# Make it with: VOXEL=0.002 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py gull sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'gull'
KS = 0.72
_M = sys.modules[__name__]
C = refit.load('eagle', ID + '_base')

# ---------- shape (eagle units) ----------
C.UPPER = [
    (0.224, 0.412, 0.397, 0.384, 0.0098, 2.2, 2.4),
    (0.24, 0.4105, 0.396, 0.3835, 0.0084, 2.2, 2.6),
    (0.258, 0.408, 0.3945, 0.383, 0.007, 2.1, 2.6),
    (0.275, 0.405, 0.3925, 0.3825, 0.0062, 2.0, 2.4),
    (0.288, 0.4025, 0.3905, 0.382, 0.0057, 2.0, 2.2),
    (0.297, 0.399, 0.3875, 0.3805, 0.005, 2.0, 2.0),
    (0.303, 0.394, 0.3845, 0.378, 0.004, 2.0, 2.0),
    (0.3065, 0.3875, 0.381, 0.375, 0.0028, 2.0, 2.0),
    (0.308, 0.381, 0.3775, 0.3725, 0.0016, 2.0, 2.0),
]
C.LOWER = [
    (0.226, 0.384, 0.378, 0.3705, 0.0088, 2.2, 2.2),
    (0.25, 0.383, 0.3775, 0.371, 0.0072, 2.2, 2.2),
    (0.272, 0.382, 0.3765, 0.3705, 0.006, 2.1, 2.1),
    (0.286, 0.3815, 0.376, 0.3682, 0.0054, 2.0, 2.0),
    (0.296, 0.381, 0.3765, 0.3715, 0.0045, 2.0, 2.0),
    (0.303, 0.3795, 0.377, 0.3745, 0.0031, 2.0, 2.0),
]
C.TOMIUM = [(0.226, 0.384), (0.25, 0.383), (0.275, 0.3825), (0.29, 0.382), (0.3, 0.3805), (0.305, 0.378), (0.308, 0.3735)]
C.CERE_Z = -1.0
C.NOSTRIL = V(0.0066, 0.3965, 0.25)
C.MOUTH = V(0.0, 0.3795, 0.3)
C.brow = lambda P: np.full(len(P), 1.0, F)
C.EYE_C = V(0.029, 0.402, 0.226)
C.EYE_R = 0.0072
C.LID_R = 0.0058
C.EYE_DIR = nrm([0.7, 0.08, 0.7])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
TOES = [dict(a=-32, len=0.056, r=0.0046, r1=0.0028, claw=0.009, clawR=0.0022, clawDrop=0.3, n=3),
        dict(a=0, len=0.066, r=0.0048, r1=0.003, claw=0.01, clawR=0.0024, clawDrop=0.3, n=4),
        dict(a=32, len=0.056, r=0.0046, r1=0.0028, claw=0.009, clawR=0.0022, clawDrop=0.3, n=3),
        dict(a=180, len=0.012, r=0.0034, r1=0.0024, claw=0.005, clawR=0.0016, clawDrop=0.3, lift=0.004, n=1, hind=True)]
_trunk0 = C.trunk


def head(P):
    """a rounded head, smaller than the eagle's, the forehead sloping smoothly into the bill"""
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.396, 0.196), V(0.036, 0.04, 0.047))
    d = smin(d, ellipsoid(Q, V(0.011, 0.382, 0.212), V(0.031, 0.03, 0.04)), 0.012)
    d = smin(d, ellipsoid(Q, V(0, 0.399, 0.222), V(0.022, 0.024, 0.024)), 0.012)
    return d


def trunk(P):
    return _trunk0(P * V(1 / 0.9, 1, 1)) * 0.92


def drum(P):
    """short feathered thighs ending above the hock"""
    Q = mirror(P)
    return round_cone(Q, V(0.048, 0.205, 0.03), V(0.06, 0.13, 0.034), 0.04, 0.024)


def tarsus(P):
    """the bare pink tibia end and tarsus down to the foot"""
    Q = mirror(P)
    j = round_cone(Q, V(0.062, 0.135, 0.03), C.HMETA + V(0, 0.0, 0.004), 0.012, 0.0095)
    t = B.flat_cone(Q, C.HMETA + V(0, 0.0, 0.004), C.HPAW + V(0, 0.007, -0.001), 0.0082, 0.0074, 0.9, up=(1, 0, 0))
    pad = ellipsoid(Q, C.HPAW + V(0, -0.0005, 0.003), V(0.011, 0.007, 0.012))
    return smin(smin(j, t, 0.006), pad, 0.005)


def feet(P):
    """three front toes joined by webs, a tiny raised hind toe"""
    Q = mirror(P)
    tt, cl, _ = B.toes(Q, C.FOOT, [t for t in TOES if not t.get('hind')])
    ht, hc, _ = B.toes(Q, C.HPAW + V(0, 0.004, -0.003), [t for t in TOES if t.get('hind')], ground=0.003)
    wb = B.web(Q, C.FOOT, TOES, 0.002, reach=0.92, sag=0.2)
    return smin(np.minimum(tt, ht), wb, 0.0012), np.minimum(cl, hc)


C.head, C.trunk, C.drum, C.tarsus, C.feet = head, trunk, drum, tarsus, feet
C.HEAD_BOX = (V(-0.07, 0.33, 0.13), V(0.07, 0.445, 0.33))
C.BOUNDS = (V(-0.64, -0.001, -0.24), V(0.64, 0.46, 0.34))
C.PATCHES = [(V(0.0, 0.34, 0.18), V(0.05, 0.43, 0.322), 0.0008), C.PATCHES[1]]

# ---------- plumage (eagle units) ----------
K = {
    'white': hexc(0xF4F4F1), 'whiteSh': hexc(0xD9DBDA), 'gray': hexc(0xA6B3BE), 'grayHi': hexc(0xB8C3CC), 'grayDk': hexc(0x8794A0),
    'bill': hexc(0xF2C63A), 'billHi': hexc(0xF8DC78), 'billTip': hexc(0xF0DFA0), 'red': hexc(0xD8301E), 'ring': hexc(0xE8602E),
    'leg': hexc(0xE4ACA2), 'legDk': hexc(0xC88C84), 'claw': hexc(0x4A3E3C),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 30, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.001, 0.005, np.abs(x)) * pl['cov']
    # white, softly shaded where the feathers overlap
    col = mix(np.tile(K['white'], (n, 1)), K['whiteSh'], sstep(0.35 * cfa, 1.2 * cfa, -pl['a']) * 0.25 * mid + sstep(-0.2, -0.8, Nm[:, 1]) * 0.22)
    # the pale gray mantle and folded wings (from the base of the neck back)
    back = sstep(-0.1, 0.3, Nm[:, 1]) * sstep(0.17, 0.11, z + 0.4 * sstep(0.31, 0.28, y)) * R['trunk']
    back = np.maximum(back, R['arm'])
    gcol = mix(np.tile(K['gray'], (n, 1)), K['grayHi'], (fid - 0.5) * 0.3)
    gcol = mix(gcol, K['grayDk'], sstep(0.45 * cfa, 1.4 * cfa, -pl['a']) * 0.3 * mid)
    col = mix(col, gcol, back)
    col *= (0.96 + 0.08 * n1)[:, None]
    # the yellow bill, a red spot on the lower bill at the gonys angle, a paler tip
    bl = R['bill']
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billHi'], sstep(0.2, 0.9, Nm[:, 1]) * 0.3)
    bcol = mix(bcol, K['billTip'], sstep(0.3, 0.306, z) * 0.5)
    spot = sstep(0.0085, 0.005, np.hypot(z - 0.289, (y - 0.372) * 1.4)) * sstep(0.3805, 0.377, y)
    bcol = mix(bcol, K['red'], spot)
    col = mix(col, bcol, bl)
    # the orange-red ring round the eye
    de = np.linalg.norm(Pm - C.EYE_C, axis=1)
    col = mix(col, K['ring'], R['lids'] * sstep(C.EYE_R + 0.0024, C.EYE_R + 0.0012, de) * 0.9)
    # pink legs and webbed feet, dark claws
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, nrm([0, -1, 0.15]), 0.0035, 43)[1]
    rh, rg = B.reticulate(Pm, 0.0016, 44)
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.3 + rg * 0.3), lg)
    col = mix(col, K['claw'], R['claws'])
    rough = 0.66 + 0.06 * (n1 - 0.5)
    rough = np.where(bl > 0.5, 0.34, rough)
    rough = np.where(lg > 0.5, 0.52, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


KB = {'down': hexc(0x9A9282), 'downLt': hexc(0xC4BCAC), 'blotch': hexc(0x3E3A34), 'bill': hexc(0x2E2A28), 'tip': hexc(0xC8B8A0), 'foot': hexc(0x8A7C78), 'claw': hexc(0x3A3432)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    z = Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0028, 81)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downLt'], tip * 0.35 + sstep(-0.2, -0.8, Nm[:, 1]) * 0.45)
    # dark blotches all over, bolder on the head and back
    f1, _ = worley(Pm / 0.012, 91)
    blot = sstep(0.32, 0.18, f1) * (0.55 + 0.45 * sstep(-0.2, 0.5, Nm[:, 1]))
    col = mix(col, KB['blotch'], blot * 0.8 * np.clip(R['trunk'] + R['neck'] + R['head'] + R['arm'], 0, 1))
    col *= (0.84 + 0.26 * dn)[:, None]
    bl = R['bill']
    col = mix(col, mix(np.tile(KB['bill'], (n, 1)), KB['tip'], sstep(0.295, 0.305, z)), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['foot'], lg)
    col = mix(col, KB['claw'], R['claws'])
    col = mix(col, KB['down'] * 0.7, R['lids'] * 0.7)
    rough = np.where(bl + lg > 0.5, 0.45, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xEEE4A6, 'irisR': 0.9, 'pupilR': 0.32, 'rim': 0xA89650, 'lidCol': 0xE8602E, 'babyIris': 0x2A2018, 'babyLidCol': 0x7A7266})
    m.update({'flat': 0xD8DCDE, 'rim': [0.1, 0.1, 0.1]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0xE8602E}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 tail, 6 tail coverts, 7 coverts) ----------
def _cells():
    F_ = B.FeatherCell
    gr, grD, bk, wh, whS = hexc(0xA6B3BE), hexc(0x8C99A5), hexc(0x18181A), hexc(0xF4F4F1), hexc(0xDCDEDE)

    def prim(s, t, side):
        # gray at the base, black out to the tip, a white spot (the "mirror") near the tip and a small white tip
        c = mix(np.tile(gr, (len(s), 1)), bk, sstep(0.4, 0.55, t + 0.1 * s))
        c = mix(c, wh, sstep(0.05, 0.02, np.hypot(t - 0.86, s * 0.08)) * 1.0)
        return mix(c, wh, sstep(0.965, 0.99, t))

    def gray(tipw):
        def fn(s, t, side):
            c = mix(np.tile(gr, (len(s), 1)), grD, sstep(0.0, 0.7, -s) * 0.2)
            return mix(c, wh, sstep(1 - tipw, 1 - tipw * 0.6, t)) if tipw else c
        return fn

    def white(s, t, side):
        return mix(np.tile(wh, (len(s), 1)), whS, sstep(0.6, 1.0, np.abs(s)) * 0.3)

    return [F_('flight', prim, w=0.55, outer=0.55, tip=0.45, shaft=hexc(0x2A2A2E)),
            F_('round', gray(0.12), w=0.74, outer=0.8, tip=0.55, shaft=hexc(0x8A96A0)),
            F_('round', gray(0), w=0.8, outer=0.85, tip=0.8, shaft=hexc(0x8A96A0)),
            F_('round', gray(0), w=0.8, outer=0.9, tip=1.1, shaft=hexc(0x8A96A0)),
            F_('round', gray(0.2), w=0.76, outer=0.85, tip=0.7, shaft=hexc(0x8A96A0)),
            F_('round', white, w=0.72, outer=0.9, tip=0.7, shaft=hexc(0xD0D2D2)),
            F_('round', white, w=0.78, outer=0.9, tip=0.9, shaft=hexc(0xD0D2D2)),
            F_('round', gray(0), w=0.8, outer=0.9, tip=0.8, shaft=hexc(0x8A96A0))]


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x9A9282), hexc(0x6E675C)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
