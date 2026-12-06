# round 20: eastern bluebird (the boy), on the robin's bird body (a thrush like the bluebird; robin.py runs here first,
# then its shapes and paints are changed) at 1.33 of the chickadee's size instead of 1.85 (refit.py; the game's
# SPEC.bluebird uses the same number through songBird). His own: a short thin black bill, a rounder head than the
# robin's, a plumper body. Bright royal blue above (the head, the back, the wings and the tail), a rusty orange throat,
# breast and flanks, a white belly and undertail, black legs. Feather atlas: blue flight feathers with black tips, blue
# coverts and tail. The chick: gray with white speckles on the back and breast, a blue tinge on the wings. The girl is
# bluebirdf.py (her own colors on this mesh).
# Make it with: VOXEL=0.0008 TRIS=6000 TEX=768 BLENDER_PY=... python3 tools/blender/make.py bluebird
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'robin.py')).read(), 'robin.py', 'exec'))
ID = 'bluebird'
KS = 1.33
_M = sys.modules[__name__]

# ---------- shape (chickadee units; robin.py's beak() reads UPPER and LOWER from here) ----------
C.MOUTH = V(0.0, 0.0699, 0.0565)
C.GAPE = V(0.0042, 0.0696, 0.0476)
UPPER = ([V(0, 0.0723, 0.0476), V(0, 0.0721, 0.0505), V(0, 0.0715, 0.0532), V(0, 0.0707, 0.0552), V(0, 0.0700, 0.0566)],
         [0.0021, 0.0017, 0.0012, 0.0007, 0.00025])
LOWER = ([V(0, 0.0694, 0.048), V(0, 0.0695, 0.0515), V(0, 0.0698, 0.0548)], [0.0016, 0.0011, 0.0004])


def head(P):
    """the chickadee's round head, only a little smaller (rounder and bigger than the robin's)"""
    c = V(0, 0.0735, 0.0395)
    return _head0(c + (P - c) / 0.97) * 0.97


C.head, C.trunk = head, _trunk0

# ---------- plumage (chickadee units) ----------
KBL = {
    'blue': hexc(0x2C5CC4), 'blueHi': hexc(0x3E70D8), 'blueDk': hexc(0x1E4096), 'orange': hexc(0xBC5A28), 'orangeHi': hexc(0xCC6E36),
    'orangeDk': hexc(0x9C4820), 'white': hexc(0xF2F0EA), 'whiteSh': hexc(0xD8D6D0),
    'bill': hexc(0x1A1A1E), 'billHi': hexc(0x34343A), 'leg': hexc(0x2A2A2E), 'legHi': hexc(0x3E3E44), 'claw': hexc(0x161618), 'lid': hexc(0x222226),
}


