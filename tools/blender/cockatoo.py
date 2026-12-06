# round 20: sulphur-crested cockatoo (the boy), on the cockatiel's body at 1.6 of its size (refit.py: cockatiel.py runs
# in a private copy, C; its shapes are in the macaw's units (KS 0.42), and refit.api adds this species' 1.6 on the way
# out; the game's SPEC.cockatoo is scaleBird(SPEC.cockatiel(), 1.6)). Its own shape: a big deep hooked beak (the macaw's
# at 0.78 instead of the cockatiel's 0.55), no crest ridge (its crest is the game's feather blades lying flat on the
# crown), a fuller head and chest. White, a faint yellow wash on the cheeks, a bare pale blue ring round the dark eye, a
# dark gray beak, dark gray feet. Feather atlas: white flight feathers washed yellow underneath toward the base, white
# coverts, a short white tail washed yellow, the long yellow crest feathers. The chick: white down in tufts over pink
# skin, a pale beak. The girl (cockatoof.py) has reddish brown eyes; her json takes everything else from the boy's.
# Make it with: VOXEL=0.0013 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py cockatoo
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, fbm, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'cockatoo'
KS = 1.6
_M = sys.modules[__name__]
C = refit.load('cockatiel', ID + '_base')

# ---------- shape (macaw units, as cockatiel.py) ----------
C.BEAK_S = 0.78
C.MOUTH = C.BEAK_B + (V(0.0, 0.343, 0.177) - C.BEAK_B) * C.BEAK_S
_trunk0 = C.m_trunk


def m_head(Q):
    """the cockatiel's round head without the crest ridge, a little fuller over the eyes and at the cheeks"""
    d = ellipsoid(Q, V(0, 0.388, 0.099), V(0.0355, 0.0385, 0.04))
    d = smin(d, ellipsoid(Q, V(0, 0.4, 0.116), V(0.028, 0.029, 0.023)), 0.01)
    d = smin(d, ellipsoid(Q, V(0.012, 0.372, 0.108), V(0.028, 0.028, 0.029)), 0.01)
    return d


def m_trunk(Q):
    """a fuller chest"""
    return smin(_trunk0(Q), ellipsoid(Q, V(0, 0.19, 0.062), V(0.056, 0.062, 0.058)), 0.02)


C.m_head, C.m_trunk = m_head, m_trunk
# (the bigger beak reaches past the cockatiel's head box and face patch)
C.HEAD_BOX = (V(-0.05, 0.3, 0.05), V(0.05, 0.44, 0.19))
C.BOUNDS = (V(-0.33, -0.001, -0.17) * C.KS, V(0.33, 0.45, 0.21) * C.KS)
C.PATCHES = [(V(0.0, 0.3, 0.08) * C.KS, V(0.048, 0.44, 0.19) * C.KS, 0.0003), C.PATCHES[1]]

