# round 20: pileated woodpecker (the boy), on the chickadee's bird body 3.3 times as big with the legs 8 mm (chickadee
# units) shorter (refit.py: chickadee.py runs in a private copy, C; the shapes and paints here are in the chickadee's
# units, the game's SPEC.woodpecker uses the same numbers through songBird). Its own shape: a slimmer body, a long thin
# neck, a small long head carried forward, a tall pointed crest swept back off the crown, a long straight chisel bill
# (narrow, flat sided), small eyes, short legs with two toes forward and two back. Black, a flaming red crest from the
# forehead, a thin white stripe over the eye, a black line through it, a broad white stripe from the bill under the eye
# and down the side of the neck, a red moustache below it, a white chin, a dark gray bill (paler below), a pale yellow
# eye, gray legs. Feather atlas: black flight feathers with white bases (the white flash in flight), black coverts, stiff
# pointed black tail feathers. The chick: dark sooty down with a short crest, a pale bill. The girl is woodpeckerf.py.
# Make it with: VOXEL=0.002 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py woodpecker
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'woodpecker'
KS = 3.3
DROP = 0.008
_M = sys.modules[__name__]
C = refit.load('chickadee', ID + '_base')

# ---------- shape (chickadee units) ----------
C.EYE_C = V(0.0063, 0.0796, 0.0476)
C.EYE_R = 0.0015
C.LID_R = 0.0012
C.EYE_DIR = nrm([0.95, 0.1, 0.3])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.EYE_BOX = (V(-0.012, 0.075, 0.042), V(0.012, 0.084, 0.052))
C.MOUTH = V(0.0, 0.0774, 0.0697)
C.GAPE = V(0.0027, 0.0773, 0.0536)
C.TOES = [dict(a=-14, len=0.0094, r=0.00095, r1=0.00062, claw=0.0042, clawR=0.00055, clawDrop=0.36, n=3),
          dict(a=16, len=0.0102, r=0.001, r1=0.00065, claw=0.0044, clawR=0.00056, clawDrop=0.36, n=3),
          dict(a=158, len=0.0086, r=0.00095, r1=0.0006, claw=0.0042, clawR=0.00055, clawDrop=0.36, lift=0.0005, n=3),
          dict(a=-162, len=0.0068, r=0.0009, r1=0.0006, claw=0.0036, clawR=0.0005, clawDrop=0.34, lift=0.0005, n=2)]
UPPER = ([V(0, 0.0787, 0.0522), V(0, 0.0785, 0.057), V(0, 0.0781, 0.0615), V(0, 0.0777, 0.066), V(0, 0.0774, 0.0697)],
         [0.0027, 0.0022, 0.0016, 0.0011, 0.0005])
LOWER = ([V(0, 0.0765, 0.0526), V(0, 0.0767, 0.058), V(0, 0.0769, 0.063), V(0, 0.0772, 0.0676)], [0.002, 0.0016, 0.0011, 0.0005])
HEAD_C, HEAD_R = V(0, 0.0786, 0.0455), V(0.0071, 0.0082, 0.0098)
CREST = ([V(0, 0.0848, 0.0515), V(0, 0.0884, 0.0458), V(0, 0.0906, 0.0392), V(0, 0.0914, 0.0326), V(0, 0.0905, 0.0268)],
         [0.0042, 0.0054, 0.0049, 0.0033, 0.0012])
_trunk0, _neck0 = C.trunk, C.neck


def beak(P):
    """a long straight chisel bill: narrow and flat sided, the upper mandible ending in a square chisel tip"""
    Q = mirror(P)
    S = V(1 / 0.74, 1, 1)
    up = chain(Q * S, [p * S for p in UPPER[0]], UPPER[1], 0.0005) * 0.74
    lo = chain(Q * S, [p * S for p in LOWER[0]], LOWER[1], 0.0005) * 0.74
    d = smin(up, lo, 0.0004)
    y, z = Q[:, 1], Q[:, 2]
    # the cutting edge, and a ridge down each side of the upper mandible
    d = d + groove(y - 0.0773 + 0.012 * (z - 0.053), 0.00012, 0.0002) * sstep(0.0535, 0.0555, z) * sstep(0.0685, 0.067, z)
    return d


