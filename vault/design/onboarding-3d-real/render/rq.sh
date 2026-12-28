#!/bin/bash
# ward and clinic desks cleared: lit again, then the last stop twice as sharp
cd /home/user/r; for p in ward clinic; do (nice python3 pkeys.py $p /home/user/pl/${p}_n 640 10 all geo > /home/user/pl/${p}_n.log 2>&1; nice python3 pkeys.py $p /home/user/pl/hi/${p}_n 1280 10 k04 > /home/user/pl/hi/${p}_n.log 2>&1; echo "$p again $(date +%T)" >> dq.log) & done; wait; echo RQDONE >> dq.log
