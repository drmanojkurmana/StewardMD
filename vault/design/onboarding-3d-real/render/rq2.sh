#!/bin/bash
# ward, clinic (no pale reflections, wired lights), then the clinic street, then the children's ward
cd /home/user/r; one() { nice python3 pkeys.py $1 /home/user/pl/${1}_n 640 10 all geo > /home/user/pl/${1}_n.log 2>&1; [ -n "$2" ] && nice python3 pkeys.py $1 /home/user/pl/hi/${1}_n 1280 10 $2 > /home/user/pl/hi/${1}_n.log 2>&1; echo "$1 third $(date +%T)" >> dq.log; }
(one ward k06; one clinic-out) & (one clinic k06; until [ -f /tmp/paed.ok ]; do sleep 3; done; one paed k04) & wait; echo RQ2DONE >> dq.log
