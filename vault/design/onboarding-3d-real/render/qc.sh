#!/bin/bash
cd /home/user/r
while pgrep -f "^/bin/bash /home/user/r/qa.sh" >/dev/null; do sleep 5; done
python3 s_t.py 1000 36 narke research kxinbox "$@" > all_t3.log 2>&1
