#!/bin/bash
cd /home/user/r; L=/home/user/roam/q.log; X=x0,x1,x2,x3,x4,x5,x6,x7,x8,x9,x10,x11
while pgrep -f "pkeys.py paed" > /dev/null; do sleep 2; done; echo "paed x $(date +%T)" >> $L
python3 pkeys.py wing /home/user/pl/wing_x 640 10 x0,x1,x2,x3,x4,x5,x6 geo > /home/user/pl/wing_x.log 2>&1; echo "wing x $(date +%T)" >> $L
python3 pkeys.py gh-gold /home/user/pl/gh-gold_x 640 10 $X geo > /home/user/pl/gh-gold_x.log 2>&1; echo "gh-gold x $(date +%T)" >> $L
rm -rf /home/user/pl/paed_x; python3 pkeys.py paed /home/user/pl/paed_x 640 10 x0,x1,x2,x3,x4,x5,x6,x7 geo > /home/user/pl/paed_x.log 2>&1; echo "paed again $(date +%T)" >> $L
for p in wing med paed gh-gold; do python3 pkeys.py $p /home/user/pl/${p}_x 640 10 all >> /home/user/pl/${p}_x.log 2>&1; echo "$p all $(date +%T)" >> $L; done
for p in med paed; do python3 pkeys.py $p /home/user/pl/hi/${p}_x 1280 10 k04 > /home/user/pl/hi/${p}_x.log 2>&1; echo "hi $p $(date +%T)" >> $L; done; echo Q2DONE >> $L
