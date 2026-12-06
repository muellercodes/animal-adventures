# round 20: house sparrow (the boy), on the chickadee's bird body 1.2 times as big (refit.py: chickadee.py runs in a
# private copy, C; the shapes and paints here are in the chickadee's units, the game's SPEC.sparrow uses the same number
# through songBird). His own: a thick cone-shaped seed-eater's bill (the cardinal's, smaller), a slightly fuller head and
# body. A gray crown, chestnut from behind the eye down the side of the nape into the back, a black line from the bill
# to the eye, pale gray cheeks, a black bib from the chin to the upper breast, pale gray underneath, a warm brown back
# streaked black, a gray rump, a black bill, pinkish brown legs. Feather atlas: dark flight feathers edged buff,
# chestnut coverts, the white wing bar on the median coverts, a brown tail. The chick: gray-brown down, a pale bill with
# the yellow gape. The girl is sparrowf.py (her own colors on this mesh).
# Make it with: VOXEL=0.0007 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py sparrow
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'sparrow'
KS = 1.2
_M = sys.modules[__name__]
C = refit.load('chickadee', ID + '_base')

# ---------- shape (chickadee units) ----------
C.MOUTH = V(0.0, 0.0699, 0.0568)
C.EYE_C = V(0.0098, 0.0755, 0.0455)     # (onto the smaller head)
C.GAPE = V(0.0044, 0.0695, 0.0472)
UPPER = ([V(0, 0.0724, 0.047), V(0, 0.0722, 0.0502), V(0, 0.0716, 0.0532), V(0, 0.0708, 0.0554), V(0, 0.0701, 0.057)],
         [0.0035, 0.003, 0.0022, 0.0013, 0.0004])
LOWER = ([V(0, 0.0689, 0.0476), V(0, 0.0689, 0.0512), V(0, 0.0691, 0.0543), V(0, 0.0694, 0.0562)], [0.0029, 0.0023, 0.0014, 0.0005])


def beak(P):
    """a thick cone-shaped seed-eater's bill, the upper mandible a little deeper than the lower"""
    Q = mirror(P)
    S = V(1 / 0.92, 1, 1)
    up = chain(Q * S, [p * S for p in UPPER[0]], UPPER[1], 0.0005) * 0.92
    lo = chain(Q * S, [p * S for p in LOWER[0]], LOWER[1], 0.0005) * 0.92
    d = smin(up, lo, 0.0003)
    y, z = Q[:, 1], Q[:, 2]
    d = d + groove(y - 0.0698 + 0.03 * (z - 0.047), 0.00012, 0.00018) * sstep(0.0474, 0.049, z) * sstep(0.0562, 0.0552, z)
    return d


_head0, _trunk0 = C.head, C.trunk


def head(P):
    """the chickadee's round head made smaller (a sparrow's head is smaller for its body) and a touch flatter on the
    crown"""
    c = V(0, 0.0735, 0.0395)
    return _head0(c + (P - c) * V(1 / 0.95, 1 / 0.92, 1 / 0.95)) * 0.92


def trunk(P):
    """a slightly fuller, stockier body"""
    return _trunk0(P * V(1 / 1.04, 1, 1)) * 1.02


C.beak, C.head, C.trunk = beak, head, trunk

# ---------- plumage (chickadee units) ----------
K = {
    'brown': hexc(0x74563A), 'brownHi': hexc(0x886646), 'streak': hexc(0x201810), 'chestnut': hexc(0x7E3E1E), 'chestnutHi': hexc(0x924C28),
    'crown': hexc(0x6C6C6A), 'crownHi': hexc(0x7C7C78), 'cheek': hexc(0xB8B6AE), 'under': hexc(0xA8A69E), 'underSh': hexc(0x8C887E),
    'rump': hexc(0x7E7668), 'black': hexc(0x161412), 'blackHi': hexc(0x2C2824),
    'bill': hexc(0x1E1C1C), 'billHi': hexc(0x3A3634), 'leg': hexc(0xB08E78), 'legHi': hexc(0xC6A690), 'claw': hexc(0x4A3A30), 'lid': hexc(0x2A2420),
}


