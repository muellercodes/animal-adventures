# round 20: a girl house sparrow: the boy's body (sparrow.py, the same mesh: BASE) with her own plain plumage: buff-brown
# with a pale buff stripe over the eye, a dark line behind the eye, a gray-brown crown, buff-gray cheeks and underparts,
# no bib and no chestnut, a streaked back, a horn-colored bill; paler coverts with a buff wing bar. Her own color map,
# feather atlas and settings; her chicks borrow the boy's baby maps. Run tools/blender/coat.py sparrowf after the sparrow.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sparrow.py')).read(), 'sparrow.py', 'exec'))
BASE = 'sparrow'
ID = 'sparrowf'
_M = sys.modules[__name__]
# (no baby_paint(): her chicks use the boy's baby maps)

KF = dict(K, brown=hexc(0x8A6C4A), brownHi=hexc(0x9C7E5A), streak=hexc(0x34281A), crown=hexc(0x7A6A56), crownHi=hexc(0x887862),
          cheek=hexc(0xA49884), under=hexc(0xB2A894), underSh=hexc(0x988E7A), rump=hexc(0x8A7C68), sup=hexc(0xD2C4A4), eyeline=hexc(0x4E3C2A),
          bill=hexc(0xB8A07A), billHi=hexc(0x8A7656))


def paint_f(P, N, c):
    return paint_with(P, N, c, KF, girl=True)


C.paint = paint_f
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m['flat'] = 0x8A7458
    return m


C.meta = meta_f
FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=lambda: cells((hexc(0x3A3024), hexc(0xB4966E), hexc(0x8E7454), hexc(0xB09070), hexc(0xE4D8C0), hexc(0x6A5640), hexc(0x2A2218))))
