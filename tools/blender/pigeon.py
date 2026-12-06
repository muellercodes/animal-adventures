# round 20: rock pigeon (rock dove, the city pigeon), on the chickadee's bird body 2.5 times as big with shorter legs
# (refit.py: chickadee.py runs in a private copy, C; DROP 0.005 between the default YA and YB; the shapes and paints
# here are in the chickadee's units, the game's SPEC.pigeon uses the same numbers through songBird). Its own: a small
# head (the chickadee's at 0.75), a thick neck, a slender dark bill with the swollen white cere over its base. Blue-gray,
# paler on the back and the wing coverts, a slate-gray head, an iridescent green and purple neck, a darker breast, a
# pale rump, pink legs. The wings (two black bars across each, dark primaries) and the tail (a dark band at the tip)
# are the game's feather blades. The squab: sparse yellow fluff over gray skin. Boys and girls look alike.
# Make it with: VOXEL=0.001 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py pigeon sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, worley, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'pigeon'
KS = 2.5
DROP = 0.005
_M = sys.modules[__name__]
C = refit.load('chickadee', ID + '_base')

# ---------- shape (chickadee units) ----------
HC, HS = V(0, 0.0735, 0.0395), 0.75
C.EYE_C = HC + (C.EYE_C - HC) * HS
C.EYE_R = 0.0018
C.LID_R = 0.00145
C.EYE_BOX = (V(-0.013, 0.071, 0.039), V(0.013, 0.08, 0.049))
C.MOUTH = V(0.0, 0.0702, 0.0562)
UPPER = ([V(0, 0.0721, 0.0465), V(0, 0.0718, 0.0505), V(0, 0.0712, 0.0538), V(0, 0.0703, 0.0562)], [0.0017, 0.0012, 0.0008, 0.0003])
LOWER = ([V(0, 0.0703, 0.0468), V(0, 0.0703, 0.0505), V(0, 0.0703, 0.0535)], [0.0013, 0.0009, 0.0004])
CERE = V(0.0007, 0.0731, 0.0482)
_head0 = C.head


def head(P):
    """the chickadee's round head made smaller (a pigeon's head is small for its body)"""
    return _head0(HC + (P - HC) / HS) * HS


def neck(P):
    """a thick neck up to the small head"""
    Q = mirror(P)
    return chain(Q, [V(0, 0.048, 0.019), V(0, 0.0605, 0.0295), V(0, 0.069, 0.0355)], [0.0168, 0.0138, 0.0112], 0.004)


def beak(P):
    """a slender straight bill, a little hooked at the tip, under the swollen white cere"""
    Q = mirror(P)
    S = V(1 / 0.85, 1, 1)
    up = chain(Q * S, [p * S for p in UPPER[0]], UPPER[1], 0.0003) * 0.85
    lo = chain(Q * S, [p * S for p in LOWER[0]], LOWER[1], 0.0003) * 0.85
    d = smin(up, lo, 0.0002)
    y, z = Q[:, 1], Q[:, 2]
    d = d + groove(y - 0.0705 + 0.03 * (z - 0.05), 0.0001, 0.00016) * sstep(0.0475, 0.049, z) * sstep(0.0558, 0.055, z)
    cere = ellipsoid(Q, CERE, V(0.0012, 0.0009, 0.0023))
    return smin(d, cere, 0.0006)


_trunk0 = C.trunk


def trunk(P):
    """the chickadee's body a little slimmer (so the folded wing shows on its side)"""
    return _trunk0(P * V(1 / 0.92, 1, 1)) * 0.92


C.head, C.neck, C.beak, C.trunk = head, neck, beak, trunk


# ---------- plumage (chickadee units) ----------
_size0 = C._size


def _size(P, N, R):
    s = _size0(P, N, R)
    hd = R['head'] + R['lids']
    return s * (1 - hd) + hd * 0.0013


