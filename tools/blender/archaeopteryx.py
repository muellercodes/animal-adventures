# round 20: Archaeopteryx, the "dinosaur bird", on the bald eagle's body at 0.5 of its size (refit.py: eagle.py runs in a
# private copy, C; the shapes and paints here are in the eagle's units, the game's SPEC.archaeopteryx uses the same k).
# Its own: a smaller, longer head with a long snout of skin-covered jaws (no beak) lined with small sharp teeth, a big
# amber eye, no brow; three clawed fingers sticking forward out of each wing's front edge at the wrist (part of the
# sculpted wing arm, so they fold with it); a long bony tail (skinned to the game's tail bone, where its feather pairs
# are blades); feathered legs down to the ankle and thin, scaly, reptile-like toes with sharp curved claws. Black and
# sooty dark gray feathers, dark gray scaly skin on the snout and feet, ivory teeth, dark horn claws. The chick: dark gray
# down, a short snout (the game's baby proportions) and a short tail (the game's baby tail).
# Make it with: VOXEL=0.0014 TRIS=6200 TEX=768 BLENDER_PY=... python3 tools/blender/make.py archaeopteryx sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import mirror, groove, hexc, mix, local
import refit

ID = 'archaeopteryx'
KS = 0.5
_M = sys.modules[__name__]
C = refit.load('eagle', ID + '_base')

# ---------- shape (eagle units) ----------
# the jaws: long and narrow, an upper and a lower loft meeting at the mouth line
C.UPPER = [(0.214, 0.409, 0.394, 0.381, 0.017, 2.2, 2.4), (0.235, 0.405, 0.392, 0.3815, 0.0135, 2.2, 2.4), (0.258, 0.4, 0.3895, 0.382, 0.0105, 2.1, 2.3),
           (0.28, 0.395, 0.387, 0.382, 0.0085, 2.0, 2.2), (0.298, 0.3905, 0.385, 0.382, 0.0068, 2.0, 2.0), (0.311, 0.3868, 0.3838, 0.3815, 0.0048, 2.0, 2.0),
           (0.318, 0.3842, 0.3828, 0.381, 0.0026, 2.0, 2.0)]
C.LOWER = [(0.216, 0.3815, 0.374, 0.364, 0.0145, 2.2, 2.2), (0.245, 0.3815, 0.3755, 0.368, 0.0108, 2.2, 2.2), (0.272, 0.3815, 0.377, 0.372, 0.008, 2.1, 2.1),
           (0.296, 0.3812, 0.378, 0.375, 0.006, 2.0, 2.0), (0.311, 0.381, 0.3795, 0.378, 0.0036, 2.0, 2.0)]
C.TOMIUM = [(0.214, 0.3815), (0.26, 0.3815), (0.3, 0.3812), (0.318, 0.381)]
C.CERE_Z = -1.0
C.NOSTRIL = V(0.0045, 0.3885, 0.304)
C.MOUTH = V(0.0, 0.381, 0.31)
C.brow = lambda P: np.full(len(P), 1.0, F)
C.EYE_C = V(0.0275, 0.4025, 0.2165)
C.EYE_R = 0.0094
C.LID_R = 0.0077
C.EYE_DIR = nrm([0.74, 0.08, 0.66])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.EYE_BOX = (V(-0.055, 0.385, 0.198), V(0.055, 0.42, 0.236))
C.TOES = [dict(a=-28, len=0.046, r=0.0052, r1=0.0034, claw=0.022, clawR=0.0034, clawDrop=0.38, n=3),
          dict(a=2, len=0.056, r=0.0054, r1=0.0036, claw=0.024, clawR=0.0036, clawDrop=0.38, n=4),
          dict(a=30, len=0.044, r=0.0052, r1=0.0034, claw=0.021, clawR=0.0034, clawDrop=0.38, n=3),
          dict(a=180, len=0.03, r=0.0052, r1=0.0036, claw=0.018, clawR=0.0032, clawDrop=0.36, lift=0.004, n=2)]
