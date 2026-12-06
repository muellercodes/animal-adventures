# round 20: a mandarin duck hen, her own colors on the drake's mesh (mandarin.py, BASE): a gray head with a darker
# crown and crest, a white eye ring and a thin white line back from it, a white chin, an olive-brown back, a brown
# breast and flanks dappled with pale buff spots, a white belly, a gray-pink bill, dull yellow legs; her wing and tail
# in her own atlas colors (the speculum as his). Her json says "look": "hen", so the game leaves out his orange sails,
# whiskers and long crest feathers. Her ducklings use his baby maps. Run tools/blender/coat.py mandarinf after the
# mandarin.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mandarin.py')).read(), 'mandarin.py', 'exec'))
BASE = 'mandarin'
ID = 'mandarinf'

KH = {
    'gray': hexc(0x8C8882), 'crown': hexc(0x5E5A54), 'white': hexc(0xF0EEE8), 'brown': hexc(0x7A6A54), 'brownDk': hexc(0x55483A),
    'spot': hexc(0xD8C8A8), 'back': hexc(0x5E5444), 'belly': hexc(0xEAE8E2), 'bill': hexc(0x9A7C78), 'nail': hexc(0xD8C0B4),
    'leg': hexc(0xB8A060), 'claw': hexc(0x302A26), 'lid': hexc(0xE8E4DC),
}


def hen_paint(P, N, c):
    R, Pm, Nm, fl, sz, feath, pl = C._plum(P, N, c)
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    n1 = fbm(Pm * 40, 3, 11)
    fid = pl['id']
    cfa = np.maximum(pl['c'], 1e-4)
    Z = C._zones(Pm, Nm, R)
    E = C.EYE_C
    # brown body dappled with pale spots near each feather's tip, olive-brown back, white belly
    col = mix(np.tile(KH['brown'], (len(P), 1)), KH['brownDk'], sstep(0.55, 0.15, np.abs(pl['b']) / np.maximum(pl['w'], 1e-6)) * 0.35)
    spot = sstep(0.55, 0.3, np.hypot(pl['b'] / np.maximum(pl['w'], 1e-6), (pl['a'] + 0.35 * cfa) / np.maximum(0.3 * cfa, 1e-6))) * pl['cov']
    col = mix(col, KH['spot'], spot * 0.75 * (1 - np.maximum(Z['back'], Z['scap'])))
    col = mix(col, KH['back'], np.maximum(Z['back'], Z['scap']))
    col = mix(col, KH['belly'], Z['belly'] * 0.95)
    col = mix(col, KH['belly'], Z['vent'])
    col = mix(col, KH['back'] * 0.8, Z['rump'])
    # gray head and neck, darker crown and crest, white eye ring and the thin line back from it, white chin
    hd = np.clip(R['head'] + R['lids'] + R['neck'], 0, 1) * sstep(0.27, 0.3, y)
    hcol = mix(np.tile(KH['gray'], (len(P), 1)), KH['crown'], sstep(E[1] + 0.004, E[1] + 0.012, y) + sstep(0.14, 0.12, z) * sstep(0.37, 0.39, y))
    de = np.linalg.norm(Pm - E, axis=1)
    ring = sstep(C.EYE_R + 0.0034, C.EYE_R + 0.0022, de)
    line = sstep(0.0018, 0.0008, np.abs(y - (E[1] + 0.0005 + 0.12 * (E[2] - z)))) * sstep(E[2] - 0.002, E[2] - 0.006, z) * sstep(0.135, 0.15, z)
    chin = sstep(0.0, 0.5, Nm[:, 2] - Nm[:, 1]) * sstep(0.172, 0.186, z) * sstep(0.382, 0.374, y) * sstep(0.355, 0.365, y)
    hcol = mix(hcol, KH['white'], np.clip(ring + line + chin, 0, 1))
    col = mix(col, hcol, hd)
    acol = mix(np.tile(KH['back'], (len(P), 1)), KH['belly'], sstep(0.1, -0.3, Nm[:, 1]))
    col = mix(col, acol, R['arm'])
    col = mix(col, KH['belly'] * 0.9, R['drum'] * 0.7)
    shade = 1 - 0.07 * sstep(0.45 * cfa, 1.3 * cfa, -pl['a']) * pl['cov']
    col *= ((0.975 + 0.05 * fid) * shade)[:, None] * feath[:, None] + (1 - feath)[:, None]
    bl = R['bill']
    col = mix(col, KH['bill'], bl)
    nl = sstep(0.0008, -0.0004, c['nail'])
    col = mix(col, KH['nail'], np.maximum(R['nail'], nl * bl))
    col = mix(col, KH['gray'] * 0.8, R['lids'] * 0.7)
    lg = np.clip(R['tarsus'] + R['toes'] + R['web'], 0, 1)
    col = mix(col, KH['leg'], lg)
    col = mix(col, KH['claw'], R['claws'])
    rough = 0.82 + 0.06 * (n1 - 0.5)
    rough = np.where(bl > 0.5, 0.45, rough)
    rough = np.where(lg > 0.5, 0.55, rough)
    return np.clip(col, 0, 1).astype(F), np.clip(rough, 0.2, 0.95).astype(F)


def _hen_cells():
    F_ = B.FeatherCell
    vn = C._vn
    cells = _cells()

    def brn(s, t, side):
        return vn(s, t, hexc(0x5E5444), hexc(0x6E6452), 0.5)

    def gcov(s, t, side):
        return mix(vn(s, t, hexc(0x5E5444), hexc(0x4E4436), 0.4), hexc(0xF2F0EA), sstep(0.8, 0.86, t) * 0.8)
    return [cells[0], cells[1], F_('round', gcov, w=0.8, outer=0.85, tip=0.75, shaft=hexc(0x5A534A)),
            F_('round', brn, w=0.8, outer=0.9, tip=1.2, shaft=hexc(0x6A6258)), F_('round', brn, w=0.76, outer=0.85, tip=0.6, shaft=hexc(0x3A3028)),
            F_('round', brn, w=0.66, outer=0.85, tip=0.55, shaft=hexc(0x3A3428)), F_('round', brn, w=0.86, outer=0.95, tip=1.0, shaft=hexc(0x4A4034)),
            cells[7]]


C.paint = hen_paint
FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=_hen_cells)
C.FEATHER_ATLAS = FEATHER_ATLAS
_meta1 = C.meta


def _hen_meta(st):
    m = _meta1(st)
    m['look'] = 'hen'
    m['flat'] = 0x7A6E5E
    return m


C.meta = _hen_meta
