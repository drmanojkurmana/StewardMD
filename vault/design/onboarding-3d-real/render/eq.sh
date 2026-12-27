#!/bin/bash
cd /home/user/r; kill -STOP $1 2>/dev/null
for p in med phcroom er surg anaes; do python3 pkeys.py $p /home/user/pl/$p 640 10 e0,d0 >> /home/user/pl/$p.log 2>&1; echo "$p doorway $(date +%T)" >> dq.log; done; kill -CONT 15171 17109