# the small sharp teeth along both jaws: (z, upper: 1 or lower: -1), each a short cone from the gum line
TEETH = [(z, 1) for z in np.linspace(0.228, 0.306, 8)] + [(z, -1) for z in np.linspace(0.234, 0.3, 7)]
# the three clawed fingers at each wing's front edge: (base, tip) along the hand, the claw past the tip
FINGERS = [(V(0.428, 0.306, 0.086), V(0.452, 0.304, 0.124)), (V(0.446, 0.306, 0.084), V(0.478, 0.302, 0.118)), (V(0.464, 0.306, 0.08), V(0.502, 0.3, 0.106))]
_shape0, _parts0, _trunk0, _arm0, _drum0 = C.shape, C.parts, C.trunk, C.arm, C.drum


def _hw(tab, z):
    return np.interp(z, [k[0] for k in tab], [k[4] for k in tab]).astype(F)


def head(P):
    """a smaller, longer head, the snout running on from the face"""
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.395, 0.196), V(0.034, 0.036, 0.05))
    d = smin(d, ellipsoid(Q, V(0.01, 0.385, 0.212), V(0.03, 0.028, 0.04)), 0.012)
    return smin(d, ellipsoid(Q, V(0, 0.396, 0.226), V(0.021, 0.022, 0.028)), 0.012)


def teeth(P):
    Q = mirror(P)
    d = np.full(len(P), 1.0, F)
    for z, s in TEETH:
        lw = float(_hw(C.LOWER, z))
        if s > 0:
            # the upper teeth hang just outside the lower jaw, past the mouth line
            hw = max(lw, 0.5 * float(_hw(C.UPPER, z))) + 0.0004
            a, b = V(hw, 0.3832, z), V(hw * 0.97, 0.3772, z + 0.0012)
        else:
            hw = lw * 0.85
            a, b = V(hw, 0.3785, z), V(hw * 0.97, 0.3838, z + 0.0012)
        d = np.minimum(d, round_cone(Q, a, b, 0.0018, 0.0004))
    return d


def beak(P):
    """the jaws (skin, no horn) with a nostril near the tip of the snout, and the teeth"""
    Q = mirror(P)
    d = smin(loft(Q, C.UPPER), loft(Q, C.LOWER), 0.0012)
    d = d + groove(Q[:, 1] - C._tom_y(Q[:, 2]), 0.0004, 0.0005) * sstep(0.22, 0.23, Q[:, 2])
    nd = length((Q - C.NOSTRIL) * V(1, 1.4, 0.7))
    d = d + 0.0012 * np.exp(-(nd / 0.0018) ** 2)
    return smin(d, teeth(P), 0.0006)


def fingers(Q):
    d = np.full(len(Q), 1.0, F)
    for a, b in FINGERS:
        ax = (b - a) / np.linalg.norm(b - a)
        c1 = b + ax * 0.008 + V(0, -0.003, 0)
        c2 = b + ax * 0.012 + V(0, -0.011, 0)
        f = round_cone(Q, a, b, 0.0042, 0.0032)
        cl = chain(Q, [b, c1, c2], [0.0032, 0.0022, 0.0005], 0.0012)
        d = np.minimum(d, smin(f, cl, 0.0015))
    return d


def arm(P):
    """the eagle's folded wing arm plus the three clawed fingers at the wrist (P is already mirrored)"""
    return smin(_arm0(P), fingers(P), 0.004)


def tail(P):
    """the long bony tail, tapering, from the rump to well past the body"""
    Q = mirror(P)
    return chain(Q, [V(0, 0.266, -0.18), V(0, 0.262, -0.3), V(0, 0.256, -0.45), V(0, 0.249, -0.6), V(0, 0.247, -0.625)], [0.02, 0.013, 0.0095, 0.006, 0.004], 0.01)


def drum(P):
    """the eagle's trousers, longer: feathered down to the ankle"""
    Q = mirror(P)
    return smin(_drum0(P), round_cone(Q, V(0.064, 0.08, 0.03), V(0.064, 0.045, 0.031), 0.014, 0.011), 0.008)


def trunk(P):
    return _trunk0(P * V(1 / 0.92, 1, 1)) * 0.95


def shape(P):
    return smin(_shape0(P), local(P, (-0.05, 0.22, -0.66), (0.05, 0.3, -0.16), tail), 0.012)


