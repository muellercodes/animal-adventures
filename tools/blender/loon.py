# round 20: common loon (summer plumage), on the mallard's body at 1.4 of its size (refit.py: duck.py runs in a private
# copy, C; the shapes and paints here are in the duck's units, the game's SPEC.loon uses the same k). Its own: a long
# straight black dagger bill (deep at the base, narrow across, no nail), a steep forehead and flatter crown, and the
# loon's colors: a glossy black head and neck (green on the head, purple on the neck), a short bar of white stripes on
# the throat and a broad necklace of white stripes on each side of the neck, a black back checkered with white spots
# (two at the tip of every feather, big on the scapulars, small on the flanks), white below with black and white
# streaks at the sides of the breast, black legs, red eyes. The chick: sooty brown-black down, grayer below.
# Make it with: VOXEL=0.0016 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py loon
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, fbm
import bird as B
from bird import mirror, hexc, mix
import refit

ID = 'loon'
KS = 1.4
_M = sys.modules[__name__]
C = refit.load('duck', ID + '_base')

# ---------- shape (duck units) ----------
C.BILL = [
    (0.186, 0.3975, 0.3805, 0.3655, 0.0074, 2.6, 2.3),
    (0.2, 0.3915, 0.3792, 0.3672, 0.0063, 2.6, 2.3),
    (0.215, 0.3862, 0.3778, 0.3692, 0.0052, 2.5, 2.2),
    (0.23, 0.3818, 0.3765, 0.3712, 0.0041, 2.4, 2.2),
    (0.244, 0.3782, 0.3753, 0.3727, 0.003, 2.3, 2.1),
    (0.255, 0.3758, 0.3745, 0.3734, 0.0019, 2.2, 2.0),
    (0.2625, 0.3746, 0.3741, 0.3737, 0.0008, 2.0, 2.0),
]
C.TOMIUM = [(0.19, 0.3795), (0.21, 0.3782), (0.23, 0.3765), (0.25, 0.3748), (0.262, 0.3741)]
C.NOSTRIL = V(0.0046, 0.3845, 0.2)
C.MOUTH = V(0.0, 0.3741, 0.2625)
C.nail = lambda P: np.full(len(P), 1.0, F)
_head0 = C.head


def head(P):
    """the mallard's head with a steep forehead and a flatter, longer crown"""
    Q = mirror(P)
    d = _head0(P)
    d = smin(d, ellipsoid(Q, V(0, 0.3955, 0.176), V(0.0155, 0.0155, 0.02)), 0.01)
    d = smin(d, ellipsoid(Q, V(0, 0.397, 0.15), V(0.0195, 0.019, 0.03)), 0.01)
    return smax(d, Q[:, 1] - 0.414, 0.006)


C.head = head

