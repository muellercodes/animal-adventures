# round 20: a girl eastern bluebird: the boy's body (bluebird.py, the same mesh: BASE) with her own plumage: gray-brown
# with a blue tinge on the head and the back, blue wings and tail (paler), a paler, duller orange breast, a white eye
# ring. Her own color map, feather atlas and settings; her chicks borrow the boy's baby maps. Run tools/blender/coat.py
# bluebirdf after the bluebird.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bluebird.py')).read(), 'bluebird.py', 'exec'))
BASE = 'bluebird'
ID = 'bluebirdf'
_M = sys.modules[__name__]
# (no baby_paint(): her chicks use the boy's baby maps)

KBF = dict(KBL, blue=hexc(0x6A7488), blueHi=hexc(0x7A8498), blueDk=hexc(0x58627A), orange=hexc(0xC88A5C), orangeHi=hexc(0xD49C70), orangeDk=hexc(0xB07850))


def paint_f(P, N, c):
    return paint_bb(P, N, c, KBF, ring_k=0.9)


C.paint = paint_f
_meta_b = C.meta


def meta_f(st):
    m = _meta_b(st)
    m['flat'] = 0x6A7080
    return m


C.meta = meta_f
FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=lambda: bb_cells((hexc(0x4A72C0), hexc(0x6A7690), hexc(0x34528E), hexc(0x8A9CC4), hexc(0x4468B0), hexc(0x1A1E28))))