def parts(P):
    d = _parts0(P)
    d['trunk'] = smin(d['trunk'], local(P, (-0.05, 0.22, -0.66), (0.05, 0.3, -0.16), tail), 0.012)
    return d


C.head, C.beak, C.arm, C.drum, C.trunk, C.shape, C.parts = head, beak, arm, drum, trunk, shape, parts
C.ARM_BOX = (V(0.03, 0.27, 0.0), V(0.64, 0.335, 0.15))
C.HEAD_BOX = (V(-0.07, 0.33, 0.13), V(0.07, 0.445, 0.33))
C.BOUNDS = (V(-0.64, -0.001, -0.66), V(0.64, 0.46, 0.335))
C.PATCHES = [(V(0.0, 0.355, 0.17), V(0.05, 0.43, 0.326), 0.0008), C.PATCHES[1], (V(0.41, 0.285, 0.07), V(0.53, 0.315, 0.14), 0.0008)]


def _spine_u(P):
    """the eagle's spine weights, with the whole bony tail on the tail bone"""
    y, z = P[:, 1], P[:, 2]
    ut = 1.5 + np.clip((z + 0.17) / 0.05, -1.5, 0)
    un = np.interp(y, [0.25, 0.3, 0.37, 0.45], [1.5, 2.0, 3.0, 4.0]).astype(F)
    yn = y - 0.29 - 0.6 * np.maximum(0, 0.12 - z)
    k = sstep(0.0, 0.03, yn)
    return ut * (1 - k) + un * k


C.WCFG = dict(C.WCFG, spine_u=_spine_u)


def _bone_tips0(P, f=C.bone_tips):
    t = f(P)
    t['tail'] = V(0, 0.248, -0.62)
    return t


C.bone_tips = _bone_tips0

