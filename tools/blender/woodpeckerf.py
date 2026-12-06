# round 20: a girl pileated woodpecker: the boy's body (woodpecker.py, the same mesh: BASE) with her own head marks: a
# black forehead (the red crest starts over the eye) and a black moustache instead of a red one. Her own color map; she
# keeps the boy's feather atlas (the same black and white), and her chicks borrow his baby maps. Run tools/blender/coat.py
# woodpeckerf after the woodpecker.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'woodpecker.py')).read(), 'woodpecker.py', 'exec'))
BASE = 'woodpecker'
ID = 'woodpeckerf'
_M = sys.modules[__name__]
# (no baby_paint(): her chicks use the boy's baby maps; no FEATHER_ATLAS of her own: she keeps his)
del FEATHER_ATLAS


def paint_f(P, N, c):
    return paint_with(P, N, c, K, girl=True)


C.paint = paint_f
