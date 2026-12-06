# round 20: wild turkey (the tom), on the hen's skeleton at 2.3 times her size with shorter legs (refit.py: chicken.py
# runs in a private copy, C; DROP 0.025 between YA 0.02 and YB 0.12 brings the body down over the feet, the same
# numbers as dropBird in the game's SPEC.turkey; the shapes and paints here are in the hen's units before that). His
# own: a big heavy body with a deep, full breast and a level back; a long slender neck, feathered at its base and bare
# above, with fleshy caruncles down its front; a small bare head; a short stout bill; a fleshy snood from the forehead
# hanging over the bill and a wattle hanging under the chin (both the comb part, on the game's comb bone); strong legs
# with a spur. Dark bronze body feathers, each with a black tip and a coppery band inside it (green and copper sheen),
# blacker on the breast; chestnut-tipped coverts over the tail; bronze-copper wing coverts; a blue face, a pale crown,
# red neck skin, caruncles, wattle and snood; a horn-colored bill; pinkish legs. The tail (25 feathers on ray bones of
# their own, which he fans up), the barred wing feathers and the beard are the game's feather blades. The hen is
# turkeyf.py (her own colors on this mesh). The poult: buff-brown down with dark marks on the head.
# Make it with: VOXEL=0.0045 TRIS=6400 TEX=768 BLENDER_PY=... python3 tools/blender/make.py turkey sculpt export
import sys
import numpy as np
from sdf import V, F, nrm, smin, smax, sstep, sat, ellipsoid, round_cone, chain, loft, fbm, vnoise, worley, length
import bird as B
from bird import local, local_n, mirror, groove, hexc, mix
import refit

ID = 'turkey'
KS = 2.3
DROP, YA, YB = 0.025, 0.02, 0.12
_M = sys.modules[__name__]
C = refit.load('chicken', ID + '_base')

# ---------- shape (hen units, before the leg drop) ----------
C.BOUNDS = (V(-0.32, -0.001, -0.205), V(0.32, 0.462, 0.18))
C.PATCHES = [(V(0.0, 0.39, 0.11), V(0.026, 0.46, 0.172), 0.0005), (V(0.0, -0.001, -0.045), V(0.1, 0.016, 0.085), 0.0006)]
C.NECK2, C.HEAD, C.COMB = V(0, 0.36, 0.112), V(0, 0.425, 0.128), V(0, 0.43, 0.15)
C.EYE_C = V(0.0108, 0.4345, 0.1365)
C.EYE_R = 0.0034
C.EYE_DIR = nrm([0.94, 0.1, 0.32])
C.EYE_UP = nrm(np.array([0, 1, 0], F) - C.EYE_DIR * C.EYE_DIR[1])
C.EYE_SIDE = np.cross(C.EYE_UP, C.EYE_DIR)
C.LID_R = 0.0027
C.MOUTH = V(0.0, 0.4255, 0.1625)
C.NOSTRIL = V(0.0026, 0.4345, 0.1515)
C.TOES = [dict(t, len=t['len'] * 1.12, r=t['r'] * 1.15, r1=t['r1'] * 1.15, claw=t['claw'] * 1.1) for t in C.TOES]
TRUNK = [
    (-0.172, 0.318, 0.3, 0.284, 0.018, 2.0, 2.0),
    (-0.152, 0.33, 0.29, 0.238, 0.05, 2.1, 2.0),
    (-0.118, 0.334, 0.272, 0.192, 0.075, 2.3, 2.2),
    (-0.072, 0.33, 0.256, 0.16, 0.088, 2.4, 2.3),
    (-0.018, 0.322, 0.246, 0.144, 0.092, 2.4, 2.4),
    (0.036, 0.312, 0.242, 0.142, 0.088, 2.4, 2.3),
    (0.082, 0.302, 0.242, 0.152, 0.077, 2.3, 2.2),
    (0.114, 0.295, 0.246, 0.172, 0.06, 2.2, 2.1),
    (0.134, 0.289, 0.252, 0.2, 0.036, 2.1, 2.0),
    (0.144, 0.285, 0.256, 0.226, 0.014, 2.0, 2.0),
]
BEAK = [
    (0.1445, 0.4385, 0.4312, 0.4238, 0.0057, 2.3, 2.2),
    (0.1500, 0.4374, 0.4306, 0.4246, 0.0051, 2.3, 2.2),
    (0.1555, 0.4352, 0.4296, 0.4252, 0.0041, 2.3, 2.2),
    (0.1600, 0.4318, 0.4281, 0.4255, 0.0028, 2.2, 2.1),
    (0.1628, 0.4282, 0.4266, 0.4251, 0.0015, 2.1, 2.0),
    (0.1642, 0.4254, 0.4248, 0.4240, 0.0005, 2.0, 2.0),
]
TOMIUM = [(0.146, 0.4285), (0.152, 0.4283), (0.157, 0.428), (0.161, 0.4272), (0.164, 0.4252)]


