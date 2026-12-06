# round 20: budgerigar (the boy, wild colors), on the cockatiel's body at 0.6 of its size (refit.py: cockatiel.py runs in
# a private copy, C; its shapes are in the macaw's units (KS 0.42), and refit.api adds this species' 0.6 on the way out;
# the game's SPEC.budgie is scaleBird(SPEC.cockatiel(), 0.6)). Its own shape: no crest ridge, a smaller beak with the
# cere, a fleshy band over its base. Green, a yellow mask over the forehead, the face and the throat, fine black wavy
# bars on yellow from the crown down the nape onto the back (each feather black with a yellow edge, bolder on the back),
# small violet-blue cheek patches and three black spots on each side of the throat, a blue cere, a pale olive-horn beak,
# gray-pink feet. Feather atlas: flight feathers green outside and dark inside with a yellow band, black coverts edged
# yellow (the scalloped wing), a long blue tail. The chick: gray-white down. The girl is budgief.py (a tan cere).
# Make it with: VOXEL=0.00045 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py budgie
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'budgie'
KS = 0.6
_M = sys.modules[__name__]
C = refit.load('cockatiel', ID + '_base')

# ---------- shape (macaw units, as cockatiel.py) ----------
C.BEAK_S = 0.46
C.MOUTH = C.BEAK_B + (V(0.0, 0.343, 0.177) - C.BEAK_B) * C.BEAK_S
CERE_C, CERE_R = V(0.0, 0.3915, 0.1285), V(0.0105, 0.0058, 0.0062)


def m_head(Q):
    """the cockatiel's round head without the crest ridge, a flatter forehead, and the cere over the beak's base"""
    d = ellipsoid(Q, V(0, 0.388, 0.099), V(0.0335, 0.0365, 0.0395))
    d = smin(d, ellipsoid(Q, V(0, 0.398, 0.117), V(0.026, 0.027, 0.022)), 0.01)
    d = smin(d, ellipsoid(Q, V(0.011, 0.374, 0.108), V(0.026, 0.026, 0.028)), 0.01)
    return smin(d, ellipsoid(Q, CERE_C, CERE_R), 0.003)


C.m_head = m_head

# ---------- plumage (macaw units) ----------
K = {
    'green': hexc(0x58B23A), 'greenHi': hexc(0x6CC448), 'greenDk': hexc(0x3E8C2A), 'yellow': hexc(0xF2E046), 'yellowDk': hexc(0xD8C432),
    'black': hexc(0x141410), 'violet': hexc(0x4A4AB8), 'violetHi': hexc(0x6464CC),
    'cere': hexc(0x3A68C8), 'cereHi': hexc(0x5A86D8), 'beak': hexc(0xC8BC86), 'beakDk': hexc(0x8E8458),
    'foot': hexc(0x9C94A4), 'footHi': hexc(0xB4ACBA), 'claw': hexc(0x3A3638), 'lid': hexc(0x8A8462),
}


