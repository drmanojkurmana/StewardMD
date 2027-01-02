#!/bin/bash
cd /home/user/r
while pgrep -f "bash ./all.sh\|/all.sh" >/dev/null; do sleep 4; done
python3 s_t.py 1000 36 neuron neuronlit --force > all_n.log 2>&1
python3 s_e.py capstill 48 > all_c.log 2>&1
python3 s_e.py cap 860 26 >> all_c.log 2>&1
for n in lab talk; do [ -f /home/user/out/$n.done ] || { ./run.sh e $n final 2200 32 >> all_s.log 2>&1 && touch /home/user/out/$n.done; }; done
