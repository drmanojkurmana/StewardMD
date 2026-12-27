#!/bin/bash
# the last stop of every room twice as sharp, once everything else is lit
cd /home/user/r; until grep -q BQDONE dq.log; do sleep 5; done
for p in linac petct proton chemo med surg anaes er phcroom ward clinic ob paed icu ortho ent eye ct cath; do [ -f /home/user/pl/hi/$p/k04.png ] || python3 pkeys.py $p /home/user/pl/hi/$p 1280 10 k04 > /home/user/pl/hi/$p.log 2>&1; echo "hi $p $(date +%T)" >> dq.log; done; echo HIDONE >> dq.log
