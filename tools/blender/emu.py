# round 20: emu, on the ostrich's skeleton at 0.74 of its size (refit.py: ostrich.py runs in a private copy, C; the
# shapes and paints here are in the ostrich's units, the game's SPEC.emu uses the same number). Its own: a rounded body
# highest at the rump, a coat of long shaggy feathers parted along the back and hanging straight down over the sides
# and the thighs in loose tufts (vertical streaks and a ragged lower edge in the sculpt; every plumage feather long,
# narrow and pointed, dark at its tip), a thicker neck shaggy with sparse dark feathers low down, a dark-feathered
# crown, a short broad dark bill a little curved at the tip, strong legs with big scutes and three forward toes, no
# wing to see (the tiny wings are hidden in the coat; the game gives it no feather blades at all). Gray-brown, every
# feather pale at its base and dark brown to black at its tip; the bare skin of the face and the upper neck blue-gray;
# gray legs and a dark bill. The chick: cream with dark brown stripes along its body and neck. Boys and girls alike.
# Make it with: VOXEL=0.005 TRIS=6200 TEX=1024 BLENDER_PY=... python3 tools/blender/make.py emu sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, sweep, fbm, vnoise, worley, length
import bird as B
from bird import local, local_n, mirror, groove, hexc, mix
import refit

ID = 'emu'
KS = 0.74
_M = sys.modules[__name__]
C = refit.load('ostrich', ID + '_base')

# ---------- shape (ostrich units) ----------
C.BOUNDS = (V(-0.46, -0.002, -0.84), V(0.46, 2.37, 0.66))
C.PATCHES = [(V(0.0, 2.2, 0.36), V(0.07, 2.36, 0.62), 0.0016), (V(0.0, -0.002, -0.06), V(0.26, 0.09, 0.3), 0.0018)]
C.MOUTH = V(0, 2.244, 0.586)
C.TOES = [dict(a=-26, len=0.125, r=0.023, r1=0.016, claw=0.03, clawR=0.011, clawDrop=0.25, n=4), dict(a=0, len=0.155, r=0.027, r1=0.019, claw=0.034, clawR=0.012, clawDrop=0.25, n=4),
          dict(a=26, len=0.125, r=0.023, r1=0.016, claw=0.03, clawR=0.011, clawDrop=0.25, n=4)]
TRUNK = [
    (-0.66, 1.36, 1.3, 1.2, 0.04, 2.0, 2.0),
    (-0.58, 1.47, 1.26, 1.0, 0.16, 2.0, 2.4),
    (-0.44, 1.53, 1.22, 0.86, 0.27, 2.1, 3.4),
    (-0.26, 1.545, 1.2, 0.74, 0.31, 2.2, 4.4),
    (-0.06, 1.525, 1.2, 0.74, 0.32, 2.3, 4.4),
    (0.12, 1.47, 1.22, 0.84, 0.29, 2.2, 3.4),
    (0.26, 1.41, 1.25, 0.96, 0.2, 2.1, 2.4),
    (0.36, 1.36, 1.27, 1.1, 0.11, 2.0, 2.0),
    (0.41, 1.32, 1.28, 1.22, 0.03, 2.0, 2.0),
]
NECK_KEYS = [
    (1.2, 0.28, 0.15, 0.15, 0.145, 2.0, 2.0),
    (1.32, 0.35, 0.11, 0.11, 0.105, 2.0, 2.0),
    (1.47, 0.39, 0.085, 0.085, 0.08, 2.0, 2.0),
    (1.66, 0.405, 0.085, 0.085, 0.08, 2.0, 2.0),
    (1.9, 0.418, 0.074, 0.074, 0.07, 2.0, 2.0),
    (2.1, 0.428, 0.064, 0.064, 0.06, 2.0, 2.0),
    (2.24, 0.432, 0.052, 0.052, 0.05, 2.0, 2.0),
    (2.29, 0.44, 0.042, 0.042, 0.041, 2.0, 2.0),
]
BILL = [
    (0.5, 2.286, 2.267, 2.246, 0.029, 2.4, 2.2),
    (0.527, 2.281, 2.264, 2.248, 0.028, 2.6, 2.3),
    (0.552, 2.272, 2.259, 2.247, 0.024, 2.8, 2.4),
    (0.572, 2.262, 2.253, 2.244, 0.017, 2.6, 2.3),
    (0.586, 2.25, 2.245, 2.24, 0.008, 2.2, 2.2),
]