def _tom(z):
    return np.interp(z, [t[0] for t in TOMIUM], [t[1] for t in TOMIUM]).astype(F)


def trunk(P):
    """the big heavy body: a deep full breast, a level back, the cushion of coverts at the base of the tail"""
    Q = mirror(P)
    d = loft(Q, TRUNK)
    d = smin(d, ellipsoid(Q, V(0, 0.224, 0.068), V(0.08, 0.078, 0.078)), 0.035)          # the breast
    d = smin(d, ellipsoid(Q, V(0, 0.292, -0.152), V(0.05, 0.04, 0.046)), 0.025)          # the rump under the tail
    d = smin(d, ellipsoid(Q, V(0, 0.322, -0.11), V(0.05, 0.026, 0.06)), 0.025)           # the saddle rising into it
    d = smin(d, ellipsoid(Q, V(0.064, 0.255, -0.04), V(0.022, 0.034, 0.1)), 0.03)        # side pockets for the wing
    d = smin(d, ellipsoid(Q, V(0, 0.166, -0.03), V(0.062, 0.03, 0.08)), 0.03)            # the belly over the legs
    return d


def neck(P):
    """long and slender, feathered at its base, bare above with fleshy caruncles down its front"""
    Q = mirror(P)
    y, z = Q[:, 1], Q[:, 2]
    d = chain(Q, [V(0, 0.27, 0.085), V(0, 0.322, 0.106), V(0, 0.37, 0.118), V(0, 0.405, 0.123), V(0, 0.424, 0.126)], [0.05, 0.03, 0.0195, 0.0165, 0.0148], 0.012)
    d = smin(d, ellipsoid(Q, V(0, 0.29, 0.08), V(0.052, 0.042, 0.046)), 0.02)            # the feathered base
    fr = sstep(-0.004, 0.008, z - 0.112 - 0.25 * (y - 0.37))
    car = sstep(0.5, 0.85, vnoise(Q * V(330, 260, 330), 7)) * sstep(0.355, 0.375, y) * sstep(0.418, 0.405, y) * fr
    return d - 0.0024 * car


def head(P):
    Q = mirror(P)
    d = ellipsoid(Q, V(0, 0.4325, 0.131), V(0.0125, 0.0125, 0.0172))
    d = smin(d, ellipsoid(Q, V(0, 0.4305, 0.1415), V(0.0098, 0.0098, 0.0098)), 0.005)   # the face toward the bill
    d = smin(d, ellipsoid(Q, V(0, 0.4285, 0.12), V(0.0118, 0.0128, 0.012)), 0.006)      # the nape
    d = smin(d, ellipsoid(Q, V(0, 0.4215, 0.139), V(0.0075, 0.007, 0.011)), 0.005)      # the throat under the bill
    return d


