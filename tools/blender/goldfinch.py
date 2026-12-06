# round 20: American goldfinch (the boy in summer), on the chickadee's bird body at 0.9 of its size (refit.py: chickadee.py
# runs in a private copy, C; the shapes and paints here are in the chickadee's units, the game's SPEC.goldfinch uses the
# same number through songBird). His own: a small sharp cone-shaped bill, pinkish orange. Bright lemon yellow, a black cap
# on the forehead down to the eye, white under the tail, pale pinkish legs. Feather atlas: black wings with white bars
# (the greater and median coverts tipped white) and white edges, a black notched tail with white on the inner webs. The
# chick: gray-olive down, a dark bill with the yellow gape. The girl is goldfinchf.py (her own colors on this mesh).
# Make it with: VOXEL=0.0006 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py goldfinch
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'goldfinch'
KS = 0.9
_M = sys.modules[__name__]
C = refit.load('chickadee', ID + '_base')

# ---------- shape (chickadee units) ----------
C.MOUTH = V(0.0, 0.07, 0.0562)
C.GAPE = V(0.0041, 0.0696, 0.0474)
UPPER = ([V(0, 0.0723, 0.0472), V(0, 0.0721, 0.0502), V(0, 0.0715, 0.053), V(0, 0.0708, 0.055), V(0, 0.0701, 0.0564)],
         [0.003, 0.0026, 0.0019, 0.0011, 0.0003])
LOWER = ([V(0, 0.069, 0.0478), V(0, 0.069, 0.051), V(0, 0.0692, 0.0538), V(0, 0.0695, 0.0556)], [0.0025, 0.002, 0.0012, 0.0004])


def beak(P):
    """a small sharp finch's cone"""
    Q = mirror(P)
    S = V(1 / 0.9, 1, 1)
    up = chain(Q * S, [p * S for p in UPPER[0]], UPPER[1], 0.0004) * 0.9
    lo = chain(Q * S, [p * S for p in LOWER[0]], LOWER[1], 0.0004) * 0.9
    d = smin(up, lo, 0.0003)
    y, z = Q[:, 1], Q[:, 2]
    d = d + groove(y - 0.0699 + 0.03 * (z - 0.047), 0.0001, 0.00016) * sstep(0.0476, 0.049, z) * sstep(0.0556, 0.0548, z)
    return d


_trunk0 = C.trunk


def trunk(P):
    """a slimmer body than the chickadee's (as the robin's): on the full body the folded wings sank into the sides"""
    return _trunk0(P * V(1 / 0.92, 1 / 0.98, 1)) * 0.92


C.beak, C.trunk = beak, trunk

# ---------- plumage (chickadee units) ----------
K = {
    'yellow': hexc(0xF4D218), 'yellowHi': hexc(0xF8E040), 'yellowDk': hexc(0xDCB410), 'back': hexc(0xE8C414), 'white': hexc(0xF2F0E8),
    'black': hexc(0x141210), 'blackHi': hexc(0x2C2824), 'bill': hexc(0xE8987A), 'billDk': hexc(0xC8786A),
    'leg': hexc(0xC4A08E), 'legHi': hexc(0xD6B4A2), 'claw': hexc(0x5A4A40), 'lid': hexc(0x3A3428),
}