def zones(Pm, Nm, R):
    """the head and body areas (chickadee units, mirrored points): crown, chestnut band behind the eye, cheek, eye line
    from the bill to the eye, bib, underparts, back"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.0007 * (fbm(Pm * 900, 2, 51) - 0.5)
    hd = np.clip(R['head'] + R['lids'] + R['neck'] + R['trunk'] * sstep(0.05, 0.06, y), 0, 1)
    # the crown: above a line just over the eye, running back and down to the nape
    yc = np.interp(z, [0.012, 0.024, 0.034, 0.042, 0.05, 0.056], [0.068, 0.0735, 0.0772, 0.0783, 0.0778, 0.0755]).astype(F)
    crown = sstep(yc - 0.0005, yc + 0.0005, y + nz) * hd
    # the chestnut: behind the eye, between the crown and the cheek, sweeping down the side of the nape
    yl = np.interp(z, [0.01, 0.022, 0.032, 0.04, 0.046], [0.058, 0.0625, 0.0668, 0.0712, 0.0745]).astype(F)
    side = sstep(0.0025, 0.0055, x)
    hn = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1) * sstep(0.06, 0.065, y) * sstep(0.018, 0.024, z)
    chest = sstep(yl - 0.0006, yl + 0.0004, y + nz) * (1 - crown) * sstep(0.0458, 0.0435, z + nz) * side * hn
    # the eye line: from the front of the eye to the bill (lores), thin and black, sloping down to the gape
    ey, ez = C.EYE_C[1], C.EYE_C[2]
    lore = sstep(0.0012, 0.0006, np.abs(y - (ey - 0.0012 - 0.25 * (z - ez)) + nz)) * sstep(ez + 0.0008, ez + 0.002, z) * sstep(0.0492, 0.0478, z) * sstep(0.0012, 0.0025, x) * hd
    # the bib: the chin, the throat and the upper breast, widest on the throat, ragged at its lower edge
    w0 = np.interp(y, [0.05, 0.054, 0.058, 0.062, 0.066, 0.0695], [0.0, 0.0058, 0.0088, 0.0098, 0.0096, 0.0062]).astype(F)
    w = w0 + 0.0009 * (fbm(Pm * 1100, 2, 52) - 0.5)
    front = sstep(-0.1, 0.35, Nm[:, 2] - 0.4 * Nm[:, 1])
    bib = sstep(w + 0.0005, w - 0.0005, x) * sstep(0.0703, 0.0697, y) * front * sstep(0.016, 0.024, z + 0.5 * (0.07 - y)) * sstep(0.0001, 0.0008, w0)
    bib = bib * np.clip(R['head'] + R['neck'] + R['trunk'], 0, 1)
    # the underparts: the breast, belly and flanks
    under = np.clip(sstep(0.25, -0.35, Nm[:, 1] - 0.3 * Nm[:, 2]) + sstep(0.2, 0.6, Nm[:, 2]) * sstep(0.062, 0.05, y), 0, 1)
    under = under * np.clip(R['trunk'] + R['neck'] + R['drum'], 0, 1) * (1 - crown)
    # the cheek: the side of the head below the eye and the chestnut, back from the bill
    cheek = hd * (1 - crown) * (1 - chest) * sstep(0.0025, 0.005, x) * sstep(0.034, 0.04, z) * sstep(0.064, 0.067, y)
    return crown, chest, lore, bib, under, cheek


def streaks(pl, Pm, Nm, R):
    """dark streaks down the middle of the back's feathers (the mantle and the scapulars)"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    w = np.maximum(pl['w'], 1e-5)
    mid = sstep(0.42, 0.18, np.abs(pl['b']) / w) * sstep(0.0, 0.0006, pl['e']) * pl['cov']
    back = sstep(0.1, 0.6, Nm[:, 1]) * sstep(-0.026, -0.012, z) * sstep(0.034, 0.024, z) * np.clip(R['trunk'] + R['neck'], 0, 1)
    return mid * back * sstep(0.0018, 0.003, np.abs(x))


