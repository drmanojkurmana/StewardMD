# two.sh "<w> <h> <role> <d1> <d2> <step> <skip> <zoomframes>" "<...>" ; departments use _ for spaces
P=$(pgrep -f "pkeys.py|bake.py" | while read x; do grep -q "State:.T" /proc/$x/status || echo $x; done); for p in $P; do kill -STOP $p; done
rm -f /tmp/u[0-9]*.png /tmp/v[0-9]*.png
run(){ set -- $1 $2; timeout 108 node /tmp/shot.mjs /mnt/user-data/outputs/intro-live $2 $3 /tmp/$1 $4 "${5//_/ }" "${6//_/ }" $7 $8 $9 ${10} 2>&1 | grep -i "err\|seated" | cut -c1-120; }
run u "$1" & run v "$2" & wait; for p in $P; do kill -CONT $p; done; cd /tmp
for o in u v; do L=$(ls $o[0-9]*.png | sort -V); N=$(echo $L | wc -w); C=${C:-12}; ffmpeg -v error -y $(for f in $L; do echo -i $f; done) -filter_complex "$(for i in $(seq 0 $((N-1))); do echo -n "[$i]scale=${S:-170}:-1[v$i];"; done)$(for i in $(seq 0 $((N-1))); do echo -n "[v$i]"; done)concat=n=$N:v=1,tile=${C}x$(( (N+C-1)/C ))" -frames:v 1 $o.png; done; ffmpeg -v error -y -i u.png -i v.png -filter_complex vstack uv.png
