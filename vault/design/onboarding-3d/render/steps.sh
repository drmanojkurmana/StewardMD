# steps.sh W H role Dept : toolkit, order, ready, map and one example
P=$(pgrep -f "pkeys.py|bake.py" | while read x; do grep -q "State:.T" /proc/$x/status || echo $x; done); kill -STOP $P
timeout 110 node /tmp/steps.mjs /mnt/user-data/outputs/intro-live $1 $2 /tmp/st_ $3 "${4//_/ }" 2>&1 | cut -c1-200 | tail -8; kill -CONT $P
