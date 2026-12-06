# round 20: a girl budgerigar: the boy's body (budgie.py, the same mesh: BASE) with her own color map, which differs only
# in the cere over the beak: tan-brown instead of blue. She keeps the boy's feather atlas and her chicks his baby maps.
# Run tools/blender/coat.py budgief after the budgie.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'budgie.py')).read(), 'budgie.py', 'exec'))
BASE = 'budgie'
ID = 'budgief'
_M = sys.modules[__name__]
del FEATHER_ATLAS
KF = dict(K, cere=hexc(0xB08A62), cereHi=hexc(0xC8A47C))


def paint_f(P, N, c):
    return paint_with(P, N, c, KF)


C.paint = paint_f
