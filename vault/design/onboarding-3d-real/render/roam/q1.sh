#!/bin/bash
cd /home/user/r; L=/home/user/roam/q.log; X=x0,x1,x2,x3,x4,x5,x6,x7
for j in "med $X" "paed $X" "wing x0,x1,x2,x3,x4,x5,x6"; do set -- $j; python3 pkeys.py $1 /home/user/pl/$1_x 640 10 $2 geo > /home/user/pl/$1_x.log 2>&1; echo "$1 x $(date +%T)" >> $L; done
for p in wing med paed; do python3 pkeys.py $p /home/user/pl/${p}_x 640 10 all >> /home/user/pl/${p}_x.log 2>&1; echo "$p all $(date +%T)" >> $L; done
for p in med paed; do python3 pkeys.py $p /home/user/pl/hi/${p}_x 1280 10 k04 > /home/user/pl/hi/${p}_x.log 2>&1; echo "hi $p $(date +%T)" >> $L; done; echo Q1DONE >> $L
