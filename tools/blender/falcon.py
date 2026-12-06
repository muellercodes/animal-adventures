# round 20: peregrine falcon, on the bald eagle's body at 0.5 of its size (refit.py: eagle.py runs in a private copy, C;
# the shapes and paints here are in the eagle's units, the game's SPEC.falcon uses the same k). Its own: a short, deep,
# strongly hooked bill (the eagle's lofts shortened) over a yellow cere with a round nostril, a broad rounded head with
# a big dark eye in a wide bare yellow ring, a small brow, slimmer toes with curved black talons. Slate blue-gray above
# with darker bars on every feather, the black helmet over the crown and nape and a broad black moustache down from the
# eye, white cheeks and throat, white underparts finely barred black (spotted on the upper breast), barred white
# thighs, yellow feet. The eyass: white down.
# Make it with: VOXEL=0.0014 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py falcon sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import mirror, groove, hexc, mix
import refit

ID = 'falcon'
KS = 0.5
_M = sys.modules[__name__]
C = refit.load('eagle', ID + '_base')

# ---------- shape (eagle units) ----------
# the bill: the eagle's lofts 0.6 as long, the hook dropping 0.85 as far (short, deep and strongly hooked)
_Z0, _Y0 = 0.232, 0.381


def _short(tab):
    return [(_Z0 + (k[0] - _Z0) * 0.6, _Y0 + (k[1] - _Y0) * 0.85, _Y0 + (k[2] - _Y0) * 0.85, _Y0 + (k[3] - _Y0) * 0.85, k[4] * 0.95) + tuple(k[5:]) for k in tab]


C.UPPER = _short(C.UPPER)
C.LOWER = _short(C.LOWER)
C.TOMIUM = [(_Z0 + (z - _Z0) * 0.6, _Y0 + (y - _Y0) * 0.85) for z, y in C.TOMIUM]
C.CERE_Z = _Z0 + (0.258 - _Z0) * 0.6
C.NOSTRIL = V(0.0078, 0.3925, 0.2435)
C.MOUTH = V(0.0, 0.3735, 0.268)
# a bigger, darker eye set in a wide bare ring
C.EYE_C = V(0.035, 0.4035, 0.2275)
C.EYE_R = 0.0104
C.LID_R = 0.0085
C.EYE_DIR = nrm([0.66, 0.05, 0.75])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.TOES = [dict(t, len=t['len'] * 1.12, r=t['r'] * 0.78, r1=t['r1'] * 0.78, claw=t['claw'] * 0.8, clawR=t['clawR'] * 0.75) for t in C.TOES]
_brow0, _trunk0 = C.brow, C.trunk


def head(P):
    """a broad, rounded head (no flat crown), full cheeks, the forehead running into the cere"""
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.398, 0.198), V(0.047, 0.045, 0.054))
    d = smin(d, ellipsoid(Q, V(0.013, 0.383, 0.213), V(0.04, 0.034, 0.04)), 0.012)
    d = smin(d, ellipsoid(Q, V(0, 0.398, 0.226), V(0.027, 0.027, 0.022)), 0.01)
    return d


def brow(P):
    """a small ridge over the eye"""
    return _brow0(P * V(1, 1, 1)) + 0.0022


def trunk(P):
    """a compact, deep-chested body"""
    return _trunk0(P * V(1 / 0.95, 1, 1)) * 0.97


C.head, C.brow, C.trunk = head, brow, trunk

# ---------- plumage (eagle units) ----------
K = {
    'slate': hexc(0x56616E), 'slateHi': hexc(0x6E7A88), 'slateDk': hexc(0x2C333C), 'black': hexc(0x17191C), 'blackHi': hexc(0x262A30),
    'white': hexc(0xF3F1EA), 'whiteSh': hexc(0xD8D4CA), 'buff': hexc(0xEDE2CC), 'bar': hexc(0x26282C),
    'bill': hexc(0x6E7A8C), 'billHi': hexc(0x98A4B4), 'billTip': hexc(0x16181C), 'cere': hexc(0xF2C232), 'ring': hexc(0xF0C030),
    'foot': hexc(0xF2C43C), 'footDk': hexc(0xC89A2A), 'talon': hexc(0x101012),
}