def head(P):
    """a small, long head carried forward on the neck, a flat forehead into the bill, and the tall crest swept back
    from the crown to a point behind the head (flattened from side to side)"""
    Q = mirror(P)
    d = ellipsoid(Q, HEAD_C, HEAD_R)
    d = smin(d, ellipsoid(Q, V(0.0, 0.0778, 0.0512), V(0.0052, 0.0052, 0.0052)), 0.003)
    S = V(1 / 0.7, 1, 1)
    cr = chain(Q * S, [p * S for p in CREST[0]], CREST[1], 0.0015) * 0.7
    return smin(d, cr, 0.003)


def neck(P):
    """a long thin neck from the shoulders up and forward to the head"""
    Q = mirror(P)
    return chain(Q, [V(0, 0.052, 0.019), V(0, 0.0625, 0.0295), V(0, 0.0715, 0.0375), V(0, 0.0772, 0.0425)], [0.0135, 0.0098, 0.0078, 0.0071], 0.004)


def trunk(P):
    """a slimmer, longer body"""
    return _trunk0(P * V(1 / 0.78, 1 / 0.97, 1 / 1.04)) * 0.78


C.beak, C.head, C.neck, C.trunk = beak, head, neck, trunk
C.HEAD_BOX = (V(-0.016, 0.066, 0.018), V(0.016, 0.098, 0.075))
C.NECK_BOX = (V(-0.02, 0.03, 0.0), V(0.02, 0.088, 0.054))
C.BOUNDS = (V(-0.085, -0.0005, -0.048), V(0.085, 0.098, 0.075))
C.PATCHES = [(V(0.0, 0.0735, 0.043), V(0.0105, 0.0835, 0.0715), 0.00013), C.PATCHES[1]]     # bill and eye; feet

# ---------- plumage (chickadee units) ----------
K = {
    'black': hexc(0x17151A), 'blackHi': hexc(0x26242A), 'brown': hexc(0x221E1E), 'white': hexc(0xF0EEE6), 'whiteSh': hexc(0xD4D0C8),
    'red': hexc(0xD4161C), 'redHi': hexc(0xE8302A), 'redDk': hexc(0xAE1018),
    'bill': hexc(0x4A4A50), 'billLo': hexc(0x8A8A8E), 'leg': hexc(0x5E5E64), 'legHi': hexc(0x76767C), 'claw': hexc(0x26262A), 'lid': hexc(0x2A2A2E),
}


