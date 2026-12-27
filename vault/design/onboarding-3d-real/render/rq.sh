#!/bin/bash
# rooms' doorway and floor views, then the rest in order of need
cd /home/user/r; until grep -q WINGDONE dq.log; do sleep 3; done
for p in med er surg anaes phcroom ward clinic; do python3 pkeys.py $p /home/user/pl/$p 640 10 e0,d0 >> /home/user/pl/$p.log 2>&1; echo "$p doorway" >> dq.log; done; echo RQDONE >> dq.log
