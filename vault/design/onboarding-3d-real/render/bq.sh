#!/bin/bash
# the two new hospitals first, then the night hospital and the college road, then the eight rooms still missing
cd /home/user/r
for p in tower wingc onco wingo chemo linac petct proton gh-night; do [ $p = gh-night ] && g= || g=geo; python3 pkeys.py $p /home/user/pl/$p 640 10 all $g > /home/user/pl/$p.log 2>&1; echo "$p done $(date +%T)" >> dq.log; done
python3 keysc.py /home/user/pl/college_new 640 10 all > /home/user/pl/college_new.log 2>&1; echo "college centre $(date +%T)" >> dq.log
for p in ob paed icu ortho ent eye ct cath duty; do g=geo; [ $p = duty ] && g=; python3 pkeys.py $p /home/user/pl/$p 640 10 $([ $p = duty ] && echo e0,d0 || echo all) $g >> /home/user/pl/$p.log 2>&1; echo "$p done $(date +%T)" >> dq.log; done; echo BQDONE >> dq.log
