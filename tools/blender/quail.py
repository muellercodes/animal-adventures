# round 20: California quail (the male), on the hen's skeleton at 0.5 of her size with shorter legs (refit.py:
# chicken.py runs in a private copy, C; DROP 0.045 between YA 0.02 and YB 0.12 brings the body down over the feet, the
# same numbers as dropBird in the game's SPEC.quail; the shapes and paints here are in the hen's units before that; HD
# carries the head lower).
# His own: a plump round body with a full breast; a short thick neck; a big round head; a short, stout, curved black
# bill; a knob on the forehead where the plume grows (the plume itself is the game's feather blades on the comb bone).
# A brown crown with a buff-white forehead, a white stripe over the eye, a black face and throat edged in white, a
# nape speckled white on gray-brown, a blue-gray breast, a cream belly scaled in black with a chestnut patch, brown
# flanks streaked white, an olive-brown back, gray-brown legs. The female is quailf.py (her own colors on this mesh).
# The chick: brown and buff stripes.
# Make it with: VOXEL=0.001 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py quail sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import local, local_n, mirror, groove, hexc, mix
import refit

ID = 'quail'
KS = 0.5
DROP, YA, YB = 0.045, 0.02, 0.12
HD = 0.02   # the head and the neck's top carried this much lower than the hen's (a quail's head sits low on its body)
_M = sys.modules[__name__]
C = refit.load('chicken', ID + '_base')

# ---------- shape (hen units, before the leg drop) ----------
C.BOUNDS = (V(-0.32, -0.001, -0.19), V(0.32, 0.45, 0.185))
C.PATCHES = [(V(0.0, 0.37, 0.1), V(0.034, 0.43, 0.182), 0.0007), (V(0.0, -0.001, -0.04), V(0.1, 0.016, 0.075), 0.0007)]
C.NECK2, C.HEAD, C.COMB = V(0, 0.325, 0.11), V(0, 0.365, 0.122), V(0, 0.39, 0.135)
C.EYE_C = V(0.0158, 0.3965 - HD, 0.1385)
C.EYE_R = 0.006
C.EYE_DIR = nrm([0.92, 0.12, 0.36])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0047
TRUNK = [
    (-0.155, 0.322, 0.302, 0.284, 0.018, 2.0, 2.0),
    (-0.135, 0.334, 0.292, 0.24, 0.05, 2.1, 2.0),
    (-0.1, 0.338, 0.276, 0.198, 0.074, 2.3, 2.2),
    (-0.055, 0.336, 0.262, 0.17, 0.086, 2.4, 2.3),
    (-0.005, 0.33, 0.255, 0.158, 0.09, 2.4, 2.4),
    (0.045, 0.32, 0.254, 0.16, 0.086, 2.4, 2.3),
    (0.085, 0.31, 0.258, 0.176, 0.074, 2.3, 2.2),
    (0.11, 0.302, 0.265, 0.2, 0.055, 2.2, 2.1),
    (0.126, 0.296, 0.272, 0.232, 0.032, 2.1, 2.0),
    (0.133, 0.292, 0.278, 0.258, 0.012, 2.0, 2.0),
]
BEAK = [
    (0.150, 0.3985, 0.3905, 0.383, 0.0068, 2.3, 2.2),
    (0.156, 0.3972, 0.3898, 0.3836, 0.0058, 2.3, 2.2),
    (0.161, 0.3948, 0.3886, 0.3842, 0.0044, 2.3, 2.2),
    (0.165, 0.3912, 0.3872, 0.3846, 0.0029, 2.2, 2.1),
    (0.1675, 0.3874, 0.3858, 0.3842, 0.0015, 2.1, 2.0),
    (0.169, 0.3842, 0.3836, 0.383, 0.0005, 2.0, 2.0),
]
C.TOMIUM = [(0.152, 0.3868 - HD), (0.157, 0.3866 - HD), (0.162, 0.3862 - HD), (0.166, 0.3852 - HD), (0.169, 0.3836 - HD)]
C.MOUTH = V(0.0, 0.3836 - HD, 0.169)
C.NOSTRIL = V(0.003, 0.394 - HD, 0.156)


def trunk(P):
    """plump and round, a full breast"""
    Q = mirror(P)
    d = loft(Q, TRUNK)
    d = smin(d, ellipsoid(Q, V(0, 0.235, 0.06), V(0.075, 0.074, 0.07)), 0.03)
    d = smin(d, ellipsoid(Q, V(0, 0.28, -0.13), V(0.045, 0.042, 0.04)), 0.025)
    d = smin(d, ellipsoid(Q, V(0.055, 0.258, -0.035), V(0.02, 0.03, 0.09)), 0.03)
    d = smin(d, ellipsoid(Q, V(0, 0.176, -0.025), V(0.058, 0.026, 0.072)), 0.03)
    return d


