P=$(pgrep -f "pkeys.py"); kill -STOP $P; i=0; rm -f /tmp/jq*
for a in "$@"; do set -- $a; (timeout 400 node /tmp/jump.mjs /mnt/user-data/outputs/intro-live 260 420 /tmp/jq$i $1 "${2//_/ }" > /tmp/jq$i.log 2>&1) & i=$((i+1)); done; wait; kill -CONT $P; for j in $(seq 0 $((i-1))); do grep "^rror\|ERR-free\|closed\|rror:" /tmp/jq$j.log | cut -c1-300; done; ls /tmp/jq* 2>/dev/null
