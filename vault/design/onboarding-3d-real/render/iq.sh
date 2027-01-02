#!/bin/bash
cd /home/user/r; while read f n g; do t=$SECONDS; python3 bake.py isl_pl $f $n 2048 32 > /tmp/iq_$n.log 2>&1; python3 compose.py $n $g >> /tmp/iq_$n.log 2>&1; python3 slim.py $n >> /tmp/iq_$n.log 2>&1; echo "$n $((SECONDS-t))s $(ls -la /home/user/live/models/${n}2.bin | awk '{print $5}') $(grep -c Error /tmp/iq_$n.log)"; done <<'L'
hosp_night hospnight 1.35
phc phc 1.0
clinic clinic 1.25
hosp_day hospital 1.0
tower_ tower 1.0
L
echo ISLDONE
