#!/bin/bash
cd /home/user/r
while pgrep -f "^/bin/bash /home/user/r/qb.sh" >/dev/null; do sleep 5; done
./qb.sh
