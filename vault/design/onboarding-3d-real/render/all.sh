#!/bin/bash
cd /home/user/r
python3 s_t.py 1000 36 > all_t.log 2>&1
for x in "phc" "duty" "a ward" "a med" "a surg" "a icu" "a er" "b ob" "b paed" "b ana" "c college" "c hospital" "d ortho" "d eye" "d ent" "d radio" "d cath" "d clinic" "d onco"; do n=${x##* }; [ -f /home/user/out/$n.done ] && continue; ./run.sh $x final 2200 32 >> all_s.log 2>&1 && [ -f /home/user/out/$n.png ] && touch /home/user/out/$n.done; done