C._size = _size
K = {
    'gray': hexc(0x6C727E), 'pale': hexc(0x8A909C), 'slate': hexc(0x464C58), 'dark': hexc(0x383C48), 'green': hexc(0x2E5A4A),
    'greenHi': hexc(0x3E7258), 'purple': hexc(0x553C68), 'rump': hexc(0xB8BCC4), 'bill': hexc(0x2A2628), 'cere': hexc(0xE8E6E0),
    'leg': hexc(0xC86A6C), 'legDk': hexc(0xA04E52), 'claw': hexc(0x2A2424), 'lid': hexc(0xB8605A),
}


def _neck_zone(Pm, R):
    """the iridescent neck: from under the head down onto the upper breast, green above, purple below"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.0008 * (fbm(Pm * 900, 2, 51) - 0.5)
    hn = np.clip(R['neck'] + R['head'] + R['trunk'] * sstep(0.008, 0.02, z), 0, 1)
    ylo = 0.056 - 0.15 * (z - 0.025)
    band = sstep(ylo - 0.002, ylo + 0.002, y + nz) * hn
    head = np.clip(R['head'] + R['lids'], 0, 1) * sstep(0.0695, 0.0715, y + nz - 0.15 * (z - 0.04))
    return band * (1 - head), head


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 300, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    cov, fid = pl['cov'], pl['id']
    col = mix(np.tile(K['gray'], (n, 1)), K['pale'], sstep(0.2, 0.9, Nm[:, 1]) * 0.45)
    col = mix(col, K['dark'], sstep(0.2, -0.4, Nm[:, 1] - 0.6 * Nm[:, 2]) * sstep(0.0, 0.03, z) * 0.45)
    col = mix(col, K['rump'], sstep(-0.018, -0.026, z) * sstep(0.3, 0.8, Nm[:, 1]) * 0.6)
    col = mix(col, col * 0.85, sstep(0.4 * cfa, 1.2 * cfa, -pl['a']) * 0.3 * cov)
    col *= ((0.96 + 0.08 * fid) * (0.95 + 0.1 * n1))[:, None]
    band, head = _neck_zone(Pm, R)
    sheen = sstep(0.35, 0.75, fbm(Pm * 500, 2, 41))
    ncol = mix(np.tile(K['green'], (n, 1)), K['greenHi'], sheen * 0.5)
    ncol = mix(ncol, K['purple'], sstep(0.062, 0.056, y) * 0.8 + sheen * 0.15)
    col = mix(col, mix(np.tile(K['slate'], (n, 1)), ncol, np.full(n, 0.5, F)), band)
    col = mix(col, K['slate'], head)
    bl = R['bill']
    cere = sstep(0.0026, 0.0018, np.linalg.norm((Pm - CERE) * V(1.0, 1.2, 0.55), axis=1))
    col = mix(col, mix(np.tile(K['bill'], (n, 1)), K['cere'], cere), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0009, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.4), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.85)
    rough = 0.7 + 0.06 * (n1 - 0.5) - 0.1 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(band > 0.5, 0.42, rough)
    rough = np.where(bl > 0.5, 0.45 + 0.4 * cere, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


_detail0 = C.detail


def detail(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    h = B.feather_height(pl, 0.05) * feath
    f1, _ = worley(Pm / 0.00025, 62)
    cere = sstep(0.0026, 0.0018, np.linalg.norm((Pm - CERE) * V(1.0, 1.2, 0.55), axis=1)) * R['bill']
    h += 0.000012 * sstep(0.4, 0.0, f1) * cere
    sh, sg = B.scutes(Pm, V(0, 1, 0), 0.0009, 41)
    return h + (0.00003 * sh - 0.00002 * sg) * np.clip(R['tarsus'] + R['toes'], 0, 1)


KB = {'skin': hexc(0x5E5C66), 'skinPink': hexc(0x8A7078), 'yel': hexc(0xB89A3A), 'bill': hexc(0x6A5E58), 'leg': hexc(0xB08A88), 'claw': hexc(0x6A5A58)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0007, 72)
    # sparse yellow fluff over gray skin, pinker below
    col = mix(np.tile(KB['skin'], (n, 1)), KB['skinPink'], sstep(-0.2, -0.8, Nm[:, 1]) * 0.6)
    col = mix(col, KB['yel'], (sstep(0.55, 0.85, dn) * 0.7 + tip * 0.15) * feath)
    col = mix(col, KB['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['claw'], R['claws'])
    col = mix(col, KB['skin'] * 0.7, R['lids'] * 0.6)
    rough = np.where(R['bill'] + lg > 0.5, 0.55, 0.85)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.detail, C.paint_baby = paint, detail, paint_baby
C.FUR = dict(C.FUR, len=0.009)
_fur0 = C.fur


def fur(P, N, c):
    ln, den = _fur0(P, N, c)
    return ln, den * 0.6


C.fur = fur
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xD8501E, 'irisR': 0.8, 'pupilR': 0.36, 'rim': 0x5A2A10, 'babyIris': 0x2A2020, 'babyLidCol': 0x7A7880})
    m.update({'flat': 0x7C828E})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0xB8605A}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 the tail) ----------
def _cells():
    F_ = B.FeatherCell
    gr, pale, dk, blk, sl = hexc(0x8A909C), hexc(0xA8AEB8), hexc(0x4A4E58), hexc(0x16161A), hexc(0x6A707C)

    def vn(c0, c1, bar=None):
        def fn(s, t, side):
            c = mix(np.tile(c0, (len(s), 1)), c1, sstep(0.55, 1.0, np.abs(s)) * 0.35)
            if bar is not None:
                c = mix(c, blk, sstep(bar - 0.04, bar, t) * 0.95)
            return c
        return fn

    def prim(s, t, side):
        c = mix(np.tile(sl, (len(s), 1)), dk, sstep(0.3, 0.7, t))
        return mix(c, blk, sstep(0.75, 0.95, t) * 0.5)

    return [F_('flight', prim, w=0.6, outer=0.5, tip=0.42, shaft=hexc(0x2A2A30)),
            F_('round', vn(gr, pale, 0.72), w=0.72, outer=0.8, tip=0.5, shaft=hexc(0x3A3E46)),
            F_('round', vn(pale, gr, 0.74), w=0.8, outer=0.85, tip=0.8, shaft=hexc(0x5A5E66)),
            F_('round', vn(pale, gr), w=0.8, outer=0.9, tip=1.1, shaft=hexc(0x5A5E66)),
            F_('round', vn(pale, gr), w=0.78, outer=0.85, tip=0.8, shaft=hexc(0x5A5E66)),
            F_('round', vn(gr, sl, 0.8), w=0.7, outer=0.88, tip=0.6, shaft=hexc(0x3A3E46)),
            F_('round', vn(pale, gr), w=0.8, outer=0.9, tip=0.9, shaft=hexc(0x5A5E66)),
            F_('round', vn(pale, gr), w=0.8, outer=0.9, tip=0.9, shaft=hexc(0x5A5E66))]


def _baby_cells():
    F_ = B.FeatherCell
    y1, y2 = hexc(0xD8C870), hexc(0xA49C90)

    def dn(s, t, side):
        return mix(np.tile(y1, (len(s), 1)), y2, sstep(0.5, 0.0, t) * 0.5)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS, DROP)
FIX_D = 0.0016   # (game meters)

def lowpoly_fix(bm, hi):
    """round 20 (as the ostrich's): any game-mesh vertex that strayed from the sculpt (the decimation pulled the thin wing
    arm's tip out past it, where no part claims it and it took the head's weights) goes back onto the sculpt"""
    from scipy.spatial import cKDTree
    hv = np.asarray(hi['v'], np.float64)
    co = np.array([list(v.co) for v in bm.verts], np.float64)
    dist, ix = cKDTree(hv).query(co)
    far = np.where(dist > FIX_D)[0]
    bm.verts.ensure_lookup_table()
    for k in far:
        bm.verts[k].co = hv[ix[k]].tolist()
    print(f'lowpoly_fix: {len(far)} vertices put back on the sculpt')