def _strands(Q, fx=15.0, seed=91):
    """vertical streaks: noise that changes fast round the body and slowly up and down"""
    return fbm(Q * V(fx, 2.2, fx), 3, seed)


def trunk(P):
    """the rounded body, highest at the rump, its shaggy coat hanging straight down the sides to a ragged edge"""
    Q = mirror(P)
    y = Q[:, 1]
    # (a longer body than the ostrich's for its height: the loft stretched 1.14 times along it about z -0.1)
    d = loft(Q * V(1, 1, 1 / 1.14) + V(0, 0, -0.1 + 0.1 / 1.14), TRUNK)
    hang = sstep(1.3, 1.0, y)
    d = d - (0.04 * (_strands(Q) - 0.5) + 0.006 * (fbm(Q * 30, 2, 92) - 0.5)) * (0.3 + 0.7 * hang)
    # the ragged lower edge: tufts hang down further here and there
    Qh = Q * V(1, 0, 1)
    hem = 0.72 + 0.12 * sstep(0.35, 0.75, fbm(Qh * 9, 2, 93)) + 0.06 * sstep(0.4, 0.8, vnoise(Qh * 30, 94))
    d = smax(d, hem - y, 0.015)
    # the parting along the back: a shallow groove where the feathers fall to each side
    return d + 0.008 * sstep(0.03, 0.0, np.abs(Q[:, 0])) * sstep(1.38, 1.46, y)


def neck(P):
    Q = mirror(P)
    y = Q[:, 1]
    d = sweep(Q, NECK_KEYS, n=120)
    # sparse dark feathers, shaggy low on the neck, thinning out up it
    return d - 0.014 * (_strands(Q, 24, 95) - 0.5) * sstep(2.2, 1.9, y)


def head(P):
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 2.29, 0.46), V(0.049, 0.044, 0.07))
    d = smax(d, Q[:, 1] - 2.325, 0.022)
    d = smin(d, ellipsoid(Q, V(0, 2.26, 0.488), V(0.037, 0.03, 0.045)), 0.02)
    return d - 0.004 * (fbm(Q * 90, 2, 96) - 0.5) * sstep(2.29, 2.31, Q[:, 1])


def bill(P):
    Q = mirror(P)
    z = Q[:, 2]
    d = loft(Q, BILL)
    yt = 2.264 - 0.12 * (z - 0.5) - 0.8 * np.maximum(0, z - 0.55) ** 2
    d = d + groove(Q[:, 1] - yt, 0.0012, 0.0012) * sstep(0.5, 0.51, z)
    nq = np.sqrt(((z - 0.53) / 0.012) ** 2 + ((np.abs(Q[:, 0]) - 0.012) / 0.0045) ** 2)
    return d + 0.003 * sstep(1.0, 0.4, nq) * sstep(2.27, 2.278, Q[:, 1])


def drum(P):
    """the strong thigh, mostly hidden in the coat, and the shin down to the ankle"""
    Q = mirror(P)
    th = round_cone(Q, V(0.12, 1.06, 0.0), C.SHIN + V(0, -0.01, -0.01), 0.1, 0.075)
    sh = round_cone(Q, C.SHIN + V(0, -0.04, -0.02), C.HMETA + V(0, 0.03, 0.0), 0.07, 0.036)
    return smin(th, sh, 0.05)


C.trunk, C.neck, C.head, C.bill, C.drum = trunk, neck, head, bill, drum
C.arm = lambda P: np.full(len(P), 1.0, F)
C.NECK_KEYS, C.BILL = NECK_KEYS, BILL
C.TRUNK_BOX = (V(-0.44, 0.66, -0.84), V(0.44, 1.62, 0.56))


def uv_regions(P):
    return C.uv_regions(_fw(P))


def uv_weight(P):
    return C.uv_weight(_fw(P))


UV_AVERAGE = True
lowpoly_fix = C.lowpoly_fix   # (the ostrich's: game-mesh vertices that strayed from the sculpt go back onto it)


# ---------- skinning ----------
def fix_weights(W, wpos, names, G, weld):
    return B.part_weights(W, wpos, names, C.parts(wpos.astype(F)), C.WCFG)


C.fix_weights = fix_weights


