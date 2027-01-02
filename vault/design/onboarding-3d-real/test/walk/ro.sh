# bash ro.sh <w> <h> <out> <json> : stands at places inside the walk and takes pictures
for p in $(pgrep -f "pkeys.py"); do kill -STOP $p; done; timeout ${S:-100} node /tmp/roam.mjs /mnt/user-data/outputs/intro-live $1 $2 $3 2 "" "${D:-Internal Medicine}" "$4" 2>&1 | cut -c1-400; for p in $(pgrep -f "pkeys.py"); do kill -CONT $p; done