def zones(Pm, Nm, R):
    """the head marks (chickadee units, mirrored points): the red crest and crown, the white stripe over the eye, the
    black line through it, the broad white face and neck stripe, the moustache below it, the white chin"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.0004 * (fbm(Pm * 1300, 2, 51) - 0.5)
    hd = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1)
    ey, ez = C.EYE_C[1], C.EYE_C[2]
    # the crown and crest: above a line over the eye, from the forehead back to the crest's tip
    yc = np.interp(z, [0.026, 0.034, 0.042, 0.048, 0.054], [0.0868, 0.0846, 0.0826, 0.0824, 0.0812]).astype(F)
    crown = sstep(yc - 0.0004, yc + 0.0004, y + nz) * hd
    side = sstep(0.0018, 0.0034, x)
    # the white stripe over the eye: from just behind the eye back to the crest's base
    ys = ey + 0.0021 + 0.06 * (ez - z)
    sup = sstep(0.0008, 0.0003, np.abs(y - ys + nz)) * sstep(ez + 0.0004, ez - 0.0014, z) * sstep(ez - 0.0115, ez - 0.0085, z) * side * hd
    # the broad white stripe: from the base of the bill, under the eye, back and down the side of the neck
    yw = np.interp(z, [0.012, 0.02, 0.028, 0.036, 0.043, 0.049, 0.0545], [0.054, 0.0588, 0.064, 0.0702, 0.0748, 0.0768, 0.0775]).astype(F)
    wst = sstep(0.0016, 0.0009, np.abs(y - yw + nz)) * sstep(0.0555, 0.0538, z) * side * hd
    # the moustache: a band under the white stripe, from the bill back about 1.3 cm (chickadee units)
    mou = sstep(0.0012, 0.0006, np.abs(y - (yw - 0.0026) + nz)) * sstep(0.0545, 0.0525, z) * sstep(0.0405, 0.0435, z) * side * hd
    # the white chin and throat: under the bill and down the front of the throat a little
    chin = sstep(0.0036, 0.0022, x) * sstep(0.0758, 0.0745, y + 0.15 * (0.052 - z)) * sstep(0.039, 0.045, z) * sstep(-0.3, 0.2, Nm[:, 2] - 0.6 * Nm[:, 1]) * hd
    return crown, sup, wst * (1 - crown), mou * (1 - wst), chin * (1 - mou)


def paint_with(P, N, c, KK, girl=False):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 300, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.0008, 0.003, np.abs(x))
    col = mix(np.tile(KK['black'], (n, 1)), KK['blackHi'], (fid - 0.5) * 0.4 + sstep(0.3, 0.9, Nm[:, 1]) * 0.25)
    col = mix(col, KK['brown'], sstep(-0.2, -0.8, Nm[:, 1]) * 0.4)
    col = mix(col, col * 0.8, sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * 0.4 * pl['cov'] * mid)
    crown, sup, wst, mou, chin = zones(Pm, Nm, R)
    # the red crest; in the girl the forehead is black (the red starts over the eye)
    rk = crown * (sstep(0.051, 0.047, z) if girl else 1.0)
    rcol = mix(np.tile(KK['red'], (n, 1)), KK['redHi'], (fid - 0.5) * 0.5 + sstep(0.4, 0.9, Nm[:, 1]) * 0.25)
    rcol = mix(rcol, KK['redDk'], sstep(0.4, 0.8, np.abs(Nm[:, 0])) * 0.3)
    col = mix(col, rcol, rk)
    wcol = mix(np.tile(KK['white'], (n, 1)), KK['whiteSh'], sstep(0.2, -0.6, Nm[:, 1]) * 0.5)
    col = mix(col, wcol, np.clip(sup + wst + chin, 0, 1))
    col = mix(col, KK['black'] if girl else rcol, mou)
    col *= (0.95 + 0.1 * n1)[:, None]
    bl = R['bill']
    bcol = mix(np.tile(KK['bill'], (n, 1)), KK['billLo'], sstep(0.0774, 0.0768, y) * 0.8)
    bcol = mix(bcol, KK['billLo'], sstep(0.064, 0.069, z) * 0.35)
    col = mix(col, bcol, bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(KK['leg'], (n, 1)), KK['legHi'], sstep(0.4, 0.9, fbm(Pm * 2400, 2, 34)) * 0.4), lg)
    col = mix(col, KK['claw'], R['claws'])
    col = mix(col, KK['lid'], R['lids'] * 0.9)
    rough = 0.64 + 0.06 * (n1 - 0.5) - 0.08 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.4, rough)
    rough = np.where(lg > 0.5, 0.55, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def paint(P, N, c):
    return paint_with(P, N, c, K)


# the chick: dark sooty down, a gray crest, a pale bill with the yellow gape
KB = {'down': hexc(0x2E2C30), 'downLt': hexc(0x4A484C), 'crest': hexc(0x6A3A38), 'bill': hexc(0xB0AAA0), 'gape': hexc(0xF2E070),
      'leg': hexc(0x8A8A8E), 'lid': hexc(0x3A383C)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0007, 82)
    crown, sup, wst, mou, chin = zones(Pm, Nm, R)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downLt'], sstep(-0.2, -0.8, Nm[:, 1]) * 0.5)
    col = mix(col, KB['crest'], crown * 0.7)
    col = mix(col, KB['downLt'] * 1.4, np.clip(wst + chin, 0, 1) * 0.5)
    col *= (0.84 + 0.26 * dn)[:, None]
    gape = sstep(0.0024, 0.0012, np.linalg.norm((Pm - C.GAPE) * V(0.8, 1.3, 1.0), axis=1))
    col = mix(col, KB['bill'], R['bill'])
    col = mix(col, KB['gape'], np.clip(gape * (R['bill'] + R['head']), 0, 1))
    lg = np.clip(R['tarsus'] + R['toes'] + R['claws'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['lid'], R['lids'] * 0.8)
    rough = np.where(R['bill'] + lg > 0.5, 0.5, 0.92)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xE2D8A8, 'irisR': 0.95, 'pupilR': 0.42, 'rim': 0x2A2620, 'babyIris': 0x2A2420})
    m['flat'] = 0x1E1C22
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x2A2A2E}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 tail, 6 and 7 coverts) ----------
def cells(pal):
    F_ = B.FeatherCell
    bk, bkE, wh, sh = pal

    def prim(s, t, side):
        # black with a white base (the white flash at the base of the primaries in flight)
        c = mix(np.tile(bk, (len(s), 1)), wh, sstep(0.36, 0.2, t) * 0.95)
        return mix(c, bkE, sstep(0.55, 0.9, np.abs(s)) * 0.3 * sstep(0.4, 0.6, t))

    def sec(s, t, side):
        return mix(np.tile(bk, (len(s), 1)), wh, sstep(0.3, 0.14, t) * 0.9)

    def cov(s, t, side):
        return mix(np.tile(bk, (len(s), 1)), bkE, sstep(0.55, 1.0, np.abs(s)) * 0.35)

    def tail(s, t, side):
        # stiff, pointed, black (worn paler at the tips from propping on the bark)
        return mix(np.tile(bk, (len(s), 1)), bkE, sstep(0.8, 1.0, t) * 0.4)

    return [F_('flight', prim, w=0.62, outer=0.55, tip=0.45, shaft=sh),
            F_('round', sec, w=0.74, outer=0.85, tip=0.55, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=1.1, shaft=sh),
            F_('round', cov, w=0.76, outer=0.85, tip=0.7, shaft=sh),
            F_('flight', tail, w=0.5, outer=0.85, tip=0.12, shaft=sh),
            F_('round', cov, w=0.78, outer=0.9, tip=0.9, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=sh)]


def _cells():
    return cells((hexc(0x18161A), hexc(0x34303A), hexc(0xF0EEE6), hexc(0x0E0E10)))


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x3A383C), hexc(0x2A282C)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
C.PREVIEW = dict(C.PREVIEW)
_bx0 = C._baby_extra


def _baby_extra(Q, Nm, R):
    """the chick's gape flanges, and its crest only a short tuft: the crest pulled in toward the crown"""
    y, z = Q[:, 1], Q[:, 2]
    cr = sstep(0.0852, 0.0885, y + 0.25 * np.maximum(0, 0.044 - z)) * np.clip(R['head'], 0, 1)
    return _bx0(Q, Nm, R) + (V(0.0, 0.0835, 0.0445) - Q) * (0.55 * cr)[:, None]


