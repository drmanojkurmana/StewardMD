#!/bin/bash
cd /home/user/r; python3 pkeys.py tower /home/user/pl/tower 640 10 a2,b2 > /home/user/pl/tower2.log 2>&1; echo "tower sides $(date +%T)" >> dq.log
n=cancer; python3 bake.py isl_pl cancer $n 2048 32 > /tmp/iq_$n.log 2>&1; python3 compose.py $n 1.0 >> /tmp/iq_$n.log 2>&1; python3 slim.py $n >> /tmp/iq_$n.log 2>&1; echo "small cancer ok $(date +%T)" >> dq.log
