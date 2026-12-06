# round 20: a California quail hen: the male's body (quail.py, the same mesh: BASE) with her own colors. A plain
# gray-brown face and throat finely streaked (no black bib, no white lines), a brown crown, a gray-brown breast, a buff
# belly scaled in dark brown with no chestnut patch, brown flanks streaked white, an olive-brown back, and a smaller
# dark brown plume (the game's blades, shorter for her). Her own color map and feather atlas; her chicks borrow the
# male's baby maps. Her json says "look": "hen". Run tools/blender/coat.py quailf after the quail.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'quail.py')).read(), 'quail.py', 'exec'))
BASE = 'quail'
ID = 'quailf'
# (no baby_paint(): her chicks use the male's baby maps)

KF = {'face': hexc(0x5A5046), 'breast': hexc(0x5A5650), 'belly': hexc(0xB8A884), 'scale': hexc(0x3A2C20), 'crown': hexc(0x5A4430), 'olive': hexc(0x584E3C)}


def paint_f(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n = len(P)
    n1 = fbm(Pm * 40, 3, 11)
    cfa = np.maximum(pl['c'], 1e-4)
    e, cov, fid = pl['e'], pl['cov'], pl['id']
    rel = np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)
    col = mix(np.tile(KF['olive'], (n, 1)), K['brown'], sstep(0.2, 0.8, Nm[:, 1]) * 0.3)
    front = sstep(0.2, -0.3, Nm[:, 1] - 0.6 * Nm[:, 2])
    breast = front * sstep(0.02, 0.06, z) * sstep(0.2, 0.26, y)
    col = mix(col, KF['breast'], breast)
    belly = sstep(-0.45, -0.8, Nm[:, 1]) * sstep(0.07, 0.02, z) * (1 - breast)
    col = mix(col, mix(np.tile(KF['belly'], (n, 1)), KF['scale'], sstep(0.12 * cfa, 0.06 * cfa, e) * cov * 0.6), belly)
    flank = sstep(0.45, 0.8, np.abs(Nm[:, 0])) * sstep(0.05, -0.0, z) * sstep(0.3, 0.27, y) * (1 - belly) * (1 - breast)
    col = mix(col, mix(np.tile(K['brown'], (n, 1)), K['white'], sstep(0.14, 0.05, rel) * sstep(0.1 * cfa, 0.3 * cfa, e) * 0.8), flank)
    col = mix(col, col * 0.75, sstep(0.4 * cfa, 1.2 * cfa, -pl['a']) * 0.35 * cov)
    col *= ((0.95 + 0.1 * fid) * (0.94 + 0.12 * n1))[:, None]
    crown, fore, brow, bib, rim, nape = _face_zones(Pm, Nm, R)
    hd = np.clip(R['head'] + R['lids'] + R['neck'] * sstep(0.335, 0.35, y), 0, 1)
    fcol = mix(np.tile(KF['face'], (n, 1)), KF['scale'], sstep(0.55, 0.8, fbm(Pm * V(700, 160, 700), 2, 44)) * 0.4)
    col = mix(col, fcol, hd * (1 - crown))
    col = mix(col, KF['crown'], crown)
    col = mix(col, K['bill'], R['bill'])
    lg = np.clip(R['tarsus'] + R['toes'], 0, 1)
    sc = B.scutes(Pm, V(0, 1, 0), 0.0035, 41)[1]
    col = mix(col, mix(np.tile(K['leg'], (n, 1)), K['legDk'], sc * 0.45), lg)
    col = mix(col, K['claw'], R['claws'])
    col = mix(col, K['lid'], R['lids'] * 0.8)
    rough = 0.78 + 0.06 * (n1 - 0.5)
    rough = np.where(R['bill'] > 0.5, 0.4, rough)
    rough = np.where(lg > 0.5, 0.5, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


C.paint = paint_f
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m.update({'flat': 0x6E6250, 'look': 'hen'})
    return m


C.meta = meta_f


def _cells_f():
    cells = _cells()
    F_ = B.FeatherCell
    dk = hexc(0x3A2C20)

    def plume(s, t, side):
        return mix(np.tile(dk, (len(s), 1)), hexc(0x5A4A3A), sstep(0.5, 0.0, t) * 0.5)
    cells[6] = F_('round', plume, w=0.95, outer=1.0, tip=1.6, shaft=dk)
    return cells


FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=_cells_f)
