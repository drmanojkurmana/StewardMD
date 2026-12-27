#!/bin/bash
cd /home/user/r; python3 pkeys.py wing /home/user/pl/wing 64 1 none geo >> /home/user/pl/wing.log 2>&1; until grep -q "clinic doorway" dq.log; do sleep 2; done
python3 pkeys.py wing /home/user/pl/wing 640 10 cm,c5,d_paed,d_ob >> /home/user/pl/wing.log 2>&1; echo WINGCM >> dq.log
python3 pkeys.py wing /home/user/pl/wing 640 10 all >> /home/user/pl/wing.log 2>&1; echo WINGDONE >> dq.log