def neck(P):
    Q = mirror(P)
    d = chain(Q, [V(0, 0.28, 0.08), V(0, 0.315, 0.1), V(0, 0.343, 0.113), V(0, 0.36, 0.12)], [0.05, 0.037, 0.029, 0.025], 0.012)
    return smin(d, ellipsoid(Q, V(0, 0.3, 0.07), V(0.056, 0.042, 0.05)), 0.02)


def head(P):
    Q = mirror(P) + V(0, HD, 0)
    d = ellipsoid(Q, V(0, 0.392, 0.126), V(0.019, 0.0205, 0.026))
    d = smin(d, ellipsoid(Q, V(0, 0.3895, 0.1435), V(0.0145, 0.0145, 0.0145)), 0.006)
    d = smin(d, ellipsoid(Q, V(0, 0.388, 0.11), V(0.018, 0.02, 0.016)), 0.008)
    d = smin(d, ellipsoid(Q, V(0, 0.379, 0.138), V(0.0125, 0.011, 0.016)), 0.006)
    return smin(d, ellipsoid(Q, V(0, 0.4105, 0.1385), V(0.004, 0.004, 0.005)), 0.003)      # the plume's knob


def beak(P):
    Q = mirror(P) + V(0, HD, 0)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    d = loft(Q, BEAK)
    yt = C._tom_y(z) + HD
    d = d + groove(y - yt, 0.0003, 0.0005) * sstep(0.152, 0.156, z)
    nq = np.sqrt(((z - C.NOSTRIL[2]) / 0.0022) ** 2 + ((np.abs(x) - C.NOSTRIL[0]) / 0.0008) ** 2)
    return d + 0.0005 * sstep(1.0, 0.5, nq) * sstep(0.3925, 0.3935, y)


C.trunk, C.neck, C.head, C.beak = trunk, neck, head, beak
C.comb = C.wattles = lambda P: np.full(len(P), 1.0, F)
C.HEAD_BOX = (V(-0.045, 0.34, 0.085), V(0.045, 0.41, 0.185))
C.NECK_BOX = (V(-0.08, 0.24, 0.0), V(0.08, 0.39, 0.15))
C.EYE_BOX = (V(-0.03, 0.365, 0.125), V(0.03, 0.39, 0.153))
TRUNK_BOX = (V(-0.12, 0.13, -0.19), V(0.12, 0.36, 0.15))


def shape(P):
    d = local(P, *TRUNK_BOX, trunk)
    d = smin(d, local(P, *C.NECK_BOX, neck), 0.02)
    h = local(P, *C.HEAD_BOX, head)
    ca, li, ba = local_n(P, *C.EYE_BOX, C.eye_parts, 3)
    h = smin(h, li, 0.003)
    h = smax(h, -ca, 0.0008)
    h = smin(h, ba, 0.0004)
    h = smin(h, local(P, *C.HEAD_BOX, beak), 0.003)
    d = smin(d, h, 0.012)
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
    ut = 1.5 + np.clip((z + 0.112) / 0.04, -1, 0)
    un = np.interp(y, [0.25, 0.29, 0.325, 0.365, 0.42], [1.5, 2.0, 3.0, 4.0, 5.0]).astype(F)
    yn = y - 0.29 - 0.7 * np.maximum(0, 0.075 - z)
    k = sstep(0.0, 0.02, yn)
    return ut * (1 - k) + un * k


C._spine_u = _spine_u
C.WCFG = dict(C.WCFG, spine_u=_spine_u, head_u=4.25)
_bt0 = C.bone_tips


def bone_tips(P):
    t = _bt0(P)
    t['comb'] = V(0, 0.41, 0.15)
    return t


C.bone_tips = bone_tips


# ---------- plumage (hen units) ----------
_size0 = C._size


def _size(P, N, R):
    s = _size0(P, N, R)
    return s * (1 - R['head'] - R['lids']) + (R['head'] + R['lids']) * 0.0035


def _fshape(P):
    y, z = P[:, 1], P[:, 2]
    fl = sstep(0.27, 0.24, y) * sstep(0.02, -0.04, z)
    return (1 - 0.3 * fl).astype(F), (0.9 - 0.5 * fl).astype(F), (1 + 0.5 * fl).astype(F)


C._size, C._fshape = _size, _fshape

