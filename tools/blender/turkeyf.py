# round 20: a turkey hen: the tom's body (turkey.py, the same mesh: BASE) with her own colors. Duller brown body
# feathers, each edged pale buff (a scaled look, no bronze sheen), a bluish-gray head with a little gray-brown fuzz on
# the crown and the back of the neck, a pinkish-gray snood and wattle (small on her: in the game they are on the comb
# bone too), brown wings barred buff, a brown tail barred dark with buff tips. Her own color map and feather atlas; her
# poults borrow the tom's baby maps (they look alike). Her json says "look": "hen" (the game gives her no beard and no
# display). The game makes her 0.7 of his size (SEX_LOOK). Run tools/blender/coat.py turkeyf after the turkey.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'turkey.py')).read(), 'turkey.py', 'exec'))
BASE = 'turkey'
ID = 'turkeyf'
# (no baby_paint(): her poults use the tom's baby maps)

KF = {
    'brown': hexc(0x5E4630), 'brownDk': hexc(0x3E2E20), 'edge': hexc(0xB09470), 'black': hexc(0x241A12), 'blue': hexc(0x8C9AAE),
    'gray': hexc(0x7A7068), 'skin': hexc(0xA88488), 'leg': hexc(0xA88A80), 'legDk': hexc(0x86685E),
}


def paint_f(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    e, cov, fid = pl['e'], pl['cov'], pl['id']
    col = mix(np.tile(KF['brown'], (n, 1)), KF['brownDk'], sstep(0.2, 0.9, Nm[:, 1]) * 0.35)
    col = mix(col, KF['black'], sstep(0.16 * cfa, 0.1 * cfa, e) * sstep(0.06 * cfa, 0.1 * cfa, e) * cov * 0.7)
    col = mix(col, KF['edge'], sstep(0.07 * cfa, 0.03 * cfa, e) * cov * 0.85)
    col = mix(col, col * 0.75, sstep(0.4 * cfa, 1.2 * cfa, -pl['a']) * 0.4 * cov)
    col *= ((0.94 + 0.12 * fid) * (0.94 + 0.12 * n1))[:, None]
    bare = _bare(Pm, R)
    hd = np.clip(R['head'] + R['lids'], 0, 1)
    face = mix(np.tile(KF['blue'], (n, 1)), KF['gray'], sstep(0.436, 0.444, y) * hd * 0.8 + sstep(0.12, 0.11, z) * 0.5)
    face = mix(face, KF['skin'], sstep(0.4, 0.38, y) * 0.6)
    col = mix(col, face, bare)
    cw = np.clip(R['comb'] + R['wattle'], 0, 1)
    col = mix(col, KF['skin'], cw)
    bk = R['bill']
    bcol = mix(np.tile(K['bill'], (n, 1)), K['billDk'], sstep(0.155, 0.146, z) * 0.6)
    col = mix(col, bcol, bk)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0045, 41)[1]
    col = mix(col, mix(np.tile(KF['leg'], (n, 1)), KF['legDk'], sc * 0.45), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, KF['blue'] * 0.8, R['lids'] * 0.8)
    rough = 0.74 + 0.06 * (n1 - 0.5)
    rough = np.where(bare > 0.5, 0.6, rough)
    rough = np.where(bk > 0.5, 0.42, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint_f
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m.update({'flat': 0x5E4630, 'look': 'hen'})
    return m


C.meta = meta_f
C.stats = lambda P, N, c, col: {'lidCol': 0x7A8494}


def _cells_f():
    F_ = B.FeatherCell
    brn, dk, edge, buff, wh = hexc(0x5E4630), hexc(0x2E2218), hexc(0xB09470), hexc(0xC8A878), hexc(0xD8D0C0)

    def barred(dark, light, nb, k=0.75):
        def fn(s, t, side):
            b = sstep(0.35, 0.65, np.sin(t * nb * np.pi * 2 + 0.6 * np.abs(s)) * 0.5 + 0.5)
            return mix(np.tile(dark, (len(s), 1)), light, b * k * sstep(0.08, 0.2, t))
        return fn

    def cov(s, t, side):
        c = mix(np.tile(brn, (len(s), 1)), dk, sstep(0.6, 0.85, t) * 0.6)
        return mix(c, edge, sstep(0.86, 0.95, t))

    def tail(s, t, side):
        c = mix(np.tile(brn, (len(s), 1)), dk, sstep(0.4, 0.7, np.sin(t * 22 + 2.5 * s) * 0.5 + 0.5) * 0.6)
        c = mix(c, dk, sstep(0.78, 0.82, t))
        return mix(c, buff, sstep(0.88, 0.91, t))

    return [F_('flight', barred(dk, wh, 9), w=0.62, outer=0.55, tip=0.4, shaft=dk),
            F_('round', barred(dk, buff, 7), w=0.72, outer=0.8, tip=0.5, shaft=dk),
            F_('round', cov, w=0.8, outer=0.85, tip=0.9, shaft=dk),
            F_('round', cov, w=0.8, outer=0.9, tip=1.2, shaft=dk),
            F_('round', cov, w=0.8, outer=0.85, tip=0.9, shaft=dk),
            F_('round', tail, w=0.78, outer=0.92, tip=1.1, shaft=dk),
            F_('round', cov, w=0.8, outer=0.92, tip=1.2, shaft=dk),
            F_('flight', cov, w=0.28, outer=0.9, tip=0.6, shaft=dk)]


FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=_cells_f)
