# round 20: ring-necked pheasant (the cock), on the hen's skeleton at 0.95 of her size (refit.py: chicken.py runs in a
# private copy, C; the shapes and paints here are in the hen's units, the game's SPEC.pheasant uses the same number).
# His own: a slimmer, longer body; a longer neck; a smaller, sleeker head with the fleshy red wattle round the eye
# raised on the face; a slimmer pale bill; no comb. Iridescent dark green head and upper neck with a purple sheen, the
# red face, a white ring round the neck, a copper-chestnut breast with a black crescent tip on every feather, golden
# flanks with black spots, a mottled back, a gray-green rump, pale gray-buff wing coverts, gray legs. The long barred
# tail, the wings and the ear tufts are the game's feather blades. The hen is pheasantf.py (her own colors on this
# mesh). The chick: buff down with dark stripes.
# Make it with: VOXEL=0.002 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py pheasant sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import local, local_n, mirror, groove, hexc, mix
import refit

ID = 'pheasant'
KS = 0.95
_M = sys.modules[__name__]
C = refit.load('chicken', ID + '_base')

# ---------- shape (hen units) ----------
C.BOUNDS = (V(-0.32, -0.001, -0.2), V(0.32, 0.45, 0.19))
C.PATCHES = [(V(0.0, 0.38, 0.11), V(0.03, 0.44, 0.188), 0.0006), (V(0.0, -0.001, -0.04), V(0.1, 0.016, 0.075), 0.0006)]
C.NECK2, C.HEAD, C.COMB = V(0, 0.36, 0.118), V(0, 0.412, 0.133), V(0, 0.426, 0.118)
C.EYE_C = V(0.0124, 0.4195, 0.142)
C.EYE_R = 0.0044
C.EYE_DIR = nrm([0.93, 0.12, 0.34])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0035
WATTLE = V(0.0118, 0.4165, 0.1445)
TRUNK = [
    (-0.168, 0.322, 0.306, 0.292, 0.014, 2.0, 2.0),
    (-0.148, 0.332, 0.296, 0.252, 0.036, 2.1, 2.0),
    (-0.115, 0.336, 0.282, 0.214, 0.054, 2.3, 2.2),
    (-0.072, 0.334, 0.268, 0.186, 0.064, 2.4, 2.3),
    (-0.022, 0.328, 0.26, 0.172, 0.067, 2.4, 2.4),
    (0.03, 0.32, 0.258, 0.174, 0.063, 2.4, 2.3),
    (0.07, 0.314, 0.262, 0.188, 0.054, 2.3, 2.2),
    (0.098, 0.31, 0.27, 0.212, 0.04, 2.2, 2.1),
    (0.114, 0.306, 0.278, 0.242, 0.023, 2.1, 2.0),
    (0.122, 0.302, 0.284, 0.266, 0.009, 2.0, 2.0),
]
# the hen's bill, slimmer and a little shorter, moved to the higher head
BEAK = [(0.1525 + (z - 0.146) * 0.72, t + 0.006, yw + 0.006, b + 0.006, w * 0.88, e1, e2) for z, t, yw, b, w, e1, e2 in C.BEAK]
C.TOMIUM = [(0.1525 + (z - 0.15) * 0.72, y + 0.006) for z, y in C.TOMIUM]
C.MOUTH = V(0.0, C.TOMIUM[-1][1] - 0.0005, BEAK[-1][0])
C.NOSTRIL = C.NOSTRIL + V(0, 0.006, 0.0065)


def trunk(P):
    """slimmer and longer than the hen's: a smaller breast, a long back sloping to the tail"""
    Q = mirror(P)
    d = loft(Q, TRUNK)
    d = smin(d, ellipsoid(Q, V(0, 0.238, 0.05), V(0.056, 0.062, 0.06)), 0.03)
    d = smin(d, ellipsoid(Q, V(0, 0.29, -0.14), V(0.038, 0.034, 0.04)), 0.022)
    d = smin(d, ellipsoid(Q, V(0.045, 0.262, -0.04), V(0.018, 0.028, 0.09)), 0.028)
    d = smin(d, ellipsoid(Q, V(0, 0.185, -0.028), V(0.048, 0.024, 0.068)), 0.028)
    return d


def neck(P):
    Q = mirror(P)
    return chain(Q, [V(0, 0.28, 0.078), V(0, 0.335, 0.104), V(0, 0.38, 0.122), V(0, 0.408, 0.13)], [0.042, 0.026, 0.0195, 0.0175], 0.012)


