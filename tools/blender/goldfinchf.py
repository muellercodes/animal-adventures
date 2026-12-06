# round 20: a girl American goldfinch: the boy's body (goldfinch.py, the same mesh: BASE) with her own duller plumage:
# olive above, a dull yellow throat and breast, paler underneath, no black cap, a duller bill; brownish black wings with
# buff wing bars, an olive shoulder. Her own color map, feather atlas and settings; her chicks borrow the boy's baby maps.
# Run tools/blender/coat.py goldfinchf after the goldfinch.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'goldfinch.py')).read(), 'goldfinch.py', 'exec'))
BASE = 'goldfinch'
ID = 'goldfinchf'
_M = sys.modules[__name__]
# (no baby_paint(): her chicks use the boy's baby maps)

KF = dict(K, yellow=hexc(0xD8C44A), yellowHi=hexc(0xE2D05E), yellowDk=hexc(0xBCA840), back=hexc(0x9C9440), white=hexc(0xEEEADA),
          bill=hexc(0xC8A08A), billDk=hexc(0xA88070))


def paint_f(P, N, c):
    return paint_with(P, N, c, KF, cap_k=0.0)


C.paint = paint_f
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m['flat'] = 0xB0A44A
    return m


C.meta = meta_f
FEATHER_ATLAS = dict(FEATHER_ATLAS, cells=lambda: cells((hexc(0x2E2A24), hexc(0x6A6458), hexc(0xD8CCAE), hexc(0x8A8448), hexc(0x2A2620), hexc(0x1A1814))))
