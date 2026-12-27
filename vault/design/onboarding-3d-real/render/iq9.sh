#!/bin/bash
cd /home/user/r; n=hospnight; python3 bake.py isl_pl hosp_night $n 2048 32 > /tmp/iq_$n.log 2>&1; python3 compose.py $n 1.5 >> /tmp/iq_$n.log 2>&1; python3 slim.py $n >> /tmp/iq_$n.log 2>&1; echo "small hospnight $(date +%T)" >> dq.log