def paint_bb(P, N, c, KK, ring_k=0.0):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 300, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    mid = sstep(0.0008, 0.003, np.abs(x))
    hd, breast, belly, thr, streak = _zones(Pm, Nm, R)
    col = mix(np.tile(KK['blue'], (n, 1)), KK['blueHi'], (fid - 0.5) * 0.35 + sstep(0.3, 0.9, Nm[:, 1]) * 0.2)
    col = mix(col, KK['blueDk'], sstep(0.4, 0.9, np.abs(Nm[:, 0])) * sstep(0.3, -0.1, Nm[:, 1]) * 0.3)
    # the orange: the chin and the throat (the robin's white throat), the breast and the flanks
    ocol = mix(np.tile(KK['orange'], (n, 1)), KK['orangeHi'], (fid - 0.4) * 0.4 + sstep(-0.3, -0.8, Nm[:, 1]) * 0.2)
    ocol = mix(ocol, KK['orangeDk'], sstep(0.3, 0.7, np.abs(Nm[:, 0])) * 0.25)
    chin = sstep(0.0068, 0.0045, x) * sstep(0.0705, 0.0685, y) * sstep(0.034, 0.042, z) * sstep(-0.3, 0.2, Nm[:, 2] - 0.5 * Nm[:, 1]) * np.clip(R['head'] + R['neck'], 0, 1)
    col = mix(col, ocol, np.clip(breast * (1 - hd) + thr + chin, 0, 1))
    col = mix(col, mix(np.tile(KK['white'], (n, 1)), KK['whiteSh'], np.full(n, 0.3, F)), belly * 0.95)
    col = mix(col, col * 0.84, sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * 0.45 * pl['cov'] * mid)
    col *= (0.95 + 0.1 * n1)[:, None]
    ring = _eyering(Pm) * np.clip(R['head'] + R['lids'], 0, 1) * ring_k
    col = mix(col, KK['white'], ring)
    bl = R['bill']
    col = mix(col, mix(np.tile(KK['bill'], (n, 1)), KK['billHi'], sstep(0.0693, 0.0687, y) * 0.4), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    col = mix(col, mix(np.tile(KK['leg'], (n, 1)), KK['legHi'], sstep(0.4, 0.9, fbm(Pm * 2400, 2, 34)) * 0.4), lg)
    col = mix(col, KK['claw'], R['claws'])
    col = mix(col, KK['lid'], R['lids'] * 0.9 * (1 - ring))
    rough = 0.66 + 0.06 * (n1 - 0.5) - 0.08 * sstep(0.1, 0.8, Nm[:, 1]) * feath
    rough = np.where(bl > 0.5, 0.36, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def paint(P, N, c):
    return paint_bb(P, N, c, KBL)


# the chick: gray with white speckles on the back and the breast, paler underneath, a dark bill with the yellow gape
KBB = {'down': hexc(0x6E6E72), 'downLt': hexc(0x9C9CA0), 'spot': hexc(0xEEEEEA), 'bill': hexc(0x3A3634), 'gape': hexc(0xF2D040),
       'leg': hexc(0x5E5A58), 'lid': hexc(0x2E2C2E)}


def paint_baby(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    n = len(P)
    dn, tip = B.down(Pm, fl, Nm, 0.0007, 82)
    hd, breast, belly, thr, streak = _zones(Pm, Nm, R)
    col = mix(np.tile(KBB['down'], (n, 1)), KBB['downLt'], np.clip(breast + belly, 0, 1) * 0.6)
    spots = sstep(0.6, 0.7, fbm(Pm * 700, 2, 61))
    col = mix(col, KBB['spot'], spots * np.clip(R['trunk'] + R['neck'], 0, 1) * 0.65)
    col *= (0.84 + 0.26 * dn)[:, None]
    gape = sstep(0.0028, 0.0014, np.linalg.norm((Pm - C.GAPE) * V(0.8, 1.3, 1.0), axis=1))
    col = mix(col, KBB['bill'], R['bill'])
    col = mix(col, KBB['gape'], np.clip(gape * (R['bill'] + R['head']), 0, 1))
    lg = np.clip(R['tarsus'] + R['toes'] + R['claws'], 0, 1)
    col = mix(col, KBB['leg'], lg)
    col = mix(col, KBB['lid'], R['lids'] * 0.8)
    rough = np.where(R['bill'] + lg > 0.5, 0.5, 0.92)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint, C.paint_baby = paint, paint_baby
_meta_r = C.meta


def meta(st):
    m = _meta_r(st)
    m['eye'].update({'iris': 0x140E0A, 'rim': 0x0A0806})
    m['flat'] = 0x3A5AA8
    return m


C.meta = meta
C.stats = lambda P, N, c, col: {'lidCol': 0x222226}


def bb_cells(pal):
    """robin.py's feather cells with blue flight feathers (black toward the tips), blue coverts and a blue tail"""
    F_ = B.FeatherCell
    a, b, d, e, tl, sh = pal

    def prim(s, t, side):
        c = mix(np.tile(a, (len(s), 1)), d, sstep(0.1, -0.5, s) * 0.55)
        return mix(c, hexc(0x1A1A22), sstep(0.7, 1.0, t) * 0.6)

    def sec(s, t, side):
        c = mix(np.tile(a, (len(s), 1)), d, sstep(0.0, -0.6, s) * 0.45)
        return mix(c, hexc(0x1A1A22), sstep(0.8, 1.0, t) * 0.5)

    def cov(s, t, side):
        return mix(np.tile(b, (len(s), 1)), e, sstep(0.55, 1.0, np.abs(s)) * 0.3)

    def tail(s, t, side):
        c = mix(np.tile(tl, (len(s), 1)), d, sstep(0.0, -0.6, s) * 0.35)
        return mix(c, hexc(0x1A1A22), sstep(0.85, 1.0, t) * 0.5)

    return [F_('flight', prim, w=0.6, outer=0.55, tip=0.38, shaft=sh),
            F_('round', sec, w=0.72, outer=0.85, tip=0.5, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=1.1, shaft=sh),
            F_('round', sec, w=0.76, outer=0.85, tip=0.7, shaft=sh),
            F_('round', tail, w=0.62, outer=0.85, tip=0.6, shaft=sh),
            F_('round', cov, w=0.78, outer=0.9, tip=0.9, shaft=sh),
            F_('round', cov, w=0.8, outer=0.9, tip=0.8, shaft=sh)]


def _bb_baby_cells():
    F_ = B.FeatherCell
    g1, g2 = hexc(0x6A6E7A), hexc(0x4E5260)

    def dn(s, t, side):
        return mix(np.tile(g1, (len(s), 1)), g2, sstep(0.5, 0.0, t) * 0.4)
    return [F_('down', dn)] * 8


C.FEATHER_ATLAS = dict(C.FEATHER_ATLAS, cells=lambda: bb_cells((hexc(0x2C5CC4), hexc(0x3062CC), hexc(0x1C3C90), hexc(0x4C7CDC), hexc(0x2654B4), hexc(0x141822))),
                       baby=_bb_baby_cells)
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
