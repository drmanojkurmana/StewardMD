#!/bin/bash
cd /home/user/r; until grep -q "anaes doorway" dq.log; do sleep 2; done; sleep 1; kill -STOP 15171; kill 17109
for p in ward clinic; do python3 pkeys.py $p /home/user/pl/$p 640 10 e0,d0 >> /home/user/pl/$p.log 2>&1; echo "$p doorway $(date +%T)" >> dq.log; done; kill -CONT 15171
