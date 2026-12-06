# round 20: a girl sulphur-crested cockatoo: the boy exactly (cockatoo.py: his mesh, color map, feather atlas and baby
# maps), but with reddish brown eyes. Her json carries only that (coat.py OWN_COLOR = False). Run tools/blender/coat.py
# cockatoof after the cockatoo.
import os
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cockatoo.py')).read(), 'cockatoo.py', 'exec'))
BASE = 'cockatoo'
ID = 'cockatoof'
_M = sys.modules[__name__]
OWN_COLOR = False
del FEATHER_ATLAS
_meta_m = C.meta


def meta_f(st):
    m = _meta_m(st)
    m['eye'].update({'iris': 0x6A2A1C, 'irisR': 0.95, 'pupilR': 0.42})
    return m


C.meta = meta_f