def _keep(P):
    Pm = mirror(P)
    R = C._own(C.parts(P))
    de = np.linalg.norm(Pm - C.EYE_C, axis=1)
    ball = sstep(C.EYE_R * 0.97, C.EYE_R * 0.8, de)
    k = 0.45 * R['trunk'] + 0.6 * R['neck'] + 0.8 * R['head'] + 0.8 * R['bill'] + 0.85 * R['lids']
    k += 0.56 * R['drum'] + 0.66 * R['tarsus'] + 0.76 * (R['toes'] + R['claws'])
    rim = sstep(C.EYE_R + 0.012, C.EYE_R + 0.003, de) * sstep(C.EYE_R * 0.9, C.EYE_R * 1.0, de) * 0.85
    return np.maximum(k, rim) * (1 - ball)


C.keep = _keep


# ---------- plumage (ostrich units) ----------
def _flow(P, N, R, wing=False):
    """the coat hangs: straight down the sides, out and down from the parting on the back, back and down on the neck"""
    fl = np.zeros((len(P), 3), F)
    top = sstep(0.4, 0.9, N[:, 1])
    fl[:, 0] = 0.8 * top
    fl[:, 1] = -1.0 + 0.5 * top
    fl[:, 2] = -0.25
    nk = R['neck']
    fl[:, 1] = fl[:, 1] * (1 - nk) - nk
    fl[:, 2] = fl[:, 2] * (1 - nk) - 0.3 * nk
    fl[:, 0] *= (1 - nk)
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    fl[:, 1] = fl[:, 1] * (1 - hd) - 0.2 * hd
    fl[:, 2] = fl[:, 2] * (1 - hd) - hd
    dr = R['drum']
    fl[:, 1] = fl[:, 1] * (1 - dr) - dr
    return fl / np.maximum(np.linalg.norm(fl, axis=1, keepdims=True), 1e-9)


def _size(P, N, R):
    s = np.full(len(P), 0.05, F)
    s = s * (1 - R['neck']) + R['neck'] * np.interp(P[:, 1], [1.2, 1.6, 2.2], [0.04, 0.026, 0.014]).astype(F)
    hd = R['head'] + R['lids']
    return s * (1 - hd) + hd * 0.012


def _fshape(P):
    """hair-like feathers: long, narrow and pointed"""
    n = len(P)
    return np.full(n, 0.35, F), np.full(n, 0.12, F), np.full(n, 2.8, F)


C._flow, C._size, C._fshape = _flow, _size, _fshape
K = {
    'base': hexc(0x968670), 'mid': hexc(0x6A5A46), 'tip': hexc(0x2A2018), 'tipHi': hexc(0x3E3226), 'blue': hexc(0x5A6E8A),
    'blueDk': hexc(0x44566E), 'head': hexc(0x26201A), 'bill': hexc(0x2A2624), 'billHi': hexc(0x3E3834), 'leg': hexc(0x46403A),
    'legDk': hexc(0x2A2622), 'claw': hexc(0x2A2420), 'lid': hexc(0x3A3A40),
}


