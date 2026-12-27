# runs a command with my own background lighting paused
P=$(pgrep -f "pkeys.py (ward|clinic) "); [ -n "$P" ] && kill -STOP $P; "$@"; [ -n "$P" ] && kill -CONT $P; true
