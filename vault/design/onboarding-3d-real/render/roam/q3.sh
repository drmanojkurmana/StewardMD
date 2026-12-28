#!/bin/bash
cd /home/user/r; L=/home/user/roam/q.log
while pgrep -f "pkeys.py wing" > /dev/null; do sleep 2; done; echo "wing all $(date +%T)" >> $L
rm -f /home/user/pl/paed_x/x*.png; python3 pkeys.py paed /home/user/pl/paed_x 640 10 x0,x1,x2,x3,x4,x5,x6,x7 geo > /home/user/pl/paed_x.log 2>&1; echo "paed again $(date +%T)" >> $L
for p in paed med gh-gold; do python3 pkeys.py $p /home/user/pl/${p}_x 640 10 all >> /home/user/pl/${p}_x.log 2>&1; echo "$p all $(date +%T)" >> $L; done
for p in med paed; do python3 pkeys.py $p /home/user/pl/hi/${p}_x 1280 10 k04 > /home/user/pl/hi/${p}_x.log 2>&1; echo "hi $p $(date +%T)" >> $L; done; echo Q3DONE >> $L