# ---------- plumage (eagle units) ----------
K = {
    'black': hexc(0x151517), 'blackHi': hexc(0x26272B), 'sooty': hexc(0x3A3B40), 'edge': hexc(0x45464C),
    'skin': hexc(0x2E2A28), 'skinHi': hexc(0x4A4440), 'lip': hexc(0x7A6A60), 'tooth': hexc(0xEAE2CC), 'claw': hexc(0x2A2420), 'clawTip': hexc(0x15110E),
    'foot': hexc(0x3E3C3A), 'footHi': hexc(0x5A5652), 'lid': hexc(0x2E2A28),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 30, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.001, 0.005, np.abs(x)) * pl['cov']
    # black, each feather a shade different, sooty gray edges, a little paler below
    col = mix(np.tile(K['black'], (n, 1)), K['blackHi'], (fid - 0.4) * 0.5 + sstep(-0.2, -0.8, Nm[:, 1]) * 0.35)
    col = mix(col, K['edge'], sstep(0.25 * cfa, 0.05 * cfa, -pl['a']) * 0.5 * mid)
    col = mix(col, K['sooty'], sstep(0.6, 0.85, fbm(Pm * 50, 2, 61)) * 0.25)
    col *= (0.93 + 0.14 * n1)[:, None]
    # the bony tail: scaly dark skin under its feathers
    tl = R['trunk'] * sstep(-0.22, -0.26, z)
    col = mix(col, K['skin'] * 0.8, tl * 0.6)
    # the snout: dark gray scaly skin, paler lips; ivory teeth
    bl = R['bill']
    f1, _ = worley(Pm / 0.0016, 71)
    bcol = mix(np.tile(K['skin'], (n, 1)), K['skinHi'], sstep(0.05, 0.35, f1) * 0.4)
    bcol = mix(bcol, K['lip'], sstep(0.0025, 0.0, np.abs(y - C._tom_y(z))) * 0.7)
    tt = teeth(P)
    bcol = mix(bcol, K['tooth'], sstep(0.0006, 0.0, tt))
    col = mix(col, bcol, bl)
    # bare scaly skin round the eye and on to the snout (more reptile than bird)
    de = np.linalg.norm(Pm - C.EYE_C, axis=1)
    face = np.clip(R['head'] + R['lids'], 0, 1) * np.maximum(sstep(0.017, 0.012, de), sstep(0.212, 0.222, z) * sstep(0.37, 0.378, y))
    col = mix(col, mix(np.tile(K['skin'], (n, 1)), K['skinHi'], sstep(0.05, 0.35, f1) * 0.35), face)
    col = mix(col, K['lid'], R['lids'] * sstep(C.EYE_R + 0.0024, C.EYE_R + 0.0008, de) * 0.8)
    # the fingers and their claws on the wing's front edge
    fg = sstep(0.0008, 0.0, fingers(Pm)) * R['arm']
    col = mix(col, mix(np.tile(K['skin'], (n, 1)), K['claw'], sstep(0.0, 0.01, z - 0.11)), fg)
    # thin scaly feet, sharp claws
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, nrm([0, -1, 0.15]), 0.003, 43)[1]
    rh, rg = B.reticulate(Pm, 0.0014, 44)
    col = mix(col, mix(np.tile(K['foot'], (n, 1)), K['footHi'], sc * 0.4 + rg * 0.3), lg)
    col = mix(col, K['clawTip'], R['claws'])
    rough = 0.62 + 0.06 * (n1 - 0.5) - 0.08 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.5, rough)
    rough = np.where(lg > 0.5, 0.55, rough)
    rough = np.where(R['claws'] > 0.5, 0.3, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


KB = {'down': hexc(0x3E3E42), 'downLt': hexc(0x55555A), 'skin': hexc(0x6A605C), 'tooth': hexc(0xE0D8C4), 'foot': hexc(0x5A5450), 'claw': hexc(0x2A2420)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0028, 81)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downLt'], tip * 0.4 + sstep(-0.2, -0.8, Nm[:, 1]) * 0.3)
    col *= (0.84 + 0.26 * dn)[:, None]
    bl = R['bill']
    col = mix(col, mix(np.tile(KB['skin'], (n, 1)), KB['tooth'], sstep(0.0006, 0.0, teeth(P))), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['foot'], lg)
    col = mix(col, KB['claw'], np.clip(R['claws'] + sstep(0.0008, 0.0, fingers(Pm)) * R['arm'], 0, 1))
    col = mix(col, KB['down'] * 0.7, R['lids'] * 0.7)
    rough = np.where(bl + lg > 0.5, 0.5, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xD08E2A, 'irisR': 0.9, 'pupilR': 0.4, 'rim': 0x5A3A10, 'lidCol': 0x2E2A28, 'babyIris': 0xB88030, 'babyLidCol': 0x3E3E42})
    m.update({'flat': 0x1E1E22, 'rim': [0.08, 0.08, 0.09]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x2E2A28}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 the tail's feather pairs, 6 tail coverts (unused), 7 coverts) ----------
def _cells():
    F_ = B.FeatherCell
    bk, bkH, so, sft = hexc(0x141416), hexc(0x24252A), hexc(0x3A3B40), hexc(0x0C0C0E)

    def dark(k):
        def fn(s, t, side):
            c = mix(np.tile(bk, (len(s), 1)), bkH, sstep(0.0, 0.7, np.abs(s)) * 0.4)
            return mix(c, so, sstep(0.75, 1.0, np.abs(s)) * k * sstep(0.2, 0.5, t))
        return fn

    return [F_('flight', dark(0.4), w=0.58, outer=0.42, tip=0.45, shaft=sft),
            F_('round', dark(0.5), w=0.74, outer=0.8, tip=0.55, shaft=sft),
            F_('round', dark(0.6), w=0.8, outer=0.85, tip=0.8, shaft=sft),
            F_('round', dark(0.6), w=0.8, outer=0.9, tip=1.1, shaft=sft),
            F_('round', dark(0.5), w=0.76, outer=0.85, tip=0.7, shaft=sft),
            F_('flight', dark(0.5), w=0.62, outer=0.6, tip=0.5, shaft=sft),
            F_('round', dark(0.5), w=0.76, outer=0.9, tip=0.9, shaft=sft),
            F_('round', dark(0.6), w=0.8, outer=0.9, tip=0.8, shaft=sft)]


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x46464A), hexc(0x323236)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
