# round 20: mandarin duck (the drake), on the mallard drake's body at 0.78 of its size (refit.py: duck.py runs in a
# private copy, C; the shapes and paints here are in the duck's units, the game's SPEC.mandarin uses the same k). Its
# own: a short narrow bill (the mallard's pressed to 0.55 of its length), a fuller head with a mane of long feathers
# from the crown back over the nape and full cheeks (under the orange whiskers, which are the game's feather blades,
# as are his orange sails), and the drake's colors: a red bill with a pale nail, a dark green forehead, a copper and
# purple crest, the broad white crescent from over the eye back to the crest, a buff face, orange cheeks and neck
# sides, a maroon-purple breast with two white and black bars behind it, ochre flanks finely barred, an olive-brown
# back, a white belly and undertail, orange-yellow legs. The girl is a coat on this mesh (mandarinf.py). The duckling
# is the mallard's (brown and yellow down, a dark eye stripe), as real mandarin ducklings are.
# Make it with: VOXEL=0.0011 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py mandarin
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, fbm
import bird as B
from bird import mirror, hexc, mix
import refit

ID = 'mandarin'
KS = 0.78
_M = sys.modules[__name__]
C = refit.load('duck', ID + '_base')

# ---------- shape (duck units) ----------
BK = 0.44


def _bz(z):
    return 0.19 + (z - 0.19) * BK


C.BILL = [(_bz(r[0]), r[1] - 0.001, r[2] + 0.0004, r[3] + 0.001, r[4] * 0.78, r[5], r[6]) for r in C.BILL]
C.TOMIUM = [(_bz(z), y + 0.0008) for z, y in C.TOMIUM]
C.NOSTRIL = V(0.0046, 0.3815, _bz(0.2172))
C.MOUTH = V(0.0, 0.3605, _bz(0.258))
C.HEAD_BOX = (V(-0.04, 0.33, 0.1), V(0.04, 0.43, 0.275))
_head0 = C.head


def head(P):
    """the mallard's head, fuller: a mane from the crown back over the nape, full cheeks, a steeper forehead"""
    Q = mirror(P)
    d = _head0(P)
    mane = ellipsoid(Q, V(0, 0.397, 0.142), V(0.0175, 0.025, 0.032))
    mane = smin(mane, ellipsoid(Q, V(0, 0.381, 0.128), V(0.015, 0.026, 0.02)), 0.01)
    d = smin(d, mane, 0.012)
    d = smin(d, ellipsoid(Q, V(0.0105, 0.374, 0.158), V(0.0165, 0.021, 0.023)), 0.01)      # full cheeks
    d = smin(d, ellipsoid(Q, V(0, 0.3895, 0.1835), V(0.0145, 0.0165, 0.016)), 0.008)        # steeper forehead
    return d


def nail(P):
    Q = mirror(P)
    return ellipsoid(Q, V(0, 0.3668, _bz(0.2595)), V(0.0042, 0.0018, 0.0034))


C.head, C.nail = head, nail
_neck0 = C.neck


def neck(P):
    """a thicker neck (the drake's whiskers and mane make it look short and stout)"""
    Q = mirror(P)
    from sdf import chain
    d = chain(Q, [V(0, 0.244, 0.114), V(0, 0.28, 0.146), V(0, 0.324, 0.158), V(0, 0.362, 0.158)], [0.052, 0.042, 0.036, 0.032], 0.014)
    return smin(d, _neck0(P), 0.01)


C.neck = neck

# ---------- the drake's colors (duck units) ----------
K = {
    'green': hexc(0x1E3A2C), 'greenHi': hexc(0x2E6A4A), 'purple': hexc(0x3E2A4E), 'copper': hexc(0xB0562A), 'white': hexc(0xF2F0EA),
    'buff': hexc(0xD8A888), 'orange': hexc(0xE0782A), 'orangeDk': hexc(0xB8521C), 'maroon': hexc(0x4E2238), 'maroonHi': hexc(0x6A3050),
    'black': hexc(0x141214), 'ochre': hexc(0xC89654), 'ochreLn': hexc(0x6A4A2A), 'back': hexc(0x4A4434), 'backHi': hexc(0x5E5644),
    'belly': hexc(0xEDEBE6), 'bill': hexc(0xB01818), 'billHi': hexc(0xC83020), 'nail': hexc(0xF0D8C8), 'leg': hexc(0xE8A030),
    'web': hexc(0xD08A2A), 'claw': hexc(0x302A26), 'lid': hexc(0x2A1A10),
}


