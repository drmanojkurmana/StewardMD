#!/bin/bash
# lights every place, one after another
cd /home/user/r; for p in gh-night ward gh-gold duty phc er clinic-out clinic tower consult; do t=$SECONDS; python3 pkeys.py $p /home/user/pl/$p 640 10 all geo > /home/user/pl/$p.log 2>&1; echo "$p $((SECONDS-t))s $(ls /home/user/pl/$p | grep -vc _z) $(grep -c Error /home/user/pl/$p.log)"; done; rm -f /tmp/hold; echo PLACESDONE