def _bare(Pm, R):
    """the bare blue skin: the throat and the upper neck's sides, the face round the eye"""
    y, z = Pm[:, 1], Pm[:, 2]
    nz = 0.03 * (fbm(Pm * 30, 2, 97) - 0.5)
    nk = np.clip(R['neck'], 0, 1) * sstep(1.98, 2.12, y + nz) * sstep(0.4, 0.7, fbm(Pm * V(40, 10, 40), 2, 100))
    face = np.clip(R['head'] + R['lids'], 0, 1) * sstep(2.31, 2.29, y + nz * 0.3) * sstep(0.44, 0.47, z)
    return np.clip(nk + face, 0, 1)


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 8, 3, 51)
    cfa = np.maximum(pl['c'], 1e-4)
    a, cov, fid = pl['a'], pl['cov'], pl['id']
    # each feather pale at its base and dark at its tip; some feathers lighter, some darker
    along = sat(-a / (1.6 * cfa))
    col = mix(np.tile(K['tip'], (n, 1)), K['mid'], sstep(0.0, 0.35, along) * cov + (1 - cov) * 0.5)
    col = mix(col, K['base'], sstep(0.35, 0.8, along) * cov * 0.8)
    col = mix(col, K['tipHi'], sstep(0.6, 0.9, fid) * 0.4)
    col = mix(col, col * 0.7, sstep(0.0, 0.3, fid) * 0.4)
    # long locks: darker and lighter streaks that run down the coat
    lk = _strands(Pm, 15.0, 91)
    col *= ((0.92 + 0.16 * n1) * (0.75 + 0.5 * lk))[:, None]
    # the neck darker (sparse dark feathers over blue skin), the head dark
    nk = np.clip(R['neck'], 0, 1)
    ncol = mix(np.tile(K['tip'], (n, 1)), K['mid'], sstep(0.45, 0.8, fbm(Pm * V(70, 12, 70), 2, 98)) * 0.6)
    col = mix(col, ncol, nk * sstep(1.25, 1.35, y))
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    col = mix(col, K['head'], hd)
    bare = _bare(Pm, R)
    col = mix(col, mix(np.tile(K['blue'], (n, 1)), K['blueDk'], sstep(0.3, 0.8, fbm(Pm * 150, 2, 99)) * 0.5), bare * 0.85)
    bl = R['bill']
    col = mix(col, mix(np.tile(K['bill'], (n, 1)), K['billHi'], sstep(0.3, 0.9, Nm[:, 1]) * 0.3), bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['drum'] * sstep(0.95, 0.85, y), 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.028, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.5), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.7)
    rough = 0.85 + 0.06 * (n1 - 0.5)
    rough = np.where(bare > 0.5, 0.6, rough)
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.6, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def detail(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    body = np.clip(R['trunk'] + R['neck'] * sstep(1.9, 1.6, Pm[:, 1]) + R['head'], 0, 1)
    h = B.feather_height(pl, 0.09) * body
    # the split shaft of every feather: a groove down its middle
    h -= 0.0004 * sstep(0.12, 0.0, np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)) * pl['cov'] * body
    bare = _bare(Pm, R)
    f1, _ = worley(Pm / 0.004, 62)
    h += 0.0002 * sstep(0.35, 0.1, f1) * bare
    return h + C._leg_h(P, c, R)


KB = {'cream': hexc(0xD6C6A2), 'pale': hexc(0xE4D8BC), 'dark': hexc(0x34261A), 'leg': hexc(0xA49888), 'bill': hexc(0x7A6E62)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, C._flow(Pm, Nm, R), Nm, 0.006, 73)
    col = mix(np.tile(KB['cream'], (n, 1)), KB['pale'], sstep(-0.2, -0.8, Nm[:, 1]) * 0.6)
    # dark brown stripes along the body and down the neck (lengthwise), spots on the head
    ang = np.arctan2(x, y - 1.15)
    st = sstep(0.45, 0.75, np.cos(ang * 15.0 + 0.6 * fbm(Pm * 5, 2, 81)) * 0.5 + 0.5) * np.clip(R['trunk'], 0, 1)
    st = st + sstep(0.5, 0.8, np.cos(np.arctan2(x, z - 0.38) * 6.0) * 0.5 + 0.5) * np.clip(R['neck'], 0, 1)
    col = mix(col, KB['dark'], np.clip(st, 0, 1) * 0.85)
    sp = sstep(0.5, 0.75, fbm(Pm * 70, 2, 82)) * np.clip(R['head'], 0, 1)
    col = mix(col, KB['dark'], sp * 0.8)
    col *= (0.78 + 0.32 * dn + 0.1 * tip)[:, None]
    col = mix(col, KB['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'] + R['claws'] + R['drum'] * sstep(1.0, 0.95, y), 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['dark'], R['lids'] * 0.5)
    rough = np.where(R['bill'] + lg > 0.5, 0.6, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def _baby_body(Q):
    d = ellipsoid(Q, V(0, 1.2, -0.06), V(0.28, 0.3, 0.44))
    return smin(d, sweep(Q, NECK_KEYS, n=120), 0.08)


C.paint, C.detail, C.paint_baby, C._baby_body = paint, detail, paint_baby, _baby_body
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x8A3A1E, 'irisR': 0.86, 'pupilR': 0.4, 'rim': 0x2A1008, 'babyIris': 0x3A2014})
    m.update({'flat': 0x5E5040})
    return m


C.meta = meta
if hasattr(C, 'FEATHER_ATLAS'):
    del C.FEATHER_ATLAS
refit.api(globals(), C, KS)
