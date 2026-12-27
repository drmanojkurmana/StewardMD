# seats.sh "<w> <h> <role> <Dept>" ... : one picture at the table for each
P=$(pgrep -f "pkeys.py|bake.py" | while read x; do grep -q "State:.T" /proc/$x/status || echo $x; done); kill -STOP $P; rm -f /tmp/s[0-9]_*.png; i=0
for a in "$@"; do set -- $a; (timeout 105 node /tmp/seat.mjs /mnt/user-data/outputs/intro-live $1 $2 /tmp/s${i}_ $3 "${4//_/ }" - 3 9 1 2>&1 | grep -i "err" | cut -c1-140) & i=$((i+1)); done; wait; kill -CONT $P
cd /tmp; L=$(for j in $(seq 0 $((i-1))); do ls s${j}_*.png | sort -V | tail -1; done); n=$(echo $L | wc -w); ffmpeg -v error -y $(for f in $L; do echo -i $f; done) -filter_complex "$(for j in $(seq 0 $((n-1))); do echo -n "[$j]scale=-1:820[v$j];"; done)$(for j in $(seq 0 $((n-1))); do echo -n "[v$j]"; done)hstack=inputs=$n" seats.png
