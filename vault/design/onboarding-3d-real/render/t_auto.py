import sys; sys.path.insert(0, '/home/user/r')
from o import *; import k
def b():
    k.reset(); put(auto(), (0, 0, 0), float(sys.argv[3]) if len(sys.argv) > 3 else -.6); grid(40, 40, 1, 1, lambda x, y: 0, stone('#b9b4aa', '#a39d92', rough=.6)); k.sky(35, 120, .15); sun(35, 150, 4); camera((0, -5.4, 1.35), (0, 0, .82), 33)
b(); k.render('/home/user/r/o_auto.png', (int(sys.argv[1]),)*2, int(sys.argv[2]))
