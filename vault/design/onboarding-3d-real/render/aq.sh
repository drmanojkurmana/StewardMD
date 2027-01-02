#!/bin/bash
# superspeciality first: building, corridor; then the night hospital and the college road; then the small tower bakes beside them
cd /home/user/r
python3 pkeys.py tower /home/user/pl/tower 640 10 all geo > /home/user/pl/tower.log 2>&1; echo "tower done $(date +%T)" >> dq.log
python3 pkeys.py wingc /home/user/pl/wingc 640 10 all geo > /home/user/pl/wingc.log 2>&1; echo "wingc done $(date +%T)" >> dq.log
./hq2.sh
