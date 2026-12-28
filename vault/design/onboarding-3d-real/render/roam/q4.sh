#!/bin/bash
cd /home/user/r; L=/home/user/roam/q.log
python3 pbanner.py gh-gold /home/user/pl/gh-gold_x 640 10 x14,x15,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9,x10,x11,x12,x13,x16,x17 > /home/user/pl/ghb.log 2>&1; echo "banners $(date +%T)" >> $L
rm -rf /tmp/ghg; python3 pkeys.py gh-gold /tmp/ghg 640 10 k00,k01,k02,k03,k04,k05,a0,b0,a1,b1 geo > /home/user/pl/ghg.log 2>&1; echo "gh-gold guided $(date +%T)" >> $L
python3 pkeys.py med /home/user/pl/hi/med_x 1280 10 k04 > /home/user/pl/hi/med_x.log 2>&1; echo "hi med $(date +%T)" >> $L; echo Q4DONE >> $L
