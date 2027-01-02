#!/bin/bash
cd /home/user/r; for p in gh-gold gh-night; do python3 pkeys.py $p /home/user/pl/$p 640 10 all > /home/user/pl/$p.log 2>&1; echo "$p centre $(date +%T)" >> dq.log; done
python3 keysc.py /home/user/pl/college_new 640 10 all > /home/user/pl/college_new.log 2>&1; echo "college centre $(date +%T)" >> dq.log; for x in $(pgrep -f "pkeys.py wing"); do kill -CONT $x; done