C._baby_extra = _baby_extra


_fixw0 = C.fix_weights


def fix_weights(W, wpos, names, G, weld):
    """round 20: anything well out along the wing arm rides the wing bones (a few tip vertices fell to the hips and
    stuck out sideways when the wing folded, as in the cockatiel); wpos in chickadee units"""
    W = _fixw0(W, wpos, names, G, weld)
    Pm = np.asarray(wpos, F)
    bi = {n: i for i, n in enumerate(names)}
    x = np.abs(Pm[:, 0])
    far = (x > C.SH[0] + 0.012) & (np.abs(Pm[:, 1] - C.SH[1]) < 0.012)
    if far.any():
        ua = np.interp(x[far], [C.SH[0], C.EL[0], C.WR[0], C.WT[0] + 0.01], [0.0, 1.0, 2.0, 3.0]).astype(F)
        Wf = np.zeros((far.sum(), W.shape[1]), F)
        side = np.where(Pm[far, 0] >= 0, 'L', 'R')
        for nm, w in B.blend_chain(ua, ['wing', 'wfore', 'whand'], 0.12):
            for s in 'LR':
                m = side == s
                Wf[m, bi[nm + s]] += w[m]
        W[far] = Wf / np.maximum(Wf.sum(1, keepdims=True), 1e-9)
    return W


C.fix_weights = fix_weights
refit.api(globals(), C, KS, DROP)
