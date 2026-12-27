#!/bin/bash
# lights the department rooms, one after another
cd /home/user/r; for p in "$@"; do t=$SECONDS; python3 pkeys.py $p /home/user/pl/$p 640 10 all geo > /home/user/pl/$p.log 2>&1; echo "$p $((SECONDS-t))s $(ls /home/user/pl/$p | grep -vc _z) $(grep Error /home/user/pl/$p.log | grep -vc CUEW)"; done; echo DEPDONE