def head(P):
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.4175, 0.137), V(0.0132, 0.0138, 0.0185))
    d = smin(d, ellipsoid(Q, V(0, 0.415, 0.151), V(0.0098, 0.0102, 0.011)), 0.005)
    d = smin(d, ellipsoid(Q, V(0, 0.4125, 0.126), V(0.0128, 0.0145, 0.012)), 0.007)
    d = smin(d, ellipsoid(Q, V(0, 0.404, 0.146), V(0.0075, 0.007, 0.012)), 0.005)
    # the red wattle: a fleshy raised patch round the eye and down the cheek
    w = np.linalg.norm((Q - WATTLE) * V(1.6, 0.95, 0.85), axis=1)
    return d - 0.0013 * sstep(0.011, 0.006, w)


def beak(P):
    Q = mirror(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    d = loft(Q, BEAK)
    yt = C._tom_y(z)
    d = d + groove(y - yt, 0.0003, 0.0005) * sstep(0.154, 0.158, z)
    return d - 0.0003 * sstep(0.0025, 0.0, x) * sstep(yt + 0.003, yt + 0.007, y)


C.trunk, C.neck, C.head, C.beak = trunk, neck, head, beak
C.comb = C.wattles = lambda P: np.full(len(P), 1.0, F)
C.HEAD_BOX = (V(-0.04, 0.385, 0.1), V(0.04, 0.45, 0.19))
C.NECK_BOX = (V(-0.07, 0.24, 0.0), V(0.07, 0.425, 0.15))
C.EYE_BOX = (V(-0.03, 0.408, 0.13), V(0.03, 0.432, 0.156))
TRUNK_BOX = (V(-0.11, 0.14, -0.2), V(0.11, 0.36, 0.15))


def shape(P):
    d = local(P, *TRUNK_BOX, trunk)
    d = smin(d, local(P, *C.NECK_BOX, neck), 0.02)
    h = local(P, *C.HEAD_BOX, head)
    ca, li, ba = local_n(P, *C.EYE_BOX, C.eye_parts, 3)
    h = smin(h, li, 0.003)
    h = smax(h, -ca, 0.0008)
    h = smin(h, ba, 0.0004)
    h = smin(h, local(P, *C.HEAD_BOX, beak), 0.003)
    d = smin(d, h, 0.01)
    lg = smin(local(P, *C.LEG_BOX, C.drum), local(P, *C.LEG_BOX, C.tarsus), 0.007)
    ft, cl = local_n(P, *C.LEG_BOX, C.feet, 2)
    lg = smin(lg, smin(ft, cl, 0.0008), 0.004)
    d = smin(d, lg, 0.014)
    return smin(d, local(mirror(P), *C.ARM_BOX, C.arm), 0.01)


_parts0 = C.parts


def parts(P):
    c = _parts0(P)
    c['trunk'] = local(P, *TRUNK_BOX, trunk)
    return c


C.shape, C.parts = shape, parts


# ---------- skinning ----------
def _spine_u(P):
    y, z = P[:, 1], P[:, 2]
    ut = 1.5 + np.clip((z + 0.122) / 0.04, -1, 0)
    un = np.interp(y, [0.25, 0.29, 0.36, 0.412, 0.46], [1.5, 2.0, 3.0, 4.0, 5.0]).astype(F)
    yn = y - 0.29 - 0.7 * np.maximum(0, 0.075 - z)
    k = sstep(0.0, 0.02, yn)
    return ut * (1 - k) + un * k


C._spine_u = _spine_u
C.WCFG = dict(C.WCFG, spine_u=_spine_u, head_u=4.3)


# ---------- plumage (hen units) ----------
_size0 = C._size


def _size(P, N, R):
    return _size0(P, N, R) * 1.1


def _fshape(P):
    """the breast and flank feathers rounded, the back's and the rump's a little pointed"""
    y, z = P[:, 1], P[:, 2]
    pt = sstep(0.3, 0.33, y) * sstep(-0.02, -0.08, z)
    return (1 - 0.2 * pt).astype(F), (0.85 - 0.5 * pt).astype(F), (1 + 0.3 * pt).astype(F)


C._size, C._fshape = _size, _fshape

K = {
    'copper': hexc(0xA0501E), 'copperHi': hexc(0xB86A2E), 'gold': hexc(0xC08A3A), 'black': hexc(0x140E0A), 'green': hexc(0x123224),
    'greenHi': hexc(0x1E4A34), 'purple': hexc(0x2E1E44), 'white': hexc(0xEEEAE2), 'red': hexc(0xB8181A), 'redDk': hexc(0x8A1012),
    'back': hexc(0x6A4A2E), 'pale': hexc(0xC8B48C), 'rump': hexc(0x6E7A68), 'cov': hexc(0x8A846E), 'bill': hexc(0xD8CCA8),
    'billDk': hexc(0x9A8A6A), 'leg': hexc(0x8A8070), 'legDk': hexc(0x6A6254), 'claw': hexc(0x4A4036), 'lid': hexc(0x9A2018),
}


def _zones(Pm, Nm, R):
    """the head and upper neck (green), the white ring, the red wattle"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.0015 * (fbm(Pm * 300, 2, 51) - 0.5)
    hn = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1)
    yr = 0.338 + 0.25 * (z - 0.1)
    head = sstep(yr + 0.006, yr + 0.009, y + nz) * hn
    ring =sstep(yr - 0.002, yr + 0.001, y + nz) * sstep(yr + 0.0085, yr + 0.0055, y + nz) * hn
    w = np.linalg.norm((Pm - WATTLE) * V(1.6, 0.95, 0.85), axis=1)
    wat = sstep(0.0095, 0.0075, w + nz * 0.5) * np.clip(R['head'], 0, 1)
    return head, ring, wat


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    e, cov, fid = pl['e'], pl['cov'], pl['id']
    rel = np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)
    # copper-chestnut, golden on the flanks, every feather tipped with a black crescent (spots on the flanks)
    col = mix(np.tile(K['copper'], (n, 1)), K['copperHi'], sstep(-0.2, -0.7, Nm[:, 1]) * 0.35)
    flank = sstep(0.4, 0.8, np.abs(Nm[:, 0])) * sstep(0.04, -0.02, z) * sstep(0.29, 0.25, y)
    col = mix(col, K['gold'], flank * 0.7)
    tip = sstep(0.12 * cfa, 0.05 * cfa, e) * cov
    col = mix(col, K['black'], tip * (1 - flank * 0.5) * 0.9)
    col = mix(col, K['black'], flank * sstep(0.35, 0.15, rel) * sstep(0.1 * cfa, 0.3 * cfa, e) * sstep(0.5 * cfa, 0.35 * cfa, e) * cov * 0.9)
    # the mottled back: dark centers, pale edges; the gray-green rump
    back = sstep(0.1, 0.6, Nm[:, 1]) * sstep(0.06, -0.02, z)
    bk = mix(np.tile(K['back'], (n, 1)), K['pale'], sstep(0.6, 0.9, rel) * 0.6)
    bk = mix(bk, K['black'], sstep(0.35, 0.1, rel) * sstep(0.1 * cfa, 0.4 * cfa, e) * 0.8)
    col = mix(col, bk, back * 0.85)
    col = mix(col, K['rump'], sstep(-0.1, -0.14, z) * sstep(0.29, 0.31, y) * 0.8)
    # the folded wing's pale coverts
    wm = np.clip(R['arm'] + R['trunk'] * sstep(0.035, 0.06, x) * sstep(0.24, 0.26, y) * sstep(0.31, 0.29, y) * sstep(0.06, 0.03, z) * sstep(-0.14, -0.1, z), 0, 1)
    col = mix(col, mix(np.tile(K['cov'], (n, 1)), K['back'], sstep(0.4, 0.1, rel) * 0.5), wm * 0.8)
    col *= ((0.95 + 0.1 * fid) * (0.94 + 0.12 * n1))[:, None]
    # the green head and neck with a purple sheen, the white ring, the red wattle
    head, ring, wat = _zones(Pm, Nm, R)
    hcol = mix(np.tile(K['green'], (n, 1)), K['greenHi'], sstep(0.2, 0.8, Nm[:, 1]) * 0.5)
    hcol = mix(hcol, K['purple'], sstep(0.3, 0.8, fbm(Pm * 120, 2, 41)) * sstep(0.39, 0.37, y) * 0.6)
    col = mix(col, hcol, head)
    col = mix(col, K['white'], ring)
    col = mix(col, mix(np.tile(K['red'], (n, 1)), K['redDk'], sstep(0.4, 0.8, fbm(Pm * 900, 2, 31)) * 0.4), wat)
    bl = R['bill']
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billDk'], sstep(0.165, 0.153, z) * 0.5)
    col = mix(col, bcol, bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0035, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.45), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.8)
    rough = 0.7 + 0.06 * (n1 - 0.5) - 0.15 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(head > 0.5, 0.42, rough)
    rough = np.where(wat > 0.5, 0.55, rough)
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def detail(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    head, ring, wat = _zones(Pm, Nm, R)
    h = B.feather_height(pl, 0.045) * feath * (1 - wat)
    f1, _ = worley(Pm / 0.0005, 62)
    h -= 0.00003 * sstep(0.35, 0.0, f1) * wat
    h -= 0.000015 * sstep(0.5, 1.0, np.sin(Pm[:, 2] / 0.0006)) * R['bill']
    return h + C._leg_h(P, c, R)


KB = {'buff': hexc(0xB09060), 'pale': hexc(0xD0B888), 'dark': hexc(0x3A2818), 'bill': hexc(0xC8B090), 'leg': hexc(0xC8B090), 'claw': hexc(0xA89880)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0018, 72)
    col = mix(np.tile(KB['buff'], (n, 1)), KB['pale'], sstep(-0.2, -0.7, Nm[:, 1]) * 0.8)
    # dark stripes down the back and over the crown
    st = sstep(0.55, 0.85, np.cos(x / 0.012 * np.pi) * 0.5 + 0.5) * sstep(0.2, 0.7, Nm[:, 1])
    col = mix(col, KB['dark'], st * 0.75)
    col *= (0.76 + 0.36 * dn + 0.08 * tip)[:, None]
    col = mix(col, KB['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['claw'], R['claws'])
    col = mix(col, KB['dark'], R['lids'] * 0.5)
    rough = np.where(R['bill'] + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def _baby_body(Q):
    d = ellipsoid(Q, V(0, 0.25, -0.012), V(0.065, 0.078, 0.105))
    return smin(d, round_cone(Q, V(0, 0.29, 0.055), V(0, 0.4, 0.128), 0.034, 0.02), 0.035)


def baby_offset(P, N, c):
    return B.baby_shape(P, N, C._own(c), _baby_body, (V(0.042, 0.1, -0.008), V(0.04, 0.22, 0.01), 0.008, 1.25), C.SH + V(-0.022, -0.012, -0.01), (0.0035, 0.0045))


C.paint, C.detail, C.paint_baby, C.baby_offset = paint, detail, paint_baby, baby_offset
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xC0902A, 'irisR': 0.8, 'pupilR': 0.45, 'rim': 0x5A3A10, 'babyIris': 0x1E140E, 'babyLidCol': 0xB89A68})
    m.update({'flat': 0x8A4A22, 'rim': [0.12, 0.09, 0.06]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x9A2018}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 the long
# tail, 6 the tail coverts, 7 the ear tufts) ----------
def _cells():
    F_ = B.FeatherCell
    blk, brn, buff, olive, ch, cov, grn = hexc(0x1E140C), hexc(0x6A5038), hexc(0xC8B488), hexc(0x9A8458), hexc(0x9A4A22), hexc(0xA8A08A), hexc(0x123224)

    def barred(dark, light, nb, k=0.6):
        def fn(s, t, side):
            b = sstep(0.4, 0.7, np.sin(t * nb * np.pi * 2 + 0.8 * np.abs(s)) * 0.5 + 0.5)
            return mix(np.tile(dark, (len(s), 1)), light, b * k)
        return fn

    def gcov(s, t, side):
        c = mix(np.tile(cov, (len(s), 1)), brn, sstep(0.45, 0.1, np.abs(s)) * sstep(0.2, 0.5, t) * 0.6)
        return mix(c, buff, sstep(0.85, 0.95, t) * 0.5)

    def tail(s, t, side):
        c = mix(np.tile(olive, (len(s), 1)), ch, sstep(0.6, 1.0, np.abs(s)) * 0.6)
        b = sstep(0.55, 0.8, np.sin(t * 13 * np.pi * 2) * 0.5 + 0.5) * sstep(0.85, 0.3, np.abs(s))
        return mix(c, blk, b * 0.85)

    def tcov(s, t, side):
        return mix(np.tile(ch, (len(s), 1)), hexc(0x6E7A68), sstep(0.5, 0.0, t) * 0.6)

    def tuft(s, t, side):
        return mix(np.tile(grn, (len(s), 1)), hexc(0x2E1E44), sstep(0.4, 1.0, t) * 0.5)

    return [F_('flight', barred(brn, buff, 8), w=0.6, outer=0.55, tip=0.45, shaft=hexc(0x3A2A1A)),
            F_('round', barred(brn, buff, 6, 0.5), w=0.7, outer=0.8, tip=0.5, shaft=hexc(0x3A2A1A)),
            F_('round', gcov, w=0.8, outer=0.85, tip=0.85, shaft=hexc(0x5A4A3A)),
            F_('round', gcov, w=0.8, outer=0.9, tip=1.1, shaft=hexc(0x5A4A3A)),
            F_('flight', tail, w=0.5, outer=0.8, tip=0.55, shaft=hexc(0x4A3A22)),
            F_('round', tcov, w=0.75, outer=0.9, tip=0.8, shaft=hexc(0x5A3A1A)),
            F_('round', tcov, w=0.75, outer=0.9, tip=0.8, shaft=hexc(0x5A3A1A)),
            F_('flight', tuft, w=0.45, outer=0.9, tip=0.6, shaft=grn)]


def _baby_cells():
    F_ = B.FeatherCell
    b1, b2 = hexc(0xC8AA74), hexc(0x8A6A44)

    def dn(s, t, side):
        return mix(np.tile(b1, (len(s), 1)), b2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
FIX_D = 0.003   # (game meters)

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