def _helmet(Pm, R):
    """the black helmet (crown, nape and the broad moustache below the eye) on the head and the upper neck"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    ex, ey, ez = C.EYE_C
    hd = np.clip(R['head'] + R['brow'] + R['lids'] + R['neck'], 0, 1)
    rag = 0.004 * (fbm(Pm * 120, 2, 51) - 0.5)
    crown = sstep(ey - 0.016, ey - 0.008, y + rag + 0.25 * np.maximum(0, z - ez))
    nape = sstep(0.19, 0.175, z + rag) * sstep(0.33, 0.35, y)
    # the moustache: a broad wedge hanging down from under the eye, a little forward at the bottom
    zc = ez - 0.004 + 0.12 * (ey - y)
    must = sstep(0.011, 0.006, np.abs(z - zc) + rag) * sstep(0.338, 0.352, y) * sstep(0.012, 0.022, np.abs(x))
    return np.clip(np.maximum(np.maximum(crown, nape), must) * hd, 0, 1)


def _bars(pl, cfa, n, w):
    """dark bars across each feather (n bars along it, w their width as a share)"""
    q = (-pl['a']) / (cfa * 1.3) * n
    return sstep(w + 0.12, w, np.abs(q - np.floor(q) - 0.5) * 2) * sstep(-0.2, 0.3, -pl['a'] / cfa)


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 30, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.001, 0.005, np.abs(x)) * pl['cov']
    body = np.clip(R['trunk'] + R['neck'] + R['arm'], 0, 1)
    # above: slate blue-gray, each feather barred darker with a dark shaft streak, paler toward the rump
    up = sstep(0.0, 0.3, Nm[:, 1]) * sstep(0.2, 0.12, z + 0.3 * sstep(0.3, 0.2, y)) * R['trunk']
    # (the hind neck too, down into the back)
    up = np.maximum(up, R['neck'] * sstep(0.1, -0.4, Nm[:, 2]) * sstep(0.0, 0.3, Nm[:, 1] + 0.3))
    # (and everything behind the throat on the neck and the upper back: the slate runs up into the helmet)
    zl = 0.175 + (y - 0.36) * 0.6
    up = np.maximum(up, sstep(zl + 0.012, zl - 0.012, z) * sstep(0.26, 0.29, y) * np.clip(R['neck'] + R['trunk'], 0, 1))
    up = np.maximum(up, R['arm'])
    slate = mix(np.tile(K['slate'], (n, 1)), K['slateHi'], (fid - 0.5) * 0.5 + sstep(-0.12, -0.2, z) * 0.3)
    slate = mix(slate, K['slateDk'], _bars(pl, cfa, 3, 0.22) * 0.55 * mid)
    slate = mix(slate, K['slateDk'], sstep(0.004, 0.0, np.abs(pl['b'])) * 0.3 * mid)
    # below: white, a buff wash on the lower belly, fine black bars (spots on the upper breast)
    low = mix(np.tile(K['white'], (n, 1)), K['buff'], sstep(0.24, 0.17, y) * 0.5)
    spots = sstep(0.24, 0.27, y) * sstep(0.32, 0.29, y)
    barred = _bars(pl, cfa, 4, 0.24) * (1 - spots) * sstep(0.29, 0.25, y) + spots * sstep(0.35, 0.2, np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)) * _bars(pl, cfa, 1, 0.3)
    # (the flanks and the belly barred more heavily: gray from a distance)
    low = mix(low, K['bar'], barred * (0.75 + 0.2 * sstep(0.3, -0.3, Nm[:, 1])) * mid)
    col = mix(low, slate, up * body)
    col = mix(col, slate, R['trunk'] * sstep(0.31, 0.33, y) * sstep(0.12, 0.05, z))
    # the thighs: barred white
    dr = R['drum']
    col = mix(col, mix(np.tile(K['white'], (n, 1)), K['bar'], _bars(pl, cfa, 4, 0.16) * 0.7), dr)
    # the head: white cheeks and throat under the black helmet and moustache
    hd = np.clip(R['head'] + R['brow'] + R['lids'], 0, 1)
    col = mix(col, mix(np.tile(K['white'], (n, 1)), K['whiteSh'], sstep(-0.3, -0.9, Nm[:, 1]) * 0.3), hd)
    hl = _helmet(Pm, R)
    col = mix(col, mix(np.tile(K['black'], (n, 1)), K['blackHi'], fid * 0.4), hl)
    col *= (0.95 + 0.1 * n1)[:, None]
    # the bill: blue-gray, paler at the base, a black hooked tip; the yellow cere with its round nostril
    bl = R['bill']
    tz = C.UPPER[-1][0]
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billHi'], sstep(C.CERE_Z + 0.006, C.CERE_Z, z) * 0.5)
    bcol = mix(bcol, K['billTip'], sstep(C.CERE_Z + 0.012, tz - 0.004, z) * 0.85)
    bcol = mix(bcol, K['cere'], sstep(C.CERE_Z + 0.0015, C.CERE_Z - 0.0015, z) * sstep(0.379, 0.384, y))
    # (the yellow gape at the corner of the bill)
    bcol = mix(bcol, K['cere'], sstep(C.CERE_Z + 0.004, C.CERE_Z - 0.002, z) * sstep(0.379, 0.375, y))
    col = mix(col, bcol, bl)
    # the wide bare yellow ring round the eye
    de = np.linalg.norm(Pm - C.EYE_C, axis=1)
    col = mix(col, K['ring'], R['lids'] * sstep(C.EYE_R + 0.004, C.EYE_R + 0.0025, de) * 0.95)
    # yellow feet, black talons
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, nrm([0, -1, 0.15]), 0.004, 43)[1]
    rh, rg = B.reticulate(Pm, 0.0018, 44)
    col = mix(col, mix(np.tile(K['foot'], (n, 1)), K['footDk'], sc * 0.35 + rg * 0.3), lg)
    col = mix(col, K['talon'], R['claws'])
    rough = 0.7 + 0.06 * (n1 - 0.5) - 0.05 * up * feath
    rough = np.where(bl > 0.5, 0.34, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    rough = np.where(R['claws'] > 0.5, 0.28, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


KB = {'down': hexc(0xF2F0EA), 'downSh': hexc(0xDAD4CA), 'bill': hexc(0x4E5664), 'cere': hexc(0xE0D8A8), 'foot': hexc(0xE8DCA0), 'talon': hexc(0x3A3836)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    z = Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0028, 81)
    col = mix(np.tile(KB['down'], (n, 1)), KB['downSh'], (1 - tip) * 0.3 + sstep(-0.2, -0.8, Nm[:, 1]) * 0.2)
    col *= (0.88 + 0.16 * dn)[:, None]
    bl = R['bill']
    col = mix(col, mix(np.tile(KB['bill'], (n, 1)), KB['cere'], sstep(C.CERE_Z + 0.002, C.CERE_Z - 0.002, z) * 0.8), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['foot'], lg)
    col = mix(col, KB['talon'], R['claws'])
    col = mix(col, KB['downSh'], R['lids'] * 0.6)
    rough = np.where(bl + lg > 0.5, 0.45, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x1C1008, 'irisR': 0.96, 'pupilR': 0.56, 'rim': 0x0A0604, 'lidCol': 0xF0C030, 'babyIris': 0x1C1410, 'babyLidCol': 0xD8D2C8})
    m.update({'flat': 0x56616E, 'rim': [0.08, 0.09, 0.1]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0xF0C030}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 tertials,
# 5 tail, 6 tail coverts, 7 coverts) ----------
def _cells():
    F_ = B.FeatherCell
    sl, slD, slL, bk, wh, sft = hexc(0x56616E), hexc(0x2C333C), hexc(0x76818E), hexc(0x24282E), hexc(0xE8E4DA), hexc(0x1C1E22)

    def barred(base, dark, n, k, tipc=None):
        def fn(s, t, side):
            c = mix(np.tile(base, (len(s), 1)), dark, sstep(0.6, 0.0, np.abs(s)) * 0.12)
            q = t * n
            c = mix(c, dark, sstep(0.3, 0.18, np.abs(q - np.floor(q) - 0.5)) * k)
            if tipc is not None:
                c = mix(c, tipc, sstep(0.93, 0.98, t) * 0.6)
            return c
        return fn

    def prim(s, t, side):
        c = mix(np.tile(bk, (len(s), 1)), slD, sstep(0.0, 0.7, -s) * 0.4)
        # pale bars on the inner vane (they show from below)
        q = t * 9
        return mix(c, slL, sstep(0.25, 0.12, np.abs(q - np.floor(q) - 0.5)) * sstep(-0.1, -0.4, s) * sstep(0.85, 0.6, t) * 0.5)

    def tail(s, t, side):
        c = barred(sl, slD, 7, 0.5)(s, t, side)
        c = mix(c, slD, sstep(0.8, 0.85, t) * sstep(0.95, 0.9, t) * 0.8)
        return mix(c, wh, sstep(0.95, 0.99, t) * 0.7)

    return [F_('flight', prim, w=0.52, outer=0.5, tip=0.5, shaft=sft),
            F_('round', barred(sl, slD, 6, 0.45, wh), w=0.74, outer=0.8, tip=0.55, shaft=sft),
            F_('round', barred(slL, slD, 3, 0.5), w=0.8, outer=0.85, tip=0.8, shaft=sft),
            F_('round', barred(slL, slD, 2, 0.45), w=0.8, outer=0.9, tip=1.1, shaft=sft),
            F_('round', barred(sl, slD, 4, 0.5), w=0.76, outer=0.85, tip=0.7, shaft=sft),
            F_('round', tail, w=0.66, outer=0.9, tip=0.6, shaft=sft),
            F_('round', barred(slL, slD, 3, 0.45), w=0.76, outer=0.9, tip=0.9, shaft=sft),
            F_('round', barred(slL, slD, 3, 0.45), w=0.8, outer=0.9, tip=0.8, shaft=sft)]


def _baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0xF2F0EA), hexc(0xD8D2C6)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS)