def beak(P):
    Q = mirror(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    d = loft(Q, BEAK)
    yt = _tom(z)
    d = d + groove(y - yt, 0.0003, 0.0005) * sstep(0.147, 0.152, z)
    nq = np.sqrt(((Q[:, 2] - C.NOSTRIL[2]) / 0.0024) ** 2 + ((np.abs(x) - C.NOSTRIL[0]) / 0.0007) ** 2)
    d = d + 0.0005 * sstep(1.0, 0.5, nq) * sstep(0.4325, 0.4335, y)
    return d - 0.0003 * sstep(0.0025, 0.0, x) * sstep(yt + 0.003, yt + 0.007, y)


def comb(P):
    """the snood: a fleshy finger from the forehead hanging over the bill and past its tip, thicker at its end"""
    Q = mirror(P)
    return chain(Q, [V(0, 0.4415, 0.1425), V(0, 0.4405, 0.1505), V(0, 0.4345, 0.1575), V(0, 0.4245, 0.1612), V(0, 0.4135, 0.1612)],
                 [0.0021, 0.002, 0.0019, 0.0021, 0.0027], 0.001)


def wattles(P):
    """the wattle: a flat fold of red skin hanging from the chin down the throat"""
    Q = mirror(P)
    S = V(1 / 0.55, 1, 1)
    d = chain(Q * S, [V(0, 0.4215, 0.1435), V(0, 0.4125, 0.1395), V(0, 0.4025, 0.1325), V(0, 0.396, 0.127)], [0.0035, 0.0055, 0.0055, 0.0035], 0.002) * 0.55
    return d


def tarsus(P):
    """strong scaly legs with a tom's spur"""
    Q = mirror(P)
    j = round_cone(Q, V(0.042, 0.125, 0.004), C.HMETA + V(0, -0.002, 0.0), 0.0078, 0.0072)
    t = B.flat_cone(Q, C.HMETA + V(0, -0.002, 0.0), C.HPAW + V(0, 0.004, -0.002), 0.0064, 0.0058, 0.8, up=(1, 0, 0))
    pad = ellipsoid(Q, C.HPAW + V(0, -0.0006, 0.001), V(0.008, 0.0056, 0.009))
    spur = round_cone(Q, V(0.042, 0.04, -0.0085), V(0.042, 0.037, -0.0155), 0.0026, 0.0011)
    return smin(smin(smin(j, t, 0.005), pad, 0.004), spur, 0.002)


C.trunk, C.neck, C.head, C.beak, C.comb, C.wattles, C.tarsus = trunk, neck, head, beak, comb, wattles, tarsus
C.HEAD_BOX = (V(-0.04, 0.39, 0.1), V(0.04, 0.462, 0.18))
C.NECK_BOX = (V(-0.08, 0.24, 0.02), V(0.08, 0.435, 0.15))
C.EYE_BOX = (V(-0.022, 0.426, 0.127), V(0.022, 0.444, 0.146))
TRUNK_BOX = (V(-0.13, 0.12, -0.205), V(0.13, 0.36, 0.16))


def shape(P):
    d = local(P, *TRUNK_BOX, trunk)
    d = smin(d, local(P, *C.NECK_BOX, neck), 0.02)
    h = local(P, *C.HEAD_BOX, head)
    ca, li, ba = local_n(P, *C.EYE_BOX, C.eye_parts, 3)
    h = smin(h, li, 0.002)
    h = smax(h, -ca, 0.0006)
    h = smin(h, ba, 0.0003)
    h = smin(h, local(P, *C.HEAD_BOX, beak), 0.002)
    h = smin(h, local(P, *C.HEAD_BOX, comb), 0.0015)
    h = smin(h, local(P, *C.HEAD_BOX, wattles), 0.002)
    d = smin(d, h, 0.008)
    lg = smin(local(P, *C.LEG_BOX, C.drum), local(P, *C.LEG_BOX, tarsus), 0.007)
    ft, cl = local_n(P, *C.LEG_BOX, C.feet, 2)
    lg = smin(lg, smin(ft, cl, 0.0008), 0.004)
    d = smin(d, lg, 0.014)
    return smin(d, local(mirror(P), *C.ARM_BOX, C.arm), 0.01)


def parts(P):
    c = _parts0(P)
    c['trunk'] = local(P, *TRUNK_BOX, trunk)
    return c


def grid(h):
    lo, hi = C.BOUNDS
    xs = B.axis_steps(0.0, hi[0], [(0.0, 0.12, h * 0.75), (0.13, 0.33, h * 1.25)], h)
    ys = B.axis_steps(lo[1], hi[1], [(lo[1], 0.018, h * 0.3), (0.018, 0.12, h * 0.6), (0.278, 0.302, h * 0.4), (0.39, 0.46, h * 0.45)], h)
    zs = B.axis_steps(lo[2], hi[2], [(-0.05, 0.08, h * 0.6), (0.1, 0.175, h * 0.45)], h)
    return xs, ys, zs


_parts0 = C.parts
C.shape, C.parts, C.grid = shape, parts, grid


# ---------- skinning ----------
def _spine_u(P):
    y, z = P[:, 1], P[:, 2]
    ut = 1.5 + np.clip((z + 0.122) / 0.04, -1, 0)
    un = np.interp(y, [0.25, 0.29, 0.36, 0.425, 0.47], [1.5, 2.0, 3.0, 4.0, 5.0]).astype(F)
    yn = y - 0.29 - 0.7 * np.maximum(0, 0.075 - z)
    k = sstep(0.0, 0.02, yn)
    return ut * (1 - k) + un * k


C._spine_u = _spine_u
C.WCFG = dict(C.WCFG, spine_u=_spine_u, head_u=4.3)
_bt0 = C.bone_tips


def bone_tips(P):
    t = _bt0(P)
    t['comb'] = V(0, 0.412, 0.16)
    t['tail'] = V(0, 0.33, -0.2)
    return t


C.bone_tips = bone_tips


# ---------- plumage (hen units) ----------
_size0 = C._size


def _size(P, N, R):
    s = _size0(P, N, R) * 1.35
    return s * (1 - R['head'] - R['lids']) + (R['head'] + R['lids']) * 0.0025


def _fshape(P):
    n = len(P)
    return np.full(n, 1.05, F), np.full(n, 0.8, F), np.full(n, 0.95, F)


C._size, C._fshape = _size, _fshape

K = {
    'bronze': hexc(0x3A2C1E), 'bronzeHi': hexc(0x4E3E28), 'green': hexc(0x2E3424), 'copper': hexc(0x7A4A24), 'black': hexc(0x120E0C),
    'chest': hexc(0x6A3E1E), 'buff': hexc(0xB89060), 'blue': hexc(0x5E80AE), 'blueHi': hexc(0x8AA6C8), 'crown': hexc(0xD8DCE0),
    'red': hexc(0xB02024), 'redDk': hexc(0x861418), 'skin': hexc(0xB8686A), 'bill': hexc(0xC0B4A0), 'billDk': hexc(0x8A7E70),
    'leg': hexc(0xB08880), 'legDk': hexc(0x8A6862), 'claw': hexc(0x4A3E34), 'lid': hexc(0x7A8CA8),
}


def _bare(Pm, R):
    """the bare skin: the head and the neck above its feathered base"""
    y, z = Pm[:, 1], Pm[:, 2]
    nk = np.clip(R['neck'], 0, 1) * sstep(0.335, 0.352, y + 0.25 * (z - 0.11))
    return np.clip(R['head'] + R['lids'] + nk, 0, 1)


def _wing_mask(Pm, Nm, R):
    """where the folded wing's coverts lie on the side of the body"""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    return np.clip(R['arm'] + R['trunk'] * sstep(0.04, 0.07, x) * sstep(0.22, 0.25, y) * sstep(0.31, 0.29, y) * sstep(0.08, 0.04, z) * sstep(-0.16, -0.12, z), 0, 1)


def paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    e = pl['e']
    cov = pl['cov']
    # dark bronze, each feather with a black tip and a coppery (or green) band inside it; the breast blacker
    col = mix(np.tile(K['bronze'], (n, 1)), K['bronzeHi'], sstep(0.2, 0.9, Nm[:, 1]) * 0.35)
    band = sstep(0.06 * cfa, 0.12 * cfa, e) * sstep(0.34 * cfa, 0.22 * cfa, e) * cov
    sheen = np.where(fid > 0.55, 1.0, 0.0)
    col = mix(col, mix(np.tile(K['copper'], (n, 1)), K['green'], sheen * 0.7), band * 0.85)
    col = mix(col, K['black'], sstep(0.09 * cfa, 0.04 * cfa, e) * cov * 0.95)
    br = sstep(0.04, 0.1, z) * sstep(0.3, 0.2, y)
    col = mix(col, K['black'], br * 0.45)
    col = mix(col, col * 0.75, sstep(0.4 * cfa, 1.2 * cfa, -pl['a']) * 0.4 * cov)
    # chestnut-tipped coverts over the base of the tail and on the rump
    rump = sstep(-0.11, -0.14, z) * sstep(0.27, 0.3, y)
    col = mix(col, K['chest'], rump * sstep(0.2 * cfa, 0.05 * cfa, e) * cov * 0.9)
    # the wing's coverts on the side: bronze-copper
    wm = _wing_mask(Pm, Nm, R)
    col = mix(col, K['copper'] * 0.8, wm * band * 0.6)
    col *= ((0.94 + 0.12 * fid) * (0.94 + 0.12 * n1))[:, None]
    # the bare head and neck: a blue face, a pale crown, red skin down the neck, red caruncles, snood and wattle
    bare = _bare(Pm, R)
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    face = mix(np.tile(K['blue'], (n, 1)), K['blueHi'], sstep(0.3, 0.8, fbm(Pm * 700, 2, 31)) * 0.4)
    face = mix(face, K['crown'], sstep(0.439, 0.444, y) * hd)
    face = mix(face, K['red'], sstep(0.428, 0.418, y) * sstep(0.135, 0.125, z) * 0.85)
    face = mix(face, K['red'], sstep(0.4, 0.38, y))
    col = mix(col, face, bare)
    car = sstep(0.4, 0.7, vnoise(Pm * V(330, 260, 330), 7)) * np.clip(R['neck'], 0, 1) * sstep(0.355, 0.375, y)
    col = mix(col, K['redDk'], car * bare * 0.6)
    cw = np.clip(R['comb'] + R['wattle'], 0, 1)
    ccol = mix(np.tile(K['red'], (n, 1)), K['redDk'], sstep(0.4, 0.8, fbm(Pm * 600, 2, 33)) * 0.5)
    col = mix(col, ccol, cw)
    # the bill: horn colored, darker at the base; the legs pinkish with darker scale edges; dark claws and spur
    bk = R['bill']
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billDk'], sstep(0.155, 0.146, z) * 0.6)
    bcol = mix(bcol, K['billDk'] * 0.5, sstep(0.0011, 0.0003, np.linalg.norm((Pm - C.NOSTRIL) * V(1.6, 1.4, 0.45), axis=1)))
    col = mix(col, bcol, bk)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0045, 41)[1]
    lcol = mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.45)
    lcol = mix(lcol, K['claw'], sstep(-0.011, -0.014, z - C.HMETA[2]) * sstep(0.03, 0.035, y) * sstep(0.045, 0.04, y))
    col = mix(col, lcol, lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.8)
    rough = 0.62 + 0.06 * (n1 - 0.5) - 0.12 * sstep(0.1, 0.8, Nm[:, 1]) * feath - 0.1 * band
    rough = np.where(bare > 0.5, 0.6, rough)
    rough = np.where(cw > 0.5, 0.5, rough)
    rough = np.where(bk > 0.5, 0.42, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def detail(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    bare = _bare(Pm, R)
    h = B.feather_height(pl, 0.05) * feath * (1 - bare)
    f1, _ = worley(Pm / 0.0007, 62)
    h -= 0.00003 * sstep(0.35, 0.0, f1) * bare
    cw = np.clip(R['comb'] + R['wattle'], 0, 1)
    h += 0.00006 * (fbm(Pm * 1200, 2, 63) - 0.5) * cw - 0.00002 * sstep(0.3, 0.0, f1) * cw
    h -= 0.000015 * sstep(0.5, 1.0, np.sin(Pm[:, 2] / 0.0006)) * R['bill']
    return h + C._leg_h(P, c, R) * 1.2


KB = {'buff': hexc(0xA88458), 'pale': hexc(0xCCB48A), 'brown': hexc(0x6A4A2A), 'dark': hexc(0x2E2014), 'bill': hexc(0xC8A890), 'leg': hexc(0xD0B0A0), 'claw': hexc(0xB09A88)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0018, 72)
    col = mix(np.tile(KB['buff'], (n, 1)), KB['pale'], sstep(-0.2, -0.7, Nm[:, 1]) * 0.8)
    col = mix(col, KB['brown'], sstep(0.3, 0.85, Nm[:, 1]) * 0.6 * (1 - np.clip(R['head'], 0, 1)) + np.clip(R['arm'], 0, 1) * 0.4)
    # dark marks on the head: a stripe over the crown and a spot behind the eye
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    crown = sstep(0.005, 0.003, x) * sstep(0.436, 0.44, y)
    spot = sstep(0.0055, 0.0035, np.linalg.norm(Pm - (C.EYE_C + V(0.001, 0.0, -0.008)), axis=1))
    col = mix(col, KB['dark'], np.clip(crown + spot, 0, 1) * hd * 0.95)
    col *= (0.76 + 0.36 * dn + 0.08 * tip)[:, None]
    col = mix(col, KB['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, KB['leg'], lg)
    col = mix(col, KB['claw'], R['claws'])
    col = mix(col, KB['brown'], R['lids'] * 0.6)
    rough = np.where(R['bill'] + lg > 0.5, 0.55, 0.93)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def _baby_body(Q):
    """the poult in adult space: an egg of down, a thick neck up to the head"""
    d = ellipsoid(Q, V(0, 0.24, -0.015), V(0.075, 0.085, 0.115))
    return smin(d, round_cone(Q, V(0, 0.28, 0.06), V(0, 0.415, 0.126), 0.038, 0.02), 0.035)


def baby_offset(P, N, c):
    return B.baby_shape(P, N, C._own(c), _baby_body, (V(0.042, 0.1, -0.008), V(0.04, 0.22, 0.01), 0.008, 1.25), C.SH + V(-0.022, -0.012, -0.01), (0.0035, 0.0045))


C.paint, C.detail, C.paint_baby, C.baby_offset = paint, detail, paint_baby, baby_offset
_meta0 = C.meta


def meta(st):
    m = _meta0(st)
    m['eye'].update({'iris': 0x3A2A1A, 'irisR': 0.88, 'pupilR': 0.5, 'rim': 0x1A120C, 'babyIris': 0x1E140E, 'babyLidCol': 0x9A7A58})
    m['collar'] = dict(m['collar'], at=['neck', 'neck2', 0.3])
    m.update({'flat': 0x3A2C1E, 'rim': [0.1, 0.09, 0.08]})
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x7A8CA8}


# ---------- feather blades (atlas cells: 0 primaries, 1 secondaries, 2 greater coverts and tertials, 3 lesser coverts,
# 5 the tail feathers, 6 the tail coverts, 7 the beard) ----------
def _cells():
    F_ = B.FeatherCell
    blk, wh, brz, brzHi, cop, ch, buff = hexc(0x16120E), hexc(0xE4E0D6), hexc(0x3A2C1E), hexc(0x584430), hexc(0x7A4A24), hexc(0x6A3E1E), hexc(0xC0985E)

    def barred(dark, light, nb, k=0.85):
        def fn(s, t, side):
            b = sstep(0.35, 0.65, np.sin(t * nb * np.pi * 2 + 0.6 * np.abs(s)) * 0.5 + 0.5)
            return mix(np.tile(dark, (len(s), 1)), light, b * k * sstep(0.08, 0.2, t))
        return fn

    def cov(base, edge):
        def fn(s, t, side):
            c = mix(np.tile(base, (len(s), 1)), edge, sstep(0.55, 0.85, t) * sstep(0.95, 0.75, t))
            return mix(c, blk, sstep(0.9, 0.97, t) * 0.9)
        return fn

    def tail(s, t, side):
        c = mix(np.tile(ch, (len(s), 1)), blk, sstep(0.4, 0.7, np.sin(t * 22 + 2.5 * s) * 0.5 + 0.5) * 0.7)
        c = mix(c, blk, sstep(0.76, 0.8, t))
        return mix(c, buff, sstep(0.88, 0.91, t))

    def tcov(s, t, side):
        c = mix(np.tile(brz, (len(s), 1)), cop, sstep(0.4, 0.8, t) * 0.6)
        c = mix(c, blk, sstep(0.78, 0.82, t))
        return mix(c, ch, sstep(0.86, 0.9, t))

    def hair(s, t, side):
        return mix(np.tile(blk, (len(s), 1)), hexc(0x2A2420), sstep(0.3, 1.0, np.abs(s)) * 0.5)

    return [F_('flight', barred(blk, wh, 9), w=0.62, outer=0.55, tip=0.4, shaft=hexc(0x2A2420)),
            F_('round', barred(hexc(0x2A2218), wh, 7, 0.8), w=0.72, outer=0.8, tip=0.5, shaft=hexc(0x2A2420)),
            F_('round', cov(brz, cop), w=0.8, outer=0.85, tip=0.9, shaft=hexc(0x2A2018), gloss=1),
            F_('round', cov(brzHi, cop), w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x2A2018), gloss=1),
            F_('round', cov(brz, cop), w=0.8, outer=0.85, tip=0.9, shaft=hexc(0x2A2018)),
            F_('round', tail, w=0.78, outer=0.92, tip=1.1, shaft=hexc(0x3A2A1A)),
            F_('round', tcov, w=0.8, outer=0.92, tip=1.2, shaft=hexc(0x2A2018), gloss=1),
            F_('flight', hair, w=0.28, outer=0.9, tip=0.6, shaft=blk)]


def _baby_cells():
    F_ = B.FeatherCell
    b1, b2 = hexc(0xC2A272), hexc(0x9A7A50)

    def dn(s, t, side):
        return mix(np.tile(b1, (len(s), 1)), b2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=_cells, baby=_baby_cells)
refit.api(globals(), C, KS, DROP, YA, YB)
FIX_D = 0.006   # (game meters)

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