# ---------- plumage (macaw units) ----------
K = {
    'white': hexc(0xF4F2EC), 'whiteSh': hexc(0xDCD9D0), 'whiteDk': hexc(0xC8C4BA), 'wash': hexc(0xF2E6A0),
    'ring': hexc(0xB8D4E8), 'ringDk': hexc(0x98B8D0), 'beak': hexc(0x2E2C30), 'beakHi': hexc(0x48464C),
    'foot': hexc(0x5E5C62), 'footHi': hexc(0x76747A), 'claw': hexc(0x262428), 'lid': hexc(0xA8C4D8),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    col = mix(np.tile(K['white'], (n, 1)), K['whiteSh'], sstep(-0.1, -0.8, Nm[:, 1]) * 0.45 + (fid - 0.5) * 0.08)
    col = mix(col, K['whiteDk'], sstep(0.45 * cfa, 1.2 * cfa, -pl['a']) * 0.18 * pl['cov'])
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    # a faint yellow wash on the ear coverts, behind and below the eye
    dch = np.linalg.norm((Pm - V(0.03, 0.384, 0.096)) * V(1.0, 1.1, 0.9), axis=1)
    col = mix(col, K['wash'], sstep(0.02, 0.008, dch) * hd * 0.55)
    # yellow under the tail
    col = mix(col, K['wash'], sstep(-0.1, -0.13, z) * sstep(0.2, 0.18, y) * 0.5)
    col *= (0.96 + 0.08 * n1)[:, None]
    # the bare pale blue ring of skin round the eye
    D = Pm - C.EYE_C
    s, u, g = D @ C.EYE_SIDE, D @ C.EYE_UP, D @ C.EYE_DIR
    r = np.sqrt(s * s + u * u)
    ring = sstep(C.EYE_R + 0.0062, C.EYE_R + 0.0046, r) * sstep(-0.006, -0.002, g) * hd
    col = mix(col, mix(np.tile(K['ring'], (n, 1)), K['ringDk'], sstep(C.EYE_R + 0.002, C.EYE_R + 0.005, r) * 0.4), ring)
    bl = R['bill']
    bcol = mix(np.tile(K['beak'], (n, 1)), K['beakHi'], sstep(0.3, 0.9, Nm[:, 1]) * 0.25)
    col = mix(col, bcol, bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(K['foot'], (n, 1)), K['footHi'], sstep(0.4, 0.9, fbm(Pm * 300, 2, 34)) * 0.4), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.85)
    rough = 0.72 + 0.06 * (n1 - 0.5) - 0.06 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.4, rough)
    rough = np.where(ring > 0.5, 0.5, rough)
    rough = np.where(lg > 0.5, 0.6, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


# the chick: white down in tufts over pink skin, a pale gray beak
KB = {'down': hexc(0xF2F0EC), 'downLt': hexc(0xFAF8F4), 'skin': hexc(0xE8B0A6), 'beak': hexc(0xC8C0BC), 'beakDk': hexc(0x9A928E), 'foot': hexc(0xC8ACA6)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    dn, tip = B.down(Pm, fl, Nm, 0.0016, 76)
    tufts = sstep(0.42, 0.62, fbm(Pm * 160, 2, 77))
    cover = np.clip(sstep(0.2, 0.5, dn) * (0.45 + 0.55 * tufts) - 0.35 * np.clip(R['head'] + R['neck'], 0, 1) * (1 - tufts), 0, 1)
    col = mix(np.tile(KB['skin'], (len(P), 1)), mix(np.tile(KB['down'], (len(P), 1)), KB['downLt'], tip * 0.6), cover)
    bl = R['bill']
    col = mix(col, mix(np.tile(KB['beak'], (len(P), 1)), KB['beakDk'], sstep(0.15, 0.16, Pm[:, 2]) * 0.6), bl)
    lg = np.clip(R['tarsus'] + R['toes'] + R['claws'], 0, 1)
    col = mix(col, KB['foot'], lg)
    rough = np.where(bl + lg > 0.5, 0.5, 0.85)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x120E0C, 'irisR': 0.95, 'pupilR': 0.6, 'rim': 0x6A8CA8, 'babyIris': 0x1A120C, 'babyLidCol': 0xD8B0A4})
    m['flat'] = 0xEAE8E0
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0xA8C4D8}


# ---------- feather blades (the cockatiel's cell order: 0 primaries, 1 secondaries and tertials, 2 greater and lesser
# coverts, 3 primary and tail coverts, 4 and 5 the tail, 6 the crest, 7 marginal coverts) ----------
def _vn(s, t, base, edge, k=0.5):
    return mix(np.tile(base, (len(s), 1)), edge, sstep(0.55, 1.0, np.abs(s)) * k)


def _cells():
    F_ = B.FeatherCell
    wh, whd, sh, yl, yld = hexc(0xF4F2EC), hexc(0xD6D2C8), hexc(0xC8C4BA), hexc(0xF4D428), hexc(0xD8B418)
    wash = hexc(0xF4E48A)

    def flight(s, t, side):
        # white, washed sulphur yellow on the inner web toward the base (the yellow under the wings)
        c = _vn(s, t, wh, whd, 0.35)
        return mix(c, wash, sstep(0.1, -0.4, s) * sstep(0.7, 0.3, t) * 0.75)

    def cov(s, t, side):
        return _vn(s, t, wh, whd, 0.35)

    def tail(s, t, side):
        c = _vn(s, t, wh, whd, 0.35)
        return mix(c, wash, sstep(0.75, 0.25, t) * 0.7)

    def crest(s, t, side):
        # long narrow sulphur yellow feathers, paler at the base where the white shows
        c = _vn(s, t, yl, yld, 0.4)
        return mix(c, wash, sstep(0.25, 0.0, t) * 0.6)

    return [F_('flight', flight, w=0.6, outer=0.5, tip=0.35, shaft=sh),
            F_('round', flight, w=0.74, outer=0.8, tip=0.5, shaft=sh),
            F_('round', cov, w=0.8, outer=0.85, tip=0.8, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=1.0, shaft=sh),
            F_('round', tail, w=0.62, outer=0.9, tip=0.6, shaft=sh),
            F_('round', tail, w=0.62, outer=0.9, tip=0.6, shaft=sh),
            F_('flight', crest, w=0.36, outer=0.9, tip=0.22, shaft=hexc(0xC8A818)),
            F_('round', cov, w=0.8, outer=0.9, tip=0.9, shaft=sh)]


def _baby_cells():
    F_ = B.FeatherCell
    y1, y2 = hexc(0xF4F2EE), hexc(0xE4E2DC)

    def dn(s, t, side):
        return mix(np.tile(y1, (len(s), 1)), y2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
