# round 20: the phoenix (Rosemary's bird of fire), on the bald eagle's body at 0.9 of its size (refit.py: eagle.py runs
# in a private copy, C; the shapes and paints here are in the eagle's units, the game's SPEC.phoenix uses the same k).
# A real-looking bird built like a long-tailed pheasant crossed with an eagle. Its own: a slimmer golden hooked bill
# (the eagle's lofts shorter and narrower), a lighter brow, a rounded crown with a low ridge where the game's golden
# crest feathers lie, a slimmer neck and body. Paint: a golden head and neck shading to flame orange, a scarlet breast
# and back with each feather edged gold (bright edges the game's feather glow picks up on the blades), crimson below and
# under the tail, gold coverts on the wing arm, orange-red feathered thighs, dark golden feet with black talons, a
# golden amber eye. The atlas: flame-orange flight feathers deepening to red at the tips with gold edges, long tail
# plumes gold to orange to scarlet to crimson with bright gold margins, gold coverts. The chick: fluffy golden orange
# down, its tail tips bright gold-white (they glow in the game).
# Make it with: VOXEL=0.0026 TRIS=6200 TEX=768 BLENDER_PY=... python3 tools/blender/make.py phoenix sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'phoenix'
KS = 0.9
_M = sys.modules[__name__]
C = refit.load('eagle', ID + '_base')

# ---------- shape (eagle units) ----------
_Z0, _Y0 = 0.232, 0.381


def _slim(tab):
    return [(_Z0 + (k[0] - _Z0) * 0.78, _Y0 + (k[1] - _Y0) * 0.86, _Y0 + (k[2] - _Y0) * 0.86, _Y0 + (k[3] - _Y0) * 0.86, k[4] * 0.8) + tuple(k[5:]) for k in tab]


C.UPPER = _slim(C.UPPER)
C.LOWER = _slim(C.LOWER)
C.TOMIUM = [(_Z0 + (z - _Z0) * 0.78, _Y0 + (y - _Y0) * 0.86) for z, y in C.TOMIUM]
C.CERE_Z = _Z0 + (0.258 - _Z0) * 0.78
C.NOSTRIL = V(0.0072, 0.3925, 0.2515)
C.MOUTH = V(0.0, 0.373, 0.279)
C.EYE_C = V(0.0335, 0.404, 0.2275)
C.EYE_R = 0.0094
C.LID_R = 0.0077
_brow0, _trunk0, _neck0 = C.brow, C.trunk, C.neck


def head(P):
    """the eagle's head with a rounded crown (no flat top) and a low ridge along the crown for the crest feathers"""
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.396, 0.2), V(0.041, 0.041, 0.055))
    d = smin(d, ellipsoid(Q, V(0.012, 0.382, 0.217), V(0.036, 0.032, 0.041)), 0.012)
    d = smin(d, ellipsoid(Q, V(0, 0.396, 0.234), V(0.025, 0.026, 0.023)), 0.01)
    return smin(d, ellipsoid(Q, V(0, 0.428, 0.198), V(0.011, 0.011, 0.04)), 0.012)


def brow(P):
    return _brow0(P) + 0.0018


def neck(P):
    return _neck0(P * V(1 / 0.9, 1, 1)) * 0.93


def trunk(P):
    return _trunk0(P * V(1 / 0.93, 1, 1)) * 0.95


C.head, C.brow, C.neck, C.trunk = head, brow, neck, trunk

