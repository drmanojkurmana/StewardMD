#!/bin/bash
cd /home/user/r; until grep -q "college centre" dq.log; do sleep 3; done
for p in tower ob paed icu ortho ent eye ct cath duty; do g=geo; [ $p = duty ] && g=; python3 pkeys.py $p /home/user/pl/$p 640 10 $([ $p = duty ] && echo e0,d0 || echo all) $g >> /home/user/pl/$p.log 2>&1; echo "$p room $(date +%T)" >> dq.log; done; echo MQDONE >> dq.log
