#!/bin/bash
cd /home/user/r; while read f n g; do t=$SECONDS; python3 bake.py isl_pl $f $n 2048 32 > /tmp/iq_$n.log 2>&1; python3 compose.py $n $g >> /tmp/iq_$n.log 2>&1; python3 slim.py $n >> /tmp/iq_$n.log 2>&1; echo "small $n $((SECONDS-t))s $(date +%T)" >> dq.log; done <<'L'
tower_ tower 1.0
cancer cancer 1.0
L