# ---------- plumage (eagle units) ----------
K = {
    'gold': hexc(0xF2A42A), 'goldHi': hexc(0xFAD064), 'orange': hexc(0xEC6612), 'scarlet': hexc(0xDC2E18), 'red': hexc(0xB01A10),
    'crimson': hexc(0x860C14), 'crimsonDk': hexc(0x5A0810),
    'bill': hexc(0xE8B030), 'billHi': hexc(0xF8D878), 'billDk': hexc(0xA87418), 'cere': hexc(0xD89A28), 'lid': hexc(0x5A1408),
    'foot': hexc(0xC89428), 'footDk': hexc(0x8A6418), 'talon': hexc(0x141010),
}


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 30, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    relb = np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)
    mid = sstep(0.001, 0.005, np.abs(x)) * pl['cov']
    # body: scarlet above and on the breast, crimson below and under the tail
    below = sstep(0.0, -0.7, Nm[:, 1]) * sstep(0.26, 0.2, y)
    col = mix(np.tile(K['scarlet'], (n, 1)), K['red'], (fid - 0.5) * 0.5)
    col = mix(col, K['crimson'], below * 0.85)
    col = mix(col, K['crimson'], sstep(-0.14, -0.2, z) * sstep(0.1, -0.5, Nm[:, 1]) * R['trunk'])
    # the head and neck: gold on the head shading to flame orange down the neck and onto the breast
    a, b = V(0, 0.268, 0.112), V(0, 0.364, 0.178)
    t, _ = B.seg_t(Pm, a, b)
    rag = 0.1 * (fbm(Pm * V(60, 20, 60), 2, 41) - 0.5)
    up = np.clip(R['neck'] + R['trunk'], 0, 1) * sstep(0.08, 0.12, z + 0.3 * (y - 0.3))
    hd = np.clip(R['head'] + R['brow'] + R['lids'], 0, 1)
    fire = np.maximum(sstep(-0.3, 0.6, t + rag) * up, hd)
    col = mix(col, K['orange'], sstep(-0.3, 0.2, t + rag) * up)
    col = mix(col, K['gold'], np.maximum(sstep(0.25, 0.75, t + rag) * up, hd))
    # every feather edged bright gold (wider on the back and the wing arm), a darker base showing where they overlap
    edge = sstep(0.3 * cfa, 0.06 * cfa, -pl['a']) * sstep(0.15, 0.85, relb) + sstep(0.82, 0.98, relb) * 0.6
    back = np.clip(sstep(-0.1, 0.5, Nm[:, 1]) * R['trunk'] + R['arm'], 0, 1)
    col = mix(col, K['crimsonDk'], sstep(0.45 * cfa, 1.4 * cfa, -pl['a']) * 0.35 * mid * (1 - fire))
    col = mix(col, mix(np.tile(K['gold'], (n, 1)), K['goldHi'], fid * 0.5), np.clip(edge, 0, 1) * mid * (0.35 + 0.5 * back) * (1 - 0.6 * fire))
    # the wing arm: gold coverts
    col = mix(col, mix(np.tile(K['gold'], (n, 1)), K['orange'], sstep(0.4 * cfa, 1.3 * cfa, -pl['a']) * 0.5), R['arm'] * 0.85)
    # the thighs: orange-red
    col = mix(col, mix(np.tile(K['orange'], (n, 1)), K['scarlet'], fid * 0.6), R['drum'] * 0.9)
    col *= (0.93 + 0.14 * n1)[:, None]
    # the golden bill, darker at the cutting edge, the cere a deeper gold; dark red skin round the eye
    bl = R['bill']
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billHi'], sstep(0.2, 0.9, Nm[:, 1]) * 0.35)
    bcol = mix(bcol, K['billDk'], sstep(0.0015, 0.0, np.abs(y - C._tom_y(z))) * 0.6)
    bcol = mix(bcol, K['cere'], sstep(C.CERE_Z + 0.002, C.CERE_Z - 0.002, z) * sstep(0.38, 0.386, y))
    col = mix(col, bcol, bl)
    de = np.linalg.norm(Pm - C.EYE_C, axis=1)
    col = mix(col, K['lid'], R['lids'] * sstep(C.EYE_R + 0.0024, C.EYE_R + 0.0008, de) * 0.8)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, nrm([0, -1, 0.15]), 0.004, 43)[1]
    rh, rg = B.reticulate(Pm, 0.0018, 44)
    col = mix(col, mix(np.tile(K['foot'], (n, 1)), K['footDk'], sc * 0.35 + rg * 0.3), lg)
    col = mix(col, K['talon'], R['claws'])
    rough = 0.6 + 0.06 * (n1 - 0.5) - 0.1 * edge * mid
    rough = np.where(bl > 0.5, 0.3, rough)
    rough = np.where(lg > 0.5, 0.45, rough)
    rough = np.where(R['claws'] > 0.5, 0.28, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


KB = {'down': hexc(0xEC8A28), 'downLt': hexc(0xF6B450), 'head': hexc(0xF4A838), 'bill': hexc(0xD8B070), 'foot': hexc(0xD8B060), 'talon': hexc(0x4A3A2A)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    z = Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0028, 81)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downLt'], tip * 0.4 + sstep(0.0, 0.8, Nm[:, 1]) * 0.2)
    col = mix(col, KB['head'], np.clip(R['head'] + R['brow'], 0, 1) * 0.6)
    col *= (0.84 + 0.26 * dn)[:, None]
    bl = R['bill']
    col = mix(col, KB['bill'], bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['foot'], lg)
    col = mix(col, KB['talon'], R['claws'])
    col = mix(col, KB['down'] * 0.7, R['lids'] * 0.7)
    rough = np.where(bl + lg > 0.5, 0.45, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0xFFCC38, 'irisR': 0.9, 'pupilR': 0.36, 'rim': 0x8A4A08, 'lidCol': 0x5A1408, 'babyIris': 0x3A2010, 'babyLidCol': 0xD07020})
    m.update({'flat': 0xD8401C, 'rim': [0.25, 0.1, 0.04]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x5A1408}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 tail plumes, 6 the long streamers and the crest, 7 coverts) ----------
