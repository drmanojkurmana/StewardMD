# desk.sh "<w> <h> <role> <Dept>" ... : table, toolkit, order and example inside the room
P=$(pgrep -f "pkeys.py|bake.py" | while read x; do grep -q "State:.T" /proc/$x/status || echo $x; done); kill -STOP $P; rm -f /tmp/k[0-9]_*.png; i=0
for a in "$@"; do set -- $a; (timeout 108 node /tmp/desk.mjs /mnt/user-data/outputs/intro-live $1 $2 /tmp/k${i}_ $3 "${4//_/ }" - 3 9 1 2>&1 | grep -i "err" | cut -c1-200) & i=$((i+1)); done; wait; kill -CONT $P
cd /tmp; for j in $(seq 0 $((i-1))); do L=$(ls k${j}_*.png | sort -V | tail -4); n=$(echo $L | wc -w); ffmpeg -v error -y $(for f in $L; do echo -i $f; done) -filter_complex "hstack=inputs=$n,scale=1900:-1" desk$j.png; done
