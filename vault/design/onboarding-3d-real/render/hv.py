import sys; sys.path.insert(0,'/home/user/r')
import k, heli; from k import *
k.reset(); heli.helipad((0,0,0)); k.sky(24,-128,.15,1,1.5,1); sun(24,-128,5,'#ffd29a',.6); camera((-9,-19,5.5),(0,0,1.8),42); k.render('/tmp/heli.png',(760,460),14)