# ---------- the loon's colors (duck units) ----------
K = {
    'black': hexc(0x121314), 'green': hexc(0x183428), 'purple': hexc(0x2A2238), 'white': hexc(0xF0EFEA), 'belly': hexc(0xECEBE6),
    'spot': hexc(0xE6E6E0), 'bill': hexc(0x15161A), 'billHi': hexc(0x2E3036), 'leg': hexc(0x222326), 'claw': hexc(0x1A1A1C), 'lid': hexc(0x101010),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    w = np.maximum(pl['w'], 1e-6)
    Z = C._zones(Pm, Nm, R)
    nk = np.clip(R['neck'] + R['head'] + R['lids'], 0, 1)
    # black above, white below; the white breast reaches up the front of the neck's base
    up = sstep(-0.35, 0.05, Nm[:, 1] + 0.25 * sstep(0.08, 0.14, z) * sstep(0.27, 0.24, y))
    col = mix(np.tile(K['white'], (len(P), 1)), K['black'], up)
    col = mix(col, K['belly'], Z['belly'] * (1 - up))
    # the checkerboard: two white spots near the tip of each feather on the back, the scapulars and the flanks
    sp = np.minimum(np.hypot((np.abs(pl['b']) / w - 0.42) / 0.26, (pl['a'] + 0.28 * cfa) / np.maximum(0.17 * cfa, 1e-6)), 9)
    big = np.clip(Z['back'] + Z['scap'], 0, 1)
    spots = sstep(1.0, 0.75, sp) * pl['cov'] * up * (1 - nk) * sstep(-0.19, -0.15, z) * sstep(0.135, 0.11, z)
    col = mix(col, K['spot'], spots * (0.55 + 0.4 * big))
    # black and white streaks at the sides of the breast
    stk = sstep(0.4, 0.8, np.sin(z * 900 + fbm(Pm * 200, 2, 5) * 3)) * sstep(0.1, 0.13, z) * sstep(0.3, 0.75, np.abs(Nm[:, 0])) * sstep(0.21, 0.23, y) * sstep(0.26, 0.24, y)
    col = mix(col, K['black'], stk * 0.8)
    # the head and neck glossy black, green on the head and purple on the neck
    gcol = mix(np.tile(K['black'], (len(P), 1)), K['green'], sstep(0.35, 0.95, np.abs(Nm[:, 0])) * sstep(0.34, 0.36, y) * (0.6 + 0.5 * n1))
    gcol = mix(gcol, K['purple'], sstep(0.35, 0.95, np.abs(Nm[:, 0])) * sstep(0.35, 0.33, y) * 0.7)
    blk = np.maximum(nk, sstep(0.25, 0.27, y) * sstep(0.1, 0.14, z))
    col = mix(col, gcol, blk)
    # the necklace: a band of short white vertical stripes on each side of the neck, open at the front and the back;
    # the throat bar: a few short stripes across the throat higher up
    ang = np.arctan2(x, Nm[:, 2] * 0.02 + (z - 0.15))
    ring = sstep(0.4, 0.7, np.sin(ang * 26)) * sstep(0.286, 0.291, y) * sstep(0.316, 0.311, y) * sstep(0.35, 0.6, np.abs(Nm[:, 0])) * np.clip(R['neck'], 0, 1)
    bar = sstep(0.3, 0.7, np.sin(x * 2200)) * sstep(0.334, 0.338, y) * sstep(0.346, 0.342, y) * sstep(0.2, 0.6, Nm[:, 2]) * np.clip(R['neck'] + R['head'], 0, 1)
    col = mix(col, K['white'], np.clip(ring + bar, 0, 1) * 0.95)
    col = mix(col, K['belly'], Z['vent'] * 0.8)
    col = mix(col, K['black'], Z['rump'])
    acol = mix(np.tile(K['black'], (len(P), 1)), K['belly'], sstep(0.1, -0.3, Nm[:, 1]))
    col = mix(col, acol, R['arm'])
    col = mix(col, K['black'], R['drum'] * 0.8)
    shade = 1 - 0.08 * sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * pl['cov']
    col *= ((0.975 + 0.05 * fid) * shade)[:, None] * feath[:, None] + (1 - feath)[:, None]
    bl = R['bill']
    col = mix(col, mix(np.tile(K['bill'], (len(P), 1)), K['billHi'], sstep(0.3, 0.9, Nm[:, 1]) * 0.4), bl)
    col = mix(col, K['lid'], R['lids'] * 0.8)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'], 0, 1)
    col = mix(col, K['leg'], lg)
    col = mix(col, K['claw'], R['claws'])
    rough = 0.76 + 0.06 * (n1 - 0.5) - 0.3 * blk * (1 - np.clip(ring + bar, 0, 1))
    rough = np.where(bl > 0.5, 0.35, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint


# ---------- the chick ----------
def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    dn, tip = B.down(Pm, fl, Nm, 0.0018, 71)
    col = mix(np.tile(hexc(0x2E2622), (len(P), 1)), hexc(0x6A625A), sstep(-0.3, -0.8, Nm[:, 1]))
    col *= (0.74 + 0.38 * dn + 0.1 * tip)[:, None]
    bl = np.clip(R['bill'] + R['nail'], 0, 1)
    col = mix(col, hexc(0x4A4A4E), bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'], 0, 1)
    col = mix(col, hexc(0x3A3A3C), lg)
    col = mix(col, hexc(0x2A2A2A), R['claws'])
    col = mix(col, hexc(0x1E1A18), R['lids'] * 0.7)
    rough = np.where(bl + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint_baby = paint_baby


# ---------- feather blades ----------
def _cells():
    F_ = B.FeatherCell
    vn = C._vn
    bk, bk2, wt = hexc(0x16171A), hexc(0x24252A), hexc(0xE8E8E2)

    def prim(s, t, side):
        return vn(s, t, bk, bk2, 0.5)

    def spotted(s, t, side):
        c = vn(s, t, bk, bk2, 0.4)
        sp = sstep(0.16, 0.1, np.hypot(np.abs(s) - 0.45, (t - 0.82) * 0.7))
        return mix(c, wt, sp * 0.9)

    def under(s, t, side):
        return vn(s, t, hexc(0xE9E8E3), hexc(0xF7F6F2), 0.6)

    return [F_('flight', prim, w=0.62, outer=0.5, tip=0.42, shaft=hexc(0x101012), notch=0.0),
            F_('round', prim, w=0.74, outer=0.8, tip=0.4, shaft=hexc(0x101012)),
            F_('round', spotted, w=0.8, outer=0.85, tip=0.75, shaft=hexc(0x101012)),
            F_('round', spotted, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x101012)),
            F_('round', spotted, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0x101012)),
            F_('round', prim, w=0.66, outer=0.85, tip=0.55, shaft=hexc(0x101012)),
            F_('round', prim, w=0.7, outer=1.0, tip=0.9, shaft=hexc(0x101012)),
            F_('round', under, w=0.8, outer=0.9, tip=0.6, shaft=hexc(0xD8D6D0))]


def _baby_cells():
    F_ = B.FeatherCell

    def dn(s, t, side):
        return mix(np.tile(hexc(0x2E2622), (len(s), 1)), hexc(0x4A403A), sstep(0.5, 1.0, t) * 0.5)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xB0141A, 'irisR': 0.9, 'pupilR': 0.38, 'rim': 0x2A0606, 'babyLidCol': 0x2A2420})
    m['flat'] = 0x3A3A3A
    return m


C.meta = meta
refit.api(globals(), C, KS)


def lowpoly_fix(bm, hi):
    """(as the swan's) the decimator can throw a vertex of a thin edge far off the sculpt, where no part claims it and
    its weights go to the hips (a spike when the wing folds): put any vertex more than 4 mm from the sculpt back on it"""
    from scipy.spatial import cKDTree
    hv = np.asarray(hi['v'], np.float64)
    co = np.array([list(v.co) for v in bm.verts], np.float64)
    dist, ix = cKDTree(hv).query(co)
    far = np.where(dist > 0.004)[0]
    bm.verts.ensure_lookup_table()
    for k in far:
        bm.verts[k].co = hv[ix[k]].tolist()
    print(f'lowpoly_fix: {len(far)} vertices put back on the sculpt')
