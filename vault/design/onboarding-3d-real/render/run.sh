#!/bin/bash
# run.sh scene px spp [crop]
cd /home/user/r; python3 s_$1.py ${@:2} 2>&1 | grep -v -E "WARN|Saved|INFO|^Info|cycles  |^$" | tail -25
