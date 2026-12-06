# round 20: a pheasant hen: the cock's body (pheasant.py, the same mesh: BASE) with her own colors. Mottled buff-brown
# all over, every feather with a dark brown center and a pale buff edge, paler and plainer on the breast and belly, a
# buff head finely streaked, a little bare pinkish skin round the eye instead of his red wattle, no neck ring. Her own
# color map and feather atlas (a shorter barred tail in the game); her chicks borrow the cock's baby maps. Her json says
# "look": "hen" (the game gives her the shorter tail and no ear tufts). The game makes her 0.85 of his size (SEX_LOOK).
# Run tools/blender/coat.py pheasantf after the pheasant.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pheasant.py')).read(), 'pheasant.py', 'exec'))
BASE = 'pheasant'
ID = 'pheasantf'
# (no baby_paint(): her chicks use the cock's baby maps)

KF = {'buff': hexc(0xB89A6E), 'pale': hexc(0xD4BC94), 'brown': hexc(0x5A4028), 'dark': hexc(0x2E2014), 'skin': hexc(0xB88078)}


def paint_f(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    e, cov, fid = pl['e'], pl['cov'], pl['id']
    rel = np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)
    col = mix(np.tile(KF['buff'], (n, 1)), KF['pale'], sstep(-0.2, -0.8, Nm[:, 1]) * 0.5)
    # dark centers (chevrons) on every feather, stronger on the back and flanks, faint below
    ctr = sstep(0.5, 0.2, rel + 0.6 * sstep(0.5 * cfa, 0.1 * cfa, e)) * sstep(0.12 * cfa, 0.3 * cfa, e) * cov
    col = mix(col, mix(np.tile(KF['brown'], (n, 1)), KF['dark'], sstep(0.3, 0.8, Nm[:, 1]) * 0.6), ctr * (0.35 + 0.55 * sstep(-0.5, 0.3, Nm[:, 1])))
    col = mix(col, KF['pale'], sstep(0.06 * cfa, 0.02 * cfa, e) * cov * 0.5)
    col *= ((0.95 + 0.1 * fid) * (0.94 + 0.12 * n1))[:, None]
    hd = np.clip(R['head'] + R['lids'] + R['neck'] * sstep(0.36, 0.38, y), 0, 1)
    st = sstep(0.55, 0.8, fbm(Pm * V(500, 120, 500), 2, 44)) * hd
    col = mix(col, KF['brown'], st * 0.5)
    w = np.linalg.norm((Pm - WATTLE) * V(1.6, 0.95, 0.85), axis=1)
    col = mix(col, KF['skin'], sstep(0.006, 0.004, w) * np.clip(R['head'], 0, 1) * 0.8)
    bl = R['bill']
    col = mix(col, mix(np.tile(K['bill'], (n, 1)), K['billDk'], sstep(0.165, 0.153, z) * 0.5), bl)
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0035, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.45), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, KF['brown'], R['lids'] * 0.7)
    rough = 0.78 + 0.06 * (n1 - 0.5)
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint_f
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m.update({'flat': 0xA08460, 'look': 'hen'})
    return m


C.meta = meta_f
C.stats = lambda P, N, c, col: {'lidCol': 0x6A5038}


def _cells_f():
    F_ = B.FeatherCell
    brn, buff, pale, dk = hexc(0x6A5038), hexc(0xB89A6E), hexc(0xD4BC94), hexc(0x2E2014)

    def barred(dark, light, nb, k=0.6):
        def fn(s, t, side):
            b = sstep(0.4, 0.7, np.sin(t * nb * np.pi * 2 + 0.8 * np.abs(s)) * 0.5 + 0.5)
            return mix(np.tile(dark, (len(s), 1)), light, b * k)
        return fn

    def mot(s, t, side):
        c = mix(np.tile(buff, (len(s), 1)), brn, sstep(0.5, 0.15, np.abs(s)) * sstep(0.15, 0.4, t) * 0.8)
        return mix(c, pale, sstep(0.85, 0.95, t) * 0.5)

    def tail(s, t, side):
        b = sstep(0.55, 0.8, np.sin(t * 11 * np.pi * 2) * 0.5 + 0.5) * sstep(0.85, 0.3, np.abs(s))
        return mix(np.tile(buff, (len(s), 1)), dk, b * 0.75)

    return [F_('flight', barred(brn, pale, 8), w=0.6, outer=0.55, tip=0.45, shaft=dk),
            F_('round', barred(brn, pale, 6, 0.5), w=0.7, outer=0.8, tip=0.5, shaft=dk),
            F_('round', mot, w=0.8, outer=0.85, tip=0.85, shaft=dk),
            F_('round', mot, w=0.8, outer=0.9, tip=1.1, shaft=dk),
            F_('flight', tail, w=0.5, outer=0.8, tip=0.55, shaft=dk),
            F_('round', mot, w=0.75, outer=0.9, tip=0.8, shaft=dk),
            F_('round', mot, w=0.75, outer=0.9, tip=0.8, shaft=dk),
            F_('flight', mot, w=0.45, outer=0.9, tip=0.6, shaft=dk)]


FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=_cells_f)