def _head_zones(Pm, Nm, R):
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    E = C.EYE_C
    hd = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1)
    de = Pm - E
    # the white crescent: from just over the front of the eye, back and up, widening to the crest
    t = sat((E[2] + 0.004 - z) / 0.05)                    # 0 at the eye .. 1 at the back of the crest
    yc = E[1] + 0.006 + 0.004 * t
    hw = 0.0035 + 0.007 * t
    cres = sstep(hw + 0.0012, hw - 0.0012, np.abs(y - yc)) * sstep(E[2] + 0.006, E[2] + 0.001, z) * sstep(0.11, 0.125, z) * sstep(0.004, 0.01, x)
    # forehead and crown dark green, the crest behind purple shading to copper at its back
    crown = sstep(yc + hw - 0.002, yc + hw + 0.002, y) + sstep(0.4, 0.8, Nm[:, 1]) * sstep(0.17, 0.15, z)
    crown = np.clip(crown, 0, 1) * hd
    crest = sstep(0.145, 0.12, z) * sstep(0.37, 0.385, y)
    # buff face in front of and under the eye, orange whiskers on the cheek and the side of the neck
    face = sstep(0.19, 0.178, z) * sstep(E[1] + 0.006, E[1] + 0.001, y)
    whisk = sstep(0.183, 0.174, z) * sstep(E[1] - 0.0005, E[1] - 0.005, y) * sstep(0.004, 0.009, x)
    return cres * hd, crown, crest * hd, face * hd, whisk * hd


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    Z = C._zones(Pm, Nm, R)
    nk = np.clip(R['neck'] + R['head'] + R['lids'], 0, 1)
    # ochre flanks finely barred, a white belly
    col = np.tile(K['ochre'], (len(P), 1))
    col = mix(col, K['ochreLn'], C._vermic(Pm, pl, 0.0011, 21) * 0.45)
    col = mix(col, K['black'], sstep(0.238, 0.246, y) * sstep(0.252, 0.246, y) * sstep(0.06, 0.02, z) * sstep(-0.15, -0.1, z) * 0.7)
    col = mix(col, K['belly'], Z['belly'] * 0.95)
    # olive-brown back and scapulars, darker feather centers
    bk = np.maximum(Z['back'], Z['scap'])
    bcol = mix(np.tile(K['back'], (len(P), 1)), K['backHi'], sstep(0.3 * cfa, 0.0, pl['e']) * 0.4)
    col = mix(col, bcol, bk)
    # the maroon-purple breast and, behind it, two white bars edged black
    zb = 0.06 + 0.32 * (0.24 - y)
    br = sstep(-0.008, 0.008, z - zb) * sstep(0.29, 0.265, y + 0.25 * sat((0.13 - z) / 0.08)) * (1 - Z['belly'] * 0.6)
    ccol = mix(np.tile(K['maroon'], (len(P), 1)), K['maroonHi'], sstep(0.3, 0.9, Nm[:, 2]) * 0.4 + 0.15 * (fid - 0.5))
    col = mix(col, ccol, br)
    q = zb - z
    side = sstep(0.022, 0.032, x) * sstep(0.27, 0.255, y) * sstep(0.16, 0.18, y)
    bars = (sstep(0.0, 0.002, q) * sstep(0.008, 0.006, q), sstep(0.008, 0.01, q) * sstep(0.014, 0.012, q),
            sstep(0.014, 0.016, q) * sstep(0.02, 0.018, q), sstep(0.02, 0.022, q) * sstep(0.026, 0.024, q))
    col = mix(col, K['white'], (bars[0] + bars[2]) * side)
    col = mix(col, K['black'], (bars[1] + bars[3] * 0.8) * side)
    # the neck: orange at the sides (whiskers), maroon in front low down, olive behind
    ncol = mix(np.tile(K['orange'], (len(P), 1)), K['orangeDk'], sstep(0.33, 0.3, y) * 0.5)
    ncol = mix(ncol, K['back'], sstep(-0.2, -0.7, Nm[:, 2]))
    ncol = mix(ncol, K['maroon'], sstep(0.3, 0.8, Nm[:, 2]) * sstep(0.31, 0.28, y))
    col = mix(col, ncol, np.clip(R['neck'], 0, 1) * sstep(0.27, 0.29, y))
    # the head: crown and crest, white crescent, buff face, orange cheeks
    cres, crown, crest, face, whisk = _head_zones(Pm, Nm, R)
    hcol = mix(np.tile(K['buff'], (len(P), 1)), K['orange'], whisk)
    gcol = mix(np.tile(K['green'], (len(P), 1)), K['greenHi'], sstep(0.35, 0.95, np.abs(Nm[:, 0])) * 0.45)
    gcol = mix(gcol, K['purple'], crest)
    gcol = mix(gcol, K['copper'], crest * sstep(0.13, 0.115, z) * 0.85)
    hcol = mix(hcol, gcol, crown)
    hcol = mix(hcol, K['white'], cres)
    hd = np.clip(R['head'] + R['lids'], 0, 1) + np.clip(R['neck'], 0, 1) * sstep(0.35, 0.37, y)
    col = mix(col, hcol, np.clip(hd, 0, 1))
    # black rump, white vent
    col = mix(col, K['belly'], Z['vent'])
    col = mix(col, K['back'] * 0.7, Z['rump'])
    # wing arm: coverts above, white below
    acol = mix(np.tile(K['back'], (len(P), 1)), K['belly'], sstep(0.1, -0.3, Nm[:, 1]))
    col = mix(col, acol, R['arm'])
    col = mix(col, K['belly'] * 0.92, R['drum'] * 0.7)
    shade = 1 - 0.07 * sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * pl['cov']
    col *= ((0.975 + 0.05 * fid) * shade)[:, None] * feath[:, None] + (1 - feath)[:, None]
    # bill red, a pale nail; legs orange-yellow
    bl = R['bill']
    yt = C._tom_y(z)
    bcl = mix(np.tile(K['bill'], (len(P), 1)), K['billHi'], sstep(yt + 0.002, yt + 0.008, y) * 0.3)
    col = mix(col, bcl, bl)
    nl = sstep(0.0008, -0.0004, c['nail'])
    col = mix(col, K['nail'], np.maximum(R['nail'], nl * bl))
    col = mix(col, K['lid'], R['lids'] * 0.8)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'], 0, 1)
    col = mix(col, mix(np.tile(K['leg'], (len(P), 1)), K['web'], R['web'] * 0.6), lg)
    col = mix(col, K['claw'], R['claws'])
    rough = 0.8 + 0.06 * (n1 - 0.5) - 0.35 * crown - 0.15 * br
    rough = np.where(bl > 0.5, 0.42, rough)
    rough = np.where(lg > 0.5, 0.52, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint


# ---------- feather blades ----------
def _cells():
    F_ = B.FeatherCell
    vn = C._vn

    def prim(s, t, side):
        c = vn(s, t, hexc(0x5A544C), hexc(0xB8B2A8), 0.7)
        return mix(c, hexc(0x8C857C), sstep(0.3, 0.0, t) * 0.4)

    def sec(s, t, side):
        c = mix(np.tile(hexc(0x4A4438), (len(s), 1)), hexc(0x1E5A5A), sstep(0.34, 0.42, t))
        c = mix(c, hexc(0x2A3A7A), sstep(0.5, 0.85, t) * sat(np.abs(s)) * 0.6)
        return mix(c, hexc(0xF2F0EA), sstep(0.88, 0.92, t))

    def gcov(s, t, side):
        c = vn(s, t, hexc(0x5A5444), hexc(0x4A4436), 0.4)
        return mix(c, hexc(0xF2F0EA), sstep(0.8, 0.86, t) * 0.8)

    def lcov(s, t, side):
        return vn(s, t, hexc(0x55503F), hexc(0x6A6452), 0.5)

    def tert(s, t, side):
        c = vn(s, t, hexc(0x24283A), hexc(0x3A3E5A), 0.5)
        return mix(c, hexc(0xF2F0EA), sstep(0.15, -0.05, s) * (s < 0) * 0.6)

    def tail(s, t, side):
        return vn(s, t, hexc(0x4A4434), hexc(0x5E5644), 0.5)

    def sail(s, t, side):
        # the drake's orange sail: orange, a darker rim along its back edge, a pale shaft line
        c = vn(s, t, hexc(0xE47A2A), hexc(0xF09A48), 0.5)
        return mix(c, hexc(0x6A2E16), sstep(0.7, 0.95, s) * 0.8)

    def under(s, t, side):
        return vn(s, t, hexc(0xE9E8E3), hexc(0xF7F6F2), 0.6)

    return [F_('flight', prim, w=0.64, outer=0.5, tip=0.42, shaft=hexc(0x2E2A26), notch=0.0),
            F_('round', sec, w=0.74, outer=0.8, tip=0.4, shaft=hexc(0x3A3530)),
            F_('round', gcov, w=0.8, outer=0.85, tip=0.75, shaft=hexc(0x5A534A)),
            F_('round', lcov, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x6A6258)),
            F_('round', tert, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0x3A3028)),
            F_('round', tail, w=0.66, outer=0.85, tip=0.55, shaft=hexc(0x3A3428)),
            F_('round', sail, w=0.86, outer=0.95, tip=1.0, shaft=hexc(0xC8A070)),
            F_('round', under, w=0.8, outer=0.9, tip=0.6, shaft=hexc(0xD8D6D0))]


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells)
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x2A1608, 'rim': 0x0E0A06})
    m['flat'] = 0x9A7A56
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