def _cells():
    F_ = B.FeatherCell
    gold, goldHi, orange, scarlet, red, crimson = hexc(0xF6C040), hexc(0xFFE89A), hexc(0xF07818), hexc(0xDC2E18), hexc(0xB01A10), hexc(0x860C14)

    def grad(stops, edge=0.0, ew=0.8):
        """a color running along the feather (stops: (t, color) from the root to the tip), its margins bright gold"""
        ts = [s[0] for s in stops]

        def fn(s, t, side):
            c = np.tile(stops[0][1], (len(s), 1))
            for i in range(1, len(stops)):
                c = mix(c, stops[i][1], sstep(ts[i - 1], ts[i], t))
            if edge:
                c = mix(c, goldHi, sstep(ew, ew + 0.15, np.abs(s)) * edge * sstep(0.1, 0.3, t))
            return c
        return fn

    return [F_('flight', grad([(0.0, gold), (0.35, orange), (0.8, scarlet), (1.0, red)], 0.7), w=0.55, outer=0.55, tip=0.5, shaft=hexc(0xF8D070)),
            F_('round', grad([(0.0, gold), (0.3, orange), (0.85, scarlet)], 0.8, 0.75), w=0.74, outer=0.8, tip=0.55, shaft=hexc(0xF8D070)),
            F_('round', grad([(0.0, orange), (0.5, gold), (1.0, goldHi)], 0.6), w=0.8, outer=0.85, tip=0.8, shaft=hexc(0xF8D070)),
            F_('round', grad([(0.0, orange), (0.6, gold)], 0.5), w=0.8, outer=0.9, tip=1.1, shaft=hexc(0xF8D070)),
            F_('round', grad([(0.0, orange), (0.5, scarlet), (0.95, gold)], 0.8, 0.7), w=0.76, outer=0.85, tip=0.7, shaft=hexc(0xF8D070)),
            F_('flight', grad([(0.0, gold), (0.25, orange), (0.6, scarlet), (1.0, crimson)], 1.0, 0.7), w=0.6, outer=0.9, tip=0.35, shaft=hexc(0xFFE08A)),
            F_('curl', grad([(0.0, goldHi), (0.4, gold), (0.75, orange), (1.0, scarlet)], 1.0, 0.6), w=0.5, outer=0.9, tip=0.5, shaft=hexc(0xFFF0B0)),
            F_('round', grad([(0.0, orange), (0.55, gold), (1.0, goldHi)], 0.5), w=0.8, outer=0.9, tip=0.8, shaft=hexc(0xF8D070))]


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2, hot = hexc(0xEC8A28), hexc(0xD86C18), hexc(0xFFEC9A)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)

    def tailtip(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), hot, sstep(0.35, 0.7, t))
    return [F_('down', dn)] * 5 + [F_('down', tailtip)] * 2 + [F_('down', dn)]


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