def marks(Pm, Nm, R, pl):
    """the yellow mask, the barred crown, nape and back, the cheek patches, the throat spots, the cere (macaw units,
    mirrored points)"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    w = fbm(Pm * 90, 2, 21) - 0.5
    hd = np.clip(R['head'] + R['lids'] + R['neck'] * sstep(0.33, 0.36, y), 0, 1)
    # the yellow mask: the face in front of a line from the crown down behind the eye, and the throat
    mask = sstep(0.096, 0.108, z + 0.35 * (y - 0.39) + 0.004 * w) * hd
    mask = np.maximum(mask, sstep(0.36, 0.345, y) * sstep(0.1, 0.112, z) * hd)
    # the barred area: the crown behind the mask, the nape, the neck's back and the back down to the wings
    up = sstep(-0.35, 0.15, Nm[:, 1] - 0.4 * Nm[:, 2])
    bar_z = np.clip(R['head'] + R['lids'] + R['neck'] + R['trunk'] * sstep(0.2, 0.23, y) * sstep(-0.04, 0.02, z), 0, 1)
    barred = up * bar_z * (1 - mask)
    # each feather black with a yellow (on the back, yellow-green) edge
    c = np.maximum(pl['c'], 1e-4)
    band = sstep(0.12 * c, 0.3 * c, -pl['a']) * pl['cov']
    # the violet-blue cheek patch, low on the cheek behind the beak
    dch = np.linalg.norm((Pm - V(0.0262, 0.3612, 0.1172)) * V(1.2, 1.0, 1.0), axis=1)
    cheek = sstep(0.0072, 0.0056, dch + 0.0004 * w) * hd
    # three black spots along the lower edge of the yellow throat on each side (the outer one under the cheek patch)
    spots = np.zeros(len(Pm), F)
    for c0 in (V(0.0105, 0.3448, 0.1225), V(0.0188, 0.3482, 0.1192), V(0.0262, 0.3522, 0.1142)):
        spots = np.maximum(spots, sstep(0.0036, 0.0026, np.linalg.norm(Pm - c0, axis=1)))
    spots = spots * hd
    cere = sstep(0.0012, 0.0, np.linalg.norm((Pm - CERE_C) / CERE_R, axis=1) - 1.0) * np.clip(R['head'] + R['bill'], 0, 1)
    return mask, barred, band, cheek, spots, cere


def paint_with(P, N, c, KK):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    col = mix(np.tile(KK['green'], (n, 1)), KK['greenHi'], sstep(-0.1, -0.7, Nm[:, 1]) * 0.35 + (fid - 0.5) * 0.15)
    col = mix(col, KK['greenDk'], sstep(-0.1, -0.13, z) * sstep(0.21, 0.18, y) * 0.5)
    col = mix(col, KK['greenDk'], sstep(0.45 * cfa, 1.2 * cfa, -pl['a']) * 0.2 * pl['cov'])
    mask, barred, band, cheek, spots, cere = marks(Pm, Nm, R, pl)
    # the barred crown and nape: yellow ground, black bars; on the back the edges turn yellow-green
    edge = mix(np.tile(KK['yellow'], (n, 1)), KK['greenHi'] * 0.5 + KK['yellow'] * 0.5, sstep(0.3, 0.24, y) * 0.8)
    bcol = mix(edge, KK['black'], band)
    col = mix(col, bcol, barred)
    ycol = mix(np.tile(KK['yellow'], (n, 1)), KK['yellowDk'], sstep(-0.2, -0.7, Nm[:, 1]) * 0.3 + (fid - 0.5) * 0.12)
    col = mix(col, ycol, mask)
    col = mix(col, mix(np.tile(KK['violet'], (n, 1)), KK['violetHi'], (fid - 0.5) * 0.4), cheek)
    col = mix(col, KK['black'], spots)
    col *= (0.95 + 0.1 * n1)[:, None]
    bl = R['bill']
    bcol2 = mix(np.tile(KK['beak'], (n, 1)), KK['beakDk'], sstep(0.136, 0.124, z) * 0.4 + sstep(0.146, 0.152, z) * 0.3)
    col = mix(col, bcol2, bl * (1 - cere))
    col = mix(col, mix(np.tile(KK['cere'], (n, 1)), KK['cereHi'], sstep(0.2, 0.8, Nm[:, 1]) * 0.3), cere)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(KK['foot'], (n, 1)), KK['footHi'], sstep(0.4, 0.9, fbm(Pm * 300, 2, 34)) * 0.4), lg)
    col = mix(col, KK['claw'], R['claws'])
    col = mix(col, KK['lid'], R['lids'] * 0.85)
    rough = 0.68 + 0.06 * (n1 - 0.5) - 0.08 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.42, rough)
    rough = np.where(cere > 0.5, 0.5, rough)
    rough = np.where(lg > 0.5, 0.6, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def paint(P, N, c):
    return paint_with(P, N, c, K)


# the chick: gray-white down in tufts over pink skin, a pale pink beak
KB = {'down': hexc(0xD6D6D2), 'downLt': hexc(0xEEEEEA), 'skin': hexc(0xE6AEA2), 'beak': hexc(0xE0CCC0), 'beakDk': hexc(0xB8A498), 'foot': hexc(0xD8B4AC)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    dn, tip = B.down(Pm, fl, Nm, 0.0016, 76)
    tufts = sstep(0.42, 0.62, fbm(Pm * 160, 2, 77))
    cover = np.clip(sstep(0.2, 0.5, dn) * (0.5 + 0.5 * tufts) - 0.3 * np.clip(R['head'] + R['neck'], 0, 1) * (1 - tufts), 0, 1)
    col = mix(np.tile(KB['skin'], (len(P), 1)), mix(np.tile(KB['down'], (len(P), 1)), KB['downLt'], tip * 0.6), cover)
    bl = R['bill']
    col = mix(col, mix(np.tile(KB['beak'], (len(P), 1)), KB['beakDk'], sstep(0.146, 0.152, Pm[:, 2]) * 0.6), bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['claws'], 0, 1)
    col = mix(col, KB['foot'], lg)
    rough = np.where(bl + lg > 0.5, 0.5, 0.85)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x1A1410, 'irisR': 0.95, 'pupilR': 0.62, 'rim': 0x8A8262, 'babyIris': 0x1A120C})
    m['flat'] = 0x60B040
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x8A8462}


# ---------- feather blades (the cockatiel's cell order: 0 primaries, 1 secondaries and tertials, 2 greater and lesser
# coverts, 3 primary and tail coverts, 4 the tail's middle feathers, 5 its outer feathers, 6 the crest (none), 7 marginal
# coverts) ----------
def _vn(s, t, base, edge, k=0.5):
    return mix(np.tile(base, (len(s), 1)), edge, sstep(0.55, 1.0, np.abs(s)) * k)


def cells(pal):
    F_ = B.FeatherCell
    gr, dk, yl, bl, bld, sh = pal

    def prim(s, t, side):
        # dark, the outer web green, a pale yellow band across the middle (seen in flight)
        c = mix(np.tile(dk, (len(s), 1)), gr, sstep(0.1, 0.4, s) * 0.85)
        return mix(c, yl, sstep(0.36, 0.42, t) * sstep(0.56, 0.5, t) * sstep(0.1, -0.2, s) * 0.8)

    def sec(s, t, side):
        c = mix(np.tile(dk, (len(s), 1)), gr, sstep(0.0, 0.35, s) * 0.8)
        return mix(c, yl, sstep(0.88, 0.95, t) * 0.5)

    def cov(s, t, side):
        # black with a broad yellow edge: the scalloped wing
        return mix(np.tile(hexc(0x161612), (len(s), 1)), yl, sstep(0.5, 0.75, np.abs(s)) * 0.9 + sstep(0.8, 0.92, t) * 0.9)

    def tcov(s, t, side):
        return _vn(s, t, gr, bl, 0.5)

    def tail(s, t, side):
        return mix(_vn(s, t, bl, bld, 0.4), bld, sstep(0.6, 1.0, t) * 0.4)

    def touter(s, t, side):
        # blue-green with a yellow patch across the inner web
        c = _vn(s, t, bl * 0.6 + gr * 0.4, bld, 0.4)
        return mix(c, yl, sstep(0.2, 0.3, t) * sstep(0.55, 0.45, t) * sstep(0.0, -0.3, s) * 0.8)

    return [F_('flight', prim, w=0.55, outer=0.45, tip=0.25, shaft=sh),
            F_('round', sec, w=0.72, outer=0.8, tip=0.45, shaft=sh),
            F_('round', cov, w=0.8, outer=0.85, tip=0.8, shaft=sh),
            F_('round', tcov, w=0.8, outer=0.9, tip=1.0, shaft=sh),
            F_('flight', tail, w=0.5, outer=0.9, tip=0.25, shaft=sh),
            F_('flight', touter, w=0.55, outer=0.9, tip=0.3, shaft=sh),
            F_('flight', tcov, w=0.42, outer=0.9, tip=0.3, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=0.9, shaft=sh)]


def _cells():
    return cells((hexc(0x4C9C34), hexc(0x2A3A28), hexc(0xF0DE48), hexc(0x2A4CA8), hexc(0x1C2E70), hexc(0x1A1E1A)))


def _baby_cells():
    F_ = B.FeatherCell
    y1, y2 = hexc(0xDCDCD8), hexc(0xC4C4C0)

    def dn(s, t, side):
        return mix(np.tile(y1, (len(s), 1)), y2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