def paint_with(P, N, c, KK, girl=False):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 300, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.0008, 0.003, np.abs(x))
    crown, chest, lore, bib, under, cheek = zones(Pm, Nm, R)
    col = mix(np.tile(KK['brown'], (n, 1)), KK['brownHi'], (fid - 0.5) * 0.4)
    # the rump and the lower back grayer
    col = mix(col, KK['rump'], sstep(-0.012, -0.024, z) * sstep(0.2, 0.7, Nm[:, 1]) * 0.7)
    col = mix(col, KK['streak'], streaks(pl, Pm, Nm, R) * 0.85)
    col = mix(col, mix(np.tile(KK['under'], (n, 1)), KK['underSh'], sstep(0.2, 0.7, np.abs(Nm[:, 0])) * 0.5 + (fid - 0.5) * 0.15), under)
    col = mix(col, mix(np.tile(KK['crown'], (n, 1)), KK['crownHi'], (fid - 0.5) * 0.3), crown)
    if girl:
        # her pale buff stripe over the eye and back along the side of the crown, a dark brown line behind the eye
        ey, ez = C.EYE_C[1], C.EYE_C[2]
        hd = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1) * sstep(0.0025, 0.004, x)
        nz = 0.0005 * (fbm(Pm * 1000, 2, 53) - 0.5)
        sup = sstep(0.0009, 0.0004, np.abs(y - (ey + 0.0029 - 0.12 * (ez - z)) + nz)) * sstep(ez + 0.0015, ez - 0.0005, z) * sstep(ez - 0.0125, ez - 0.009, z) * hd
        post = sstep(0.0008, 0.0003, np.abs(y - (ey - 0.0001 - 0.08 * (ez - z)) + nz)) * sstep(ez - 0.0022, ez - 0.0035, z) * sstep(ez - 0.0105, ez - 0.0075, z) * hd
        col = mix(col, KK['cheek'], cheek * 0.8)
        col = mix(col, KK['sup'], sup)
        col = mix(col, KK['eyeline'], post * 0.75)
    else:
        col = mix(col, mix(np.tile(KK['chestnut'], (n, 1)), KK['chestnutHi'], (fid - 0.5) * 0.4), chest)
        col = mix(col, KK['cheek'], cheek)
        col = mix(col, mix(np.tile(KK['black'], (n, 1)), KK['blackHi'], sstep(0.3, 0.9, Nm[:, 1]) * 0.3), np.clip(bib + lore, 0, 1))
    col = mix(col, col * 0.85, sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * 0.45 * pl['cov'] * mid)
    col *= (0.95 + 0.1 * n1)[:, None]
    bl = R['bill']
    bcol = mix(np.tile(KK['bill'], (n, 1)), KK['billHi'], sstep(0.0692, 0.0686, y) * 0.5)
    col = mix(col, bcol, bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(KK['leg'], (n, 1)), KK['legHi'], sstep(0.4, 0.9, fbm(Pm * 2400, 2, 34)) * 0.4), lg)
    col = mix(col, KK['claw'], R['claws'])
    col = mix(col, KK['lid'], R['lids'] * 0.9)
    rough = 0.74 + 0.06 * (n1 - 0.5) - 0.05 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.38, rough)
    rough = np.where(lg > 0.5, 0.55, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def paint(P, N, c):
    return paint_with(P, N, c, K)


# the chick: gray-brown down, paler underneath, a pale bill with the yellow gape
KB = {'down': hexc(0x7A6E62), 'downLt': hexc(0xA49A8E), 'bill': hexc(0xC8B48A), 'gape': hexc(0xF2D040), 'leg': hexc(0xBCA08C), 'lid': hexc(0x4A4038)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0007, 82)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downLt'], sstep(-0.1, -0.7, Nm[:, 1]) * 0.7)
    col *= (0.84 + 0.26 * dn)[:, None]
    gape = sstep(0.0028, 0.0014, np.linalg.norm((Pm - C.GAPE) * V(0.8, 1.3, 1.0), axis=1))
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
    m['eye'].update({'iris': 0x1E140C, 'rim': 0x0E0A08})
    m['flat'] = 0x7A6048
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x2A2420}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 tail, 6 and 7 coverts) ----------
def cells(pal):
    F_ = B.FeatherCell
    dk, edge, cov, covE, bar, tl, sh = pal

    def prim(s, t, side):
        c = mix(np.tile(dk, (len(s), 1)), edge, sstep(0.55, 0.85, s) * 0.7)
        return mix(c, dk * 0.8, sstep(0.75, 1.0, t) * 0.3)

    def sec(s, t, side):
        return mix(np.tile(dk, (len(s), 1)), edge, sstep(0.5, 0.8, s) * 0.8)

    def gcov(s, t, side):
        # dark centers with chestnut-buff edges, a pale tip (the second, fainter bar)
        c = mix(np.tile(dk, (len(s), 1)), covE, sstep(0.25, 0.6, np.abs(s)) * 0.85)
        return mix(c, bar * 0.9 + covE * 0.1, sstep(0.86, 0.95, t) * 0.6)

    def lcov(s, t, side):
        return mix(np.tile(cov, (len(s), 1)), covE, sstep(0.55, 1.0, np.abs(s)) * 0.3)

    def tert(s, t, side):
        # black centers with broad buff-brown edges
        return mix(np.tile(dk, (len(s), 1)), edge, sstep(0.3, 0.65, np.abs(s)) * 0.9)

    def tail(s, t, side):
        return mix(np.tile(tl, (len(s), 1)), edge, sstep(0.6, 0.9, np.abs(s)) * 0.4)

    def mcov(s, t, side):
        # the median coverts: black with broad white tips (the white wing bar)
        c = mix(np.tile(dk, (len(s), 1)), cov, sstep(0.5, 0.9, np.abs(s)) * 0.3)
        return mix(c, bar, sstep(0.5, 0.65, t))

    return [F_('flight', prim, w=0.6, outer=0.55, tip=0.38, shaft=sh),
            F_('round', sec, w=0.72, outer=0.85, tip=0.5, shaft=sh),
            F_('round', gcov, w=0.8, outer=0.9, tip=0.8, shaft=sh),
            F_('round', mcov, w=0.8, outer=0.9, tip=1.1, shaft=sh),
            F_('round', tert, w=0.76, outer=0.85, tip=0.7, shaft=sh),
            F_('round', tail, w=0.6, outer=0.85, tip=0.6, shaft=sh),
            F_('round', lcov, w=0.78, outer=0.9, tip=0.9, shaft=sh),
            F_('round', lcov, w=0.8, outer=0.9, tip=0.8, shaft=sh)]


def _cells():
    return cells((hexc(0x2E241C), hexc(0xA88458), hexc(0x8A4A26), hexc(0xB06A3A), hexc(0xF2EEE4), hexc(0x5A4430), hexc(0x1E1812)))


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x7A6E62), hexc(0x5E5448)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
C.PREVIEW = dict(C.PREVIEW)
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
refit.api(globals(), C, KS)
