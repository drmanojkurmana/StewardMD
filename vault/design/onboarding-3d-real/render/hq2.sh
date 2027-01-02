#!/bin/bash
cd /home/user/r; python3 pkeys.py gh-night /home/user/pl/gh-night 640 10 all > /home/user/pl/gh-night.log 2>&1; echo "gh-night centre $(date +%T)" >> dq.log
python3 keysc.py /home/user/pl/college_new 640 10 all > /home/user/pl/college_new.log 2>&1; echo "college centre $(date +%T)" >> dq.log; echo HQDONE >> dq.log
