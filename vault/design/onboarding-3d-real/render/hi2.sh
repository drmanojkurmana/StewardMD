#!/bin/bash
# the last stop of every room about 1.6 times as sharp, once everything else is lit
cd /home/user/r; until grep -q "^BQDONE" dq.log && grep -q "^clinicout2 done" dq.log; do sleep 5; done
for q in med:k04 er:k06 surg:k04 anaes:k04 icu:k04 ob:k04 paed:k04 ortho:k04 ent:k04 eye:k04 ct:k04 cath:k04 phcroom:k04 clinic:k06 ward:k06 linac:k04 petct:k04 proton:k04 chemo:k04; do p=${q%:*}; k=${q#*:}; [ -f /home/user/pl/hi/$p/$k.png ] || python3 pkeys.py $p /home/user/pl/hi/$p 1024 8 $k > /home/user/pl/hi/$p.log 2>&1; echo "hi $p $(date +%T)" >> dq.log; done; echo HIDONE >> dq.log
