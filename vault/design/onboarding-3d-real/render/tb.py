# the real tools as live objects for the teaching table, lit like the anatomy room: python3 bake.py tb prep t-prep 1024 48
from s_t import *; import s_t, k, bpy
def room(fn):
    k.reset(); w = wood('#8a5630', '#5a371c', '#a9713f', 'anattable', 0, .34, 2.6); fn(); box(3, 3, .02, (0, 0, -.021), w, r=0)
    area((-.6, 2.4, 1.5), (0, 0, .1), (1.6, 1.8), 46, '#e8efff'); area((-1.9, .9, 1.7), (0, 0, .1), (.35, .35), 34, '#ffdcae'); area((.8, -1.9, 1.7), (0, 0, .1), (1.6, 1.6), 24, '#fff1dc'); area((0, 0, 2.6), (0, 0, 0), (2.4, 2.4), 16, '#fff6ea')
    camera((0, -1.5, .8), (0, 0, .1), 26, level=False)
HIDE = lambda c, n: c.z < -.0005
ENV = (0, -.45, .35); KEEP = 3.0
raw = lambda n: globals()['t_'+n] if 't_'+n in globals() else getattr(s_t, 't_'+n)
def prep(): room(raw('prep'))
def clinix(): room(raw('clinix'))
def kardiox(): room(raw('kardiox'))
def see():
    for n in ('prep', 'clinix', 'kardiox'): globals()[n](); render(f'/tmp/tb_{n}.png', (420, 420), 16, exposure=.1); print(n, [round(max((o.matrix_world@Vector(c))[i] for o in bpy.data.objects if o.type == 'MESH' and o.dimensions.x < 2 for c in o.bound_box), 3) for i in range(3)])
def __getattr__(n):   # any tool by its short name
    if n.startswith('_') or not hasattr(s_t, 't_'+n): raise AttributeError(n)
    return lambda: room(getattr(s_t, 't_'+n))
for _n in [x[2:] for x in dir(s_t) if x.startswith('t_')]: globals()[_n] = (lambda q: lambda: room(getattr(s_t, 't_'+q)))(_n)   # the tool, never a room of the same name