K = {
    'brown': hexc(0x6E5A44), 'olive': hexc(0x6A604A), 'crown': hexc(0x7A4A2A), 'black': hexc(0x141210), 'white': hexc(0xF2F0EA),
    'buff': hexc(0xE0D2AE), 'blue': hexc(0x5E6876), 'blueHi': hexc(0x707A88), 'cream': hexc(0xE4D6B4), 'chest': hexc(0x9A5A2E),
    'nape': hexc(0x5E5A56), 'bill': hexc(0x1E1A18), 'leg': hexc(0x6E6258), 'legDk': hexc(0x544A42), 'claw': hexc(0x3A3230), 'lid': hexc(0x2A2622),
}


def _face_zones(Pm, Nm, R):
    """the head's pattern: crown, forehead band, eye stripe, black bib and its white edge, speckled nape"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    nz = 0.001 * (fbm(Pm * 500, 2, 51) - 0.5)
    hd = np.clip(R['head'] + R['lids'] + R['neck'] * sstep(0.335, 0.35, y), 0, 1)
    ey = C.EYE_C[1]
    crown = sstep(ey + 0.008, ey + 0.011, y + nz) * hd
    fore = crown * sstep(0.138, 0.146, z) * sstep(0.004, 0.0, np.abs(z - 0.149 + 0.3 * (y - 0.385)))
    # the white stripe from the forehead back over the eye
    brow = sstep(0.0018, 0.0006, np.abs(y + nz - (ey + 0.0085 - 0.12 * (0.14 - z)))) * sstep(0.105, 0.115, z) * sstep(0.004, 0.009, x) * hd
    # the black face and throat below a line from the bill's base under the eye back to the cheek, its white edge
    yl = ey - 0.002 + 0.25 * (0.135 - z)
    lo = (yl - y - nz)
    edge_z = 0.118 + 0.4 * (ey - y)
    bib = sstep(-0.001, 0.0015, lo) * sstep(edge_z - 0.001, edge_z + 0.002, z) * hd * sstep(-0.95, 0.2, Nm[:, 2] * 0 + 0.0)
    rim = (sstep(-0.0028, -0.001, lo) * sstep(0.0015, -0.001, lo) * sstep(edge_z - 0.001, edge_z + 0.002, z)
           + sstep(-0.002, 0.001, lo) * sstep(edge_z - 0.004, edge_z - 0.0015, z) * sstep(edge_z + 0.0005, edge_z - 0.001, z)) * hd
    nape = np.clip(R['neck'] + R['head'], 0, 1) * sstep(0.11, 0.1, z) * sstep(0.34, 0.355, y) * (1 - crown)
    return crown, fore, brow, np.clip(bib, 0, 1), np.clip(rim, 0, 1), nape


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    e, cov, fid = pl['e'], pl['cov'], pl['id']
    rel = np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)
    # olive-brown above; a blue-gray breast; a cream belly scaled in black with a chestnut patch; brown flanks streaked white
    col = mix(np.tile(K['olive'], (n, 1)), K['brown'], sstep(0.2, 0.8, Nm[:, 1]) * 0.3)
    front = sstep(0.2, -0.3, Nm[:, 1] - 0.6 * Nm[:, 2])
    breast = front * sstep(0.02, 0.06, z) * sstep(0.2, 0.26, y)
    col = mix(col, mix(np.tile(K['blue'], (n, 1)), K['blueHi'], sstep(0.2, 0.8, n1) * 0.3), breast)
    belly = sstep(-0.45, -0.8, Nm[:, 1]) * sstep(0.07, 0.02, z) * (1 - breast)
    bcol = mix(np.tile(K['cream'], (n, 1)), K['chest'], sstep(0.03, 0.015, np.abs(z - 0.0)) * sstep(0.025, 0.01, np.abs(x)) * 0.8)
    bcol = mix(bcol, K['black'], sstep(0.12 * cfa, 0.06 * cfa, e) * cov * 0.85)
    col = mix(col, bcol, belly)
    flank = sstep(0.45, 0.8, np.abs(Nm[:, 0])) * sstep(0.05, -0.0, z) * sstep(0.3, 0.27, y) * (1 - belly) * (1 - breast)
    fcol = mix(np.tile(K['brown'], (n, 1)), K['white'], sstep(0.14, 0.05, rel) * sstep(0.1 * cfa, 0.3 * cfa, e) * 0.9)
    col = mix(col, fcol, flank)
    col = mix(col, col * 0.75, sstep(0.4 * cfa, 1.2 * cfa, -pl['a']) * 0.35 * cov)
    col *= ((0.95 + 0.1 * fid) * (0.94 + 0.12 * n1))[:, None]
    crown, fore, brow, bib, rim, nape = _face_zones(Pm, Nm, R)
    ncol = mix(np.tile(K['nape'], (n, 1)), K['white'], sstep(0.25, 0.1, np.linalg.norm(np.stack([pl['a'] / cfa + 0.25, rel * 0.6], 1), axis=1)) * 0.8)
    col = mix(col, ncol, nape)
    col = mix(col, K['crown'], crown)
    col = mix(col, K['buff'], fore)
    col = mix(col, K['white'], brow)
    col = mix(col, K['black'], bib)
    col = mix(col, K['white'], rim)
    bl = R['bill']
    col = mix(col, K['bill'], bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0035, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.45), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.8)
    rough = 0.76 + 0.06 * (n1 - 0.5) - 0.1 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.4, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def detail(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    h = B.feather_height(pl, 0.045) * feath
    h -= 0.000015 * sstep(0.5, 1.0, np.sin(Pm[:, 2] / 0.0006)) * R['bill']
    return h + C._leg_h(P, c, R)


KB = {'buff': hexc(0xA88A60), 'pale': hexc(0xC8B08A), 'dark': hexc(0x34261A), 'bill': hexc(0x6A5A4A), 'leg': hexc(0xB0A090), 'claw': hexc(0x8A7A6A)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x = Pm[:, 0]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0018, 72)
    col = mix(np.tile(KB['buff'], (n, 1)), KB['pale'], sstep(-0.2, -0.7, Nm[:, 1]) * 0.8)
    st = sstep(0.55, 0.85, np.cos(x / 0.011 * np.pi) * 0.5 + 0.5) * sstep(0.15, 0.6, Nm[:, 1])
    col = mix(col, KB['dark'], st * 0.8)
    col *= (0.76 + 0.36 * dn + 0.08 * tip)[:, None]
    col = mix(col, KB['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['claw'], R['claws'])
    col = mix(col, KB['dark'], R['lids'] * 0.5)
    rough = np.where(R['bill'] + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def _baby_body(Q):
    d = ellipsoid(Q, V(0, 0.25, -0.01), V(0.075, 0.082, 0.105))
    return smin(d, round_cone(Q, V(0, 0.29, 0.055), V(0, 0.36, 0.118), 0.04, 0.026), 0.035)


def baby_offset(P, N, c):
    return B.baby_shape(P, N, C._own(c), _baby_body, (V(0.042, 0.1, -0.008), V(0.04, 0.22, 0.01), 0.008, 1.25), C.SH + V(-0.022, -0.012, -0.01), (0.0035, 0.0045))


C.paint, C.detail, C.paint_baby, C.baby_offset = paint, detail, paint_baby, baby_offset
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x2A1A10, 'irisR': 0.9, 'pupilR': 0.5, 'rim': 0x140C08, 'babyIris': 0x1E140E, 'babyLidCol': 0x9A8060})
    m.update({'flat': 0x6A604A, 'rim': [0.1, 0.1, 0.1]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x2A2622}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts, 3 lesser coverts, 4 the tail,
# 6 the plume) ----------
def _cells():
    F_ = B.FeatherCell
    brn, gb, olive, blue, blk = hexc(0x6A5A48), hexc(0x7A6E5E), hexc(0x6A604A), hexc(0x5E6876), hexc(0x141210)

    def vn(c0, c1):
        def fn(s, t, side):
            return mix(np.tile(c0, (len(s), 1)), c1, sstep(0.55, 1.0, np.abs(s)) * 0.45 + sstep(0.7, 1.0, t) * 0.2)
        return fn

    def plume(s, t, side):
        return mix(np.tile(blk, (len(s), 1)), hexc(0x2A2420), sstep(0.5, 0.0, t) * 0.5)

    return [F_('flight', vn(brn, gb), w=0.62, outer=0.55, tip=0.45, shaft=hexc(0x3A3028)),
            F_('round', vn(brn, gb), w=0.72, outer=0.8, tip=0.5, shaft=hexc(0x3A3028)),
            F_('round', vn(olive, gb), w=0.8, outer=0.85, tip=0.85, shaft=hexc(0x4A4034)),
            F_('round', vn(olive, gb), w=0.8, outer=0.9, tip=1.1, shaft=hexc(0x4A4034)),
            F_('round', vn(blue, hexc(0x4E5866)), w=0.7, outer=0.85, tip=0.7, shaft=hexc(0x3A3E46)),
            F_('round', vn(olive, gb), w=0.8, outer=0.9, tip=0.9, shaft=hexc(0x4A4034)),
            F_('round', plume, w=0.95, outer=1.0, tip=1.6, shaft=blk),
            F_('round', vn(olive, gb), w=0.8, outer=0.9, tip=0.9, shaft=hexc(0x4A4034))]


def _baby_cells():
    F_ = B.FeatherCell
    b1, b2 = hexc(0xC4A47A), hexc(0x7A5E40)

    def dn(s, t, side):
        return mix(np.tile(b1, (len(s), 1)), b2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS, DROP, YA, YB)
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