def cap(Pm, R):
    """the black cap: the forehead and the front of the crown, down to the eye"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.0005 * (fbm(Pm * 1000, 2, 51) - 0.5)
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    D = Pm - C.EYE_C
    u = D @ C.EYE_UP
    over = sstep(-0.0006, 0.0006, u + 0.0014 + nz) * sstep(0.0402, 0.0418, z + nz) * sstep(0.0485, 0.047, z)
    return over * hd


def paint_with(P, N, c, KK, cap_k=1.0):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 300, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.0008, 0.003, np.abs(x))
    col = mix(np.tile(KK['yellow'], (n, 1)), KK['yellowHi'], (fid - 0.5) * 0.35)
    col = mix(col, KK['back'], sstep(0.1, 0.8, Nm[:, 1]) * sstep(0.04, 0.0, z) * 0.6)
    col = mix(col, KK['yellowDk'], sstep(0.3, 0.8, np.abs(Nm[:, 0])) * sstep(0.2, -0.3, Nm[:, 1]) * 0.25)
    # white under the tail and low on the belly behind the legs
    col = mix(col, KK['white'], sstep(-0.02, -0.03, z) * sstep(0.1, -0.5, Nm[:, 1]) * 0.95 + sstep(-0.7, -0.95, Nm[:, 1]) * sstep(0.0, -0.012, z) * 0.6)
    col = mix(col, col * 0.88, sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * 0.4 * pl['cov'] * mid)
    col *= (0.96 + 0.08 * n1)[:, None]
    col = mix(col, mix(np.tile(KK['black'], (n, 1)), KK['blackHi'], sstep(0.4, 0.9, Nm[:, 1]) * 0.25), cap(Pm, R) * cap_k)
    bl = R['bill']
    bcol = mix(np.tile(KK['bill'], (n, 1)), KK['billDk'], sstep(0.053, 0.0565, z) * 0.4)
    col = mix(col, bcol, bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(KK['leg'], (n, 1)), KK['legHi'], sstep(0.4, 0.9, fbm(Pm * 2400, 2, 34)) * 0.4), lg)
    col = mix(col, KK['claw'], R['claws'])
    col = mix(col, KK['lid'], R['lids'] * 0.9)
    rough = 0.7 + 0.06 * (n1 - 0.5) - 0.06 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.36, rough)
    rough = np.where(lg > 0.5, 0.55, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def paint(P, N, c):
    return paint_with(P, N, c, K)


# the chick: gray-olive down, paler underneath, a dark bill with the yellow gape
KB = {'down': hexc(0x7E7A62), 'downLt': hexc(0xA4A086), 'bill': hexc(0x6A5E50), 'gape': hexc(0xF2D040), 'leg': hexc(0xB8A090), 'lid': hexc(0x4A4636)}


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
    m['eye'].update({'iris': 0x1A120C, 'rim': 0x0E0A08})
    m['flat'] = 0xD8B820
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x3A3428}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser/median coverts,
# 4 tertials, 5 tail, 6 the marginal coverts at the bend of the wing (the boy's yellow shoulder), 7 coverts) ----------
def cells(pal):
    F_ = B.FeatherCell
    dk, edge, bar, cov, tl, sh = pal

    def prim(s, t, side):
        c = mix(np.tile(dk, (len(s), 1)), edge, sstep(0.6, 0.9, s) * 0.4 * sstep(0.2, 0.5, t))
        return mix(c, dk * 0.85, sstep(0.75, 1.0, t) * 0.3)

    def sec(s, t, side):
        # white outer edges and tips (the pale panel and the trailing edge)
        c = mix(np.tile(dk, (len(s), 1)), bar, sstep(0.55, 0.8, s) * 0.6)
        return mix(c, bar, sstep(0.88, 0.96, t) * 0.8)

    def gcov(s, t, side):
        # black with broad white tips: the lower wing bar
        return mix(np.tile(dk, (len(s), 1)), bar, sstep(0.66, 0.8, t))

    def mcov(s, t, side):
        # the median coverts: black with the upper wing bar (a buff-white tip in the girl)
        c = np.tile(dk, (len(s), 1))
        return mix(c, bar, sstep(0.6, 0.75, t) * 0.85)

    def tert(s, t, side):
        return mix(np.tile(dk, (len(s), 1)), bar, sstep(0.55, 0.85, np.abs(s)) * 0.85)

    def tail(s, t, side):
        # black, white patches on the inner webs toward the tip
        c = np.tile(tl, (len(s), 1))
        return mix(c, bar, sstep(0.0, -0.4, s) * sstep(0.45, 0.6, t) * sstep(0.95, 0.85, t) * 0.8)

    def lcov(s, t, side):
        return mix(np.tile(cov, (len(s), 1)), dk, np.full(len(s), 0.2, F))

    return [F_('flight', prim, w=0.6, outer=0.55, tip=0.36, shaft=sh),
            F_('round', sec, w=0.72, outer=0.85, tip=0.5, shaft=sh),
            F_('round', gcov, w=0.8, outer=0.9, tip=0.8, shaft=sh),
            F_('round', mcov, w=0.8, outer=0.9, tip=1.1, shaft=sh),
            F_('round', tert, w=0.76, outer=0.85, tip=0.7, shaft=sh),
            F_('flight', tail, w=0.62, outer=0.85, tip=0.45, shaft=sh),
            F_('round', lcov, w=0.78, outer=0.9, tip=0.9, shaft=sh),
            F_('round', lcov, w=0.8, outer=0.9, tip=0.8, shaft=sh)]


def _cells():
    # (the boy's lesser coverts are yellow: the "shoulder" patch)
    return cells((hexc(0x161412), hexc(0x4A4640), hexc(0xF2F0E8), hexc(0xE4C018), hexc(0x141210), hexc(0x0E0C0A)))


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x6E6A56), hexc(0x56523E)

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
