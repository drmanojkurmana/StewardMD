#!/bin/bash
cd /home/user/r
for x in "phc" "duty" "a ward" "a med" "c college" "c hospital" "a surg" "b ob" "b paed" "d cath" "a icu" "a er" "b ana" "d ortho" "d eye" "d ent" "d radio" "d clinic" "d onco" "e lab" "e talk"; do n=${x##* }; [ -f /home/user/out/$n.done ] && continue; ./run.sh $x final 2200 32 >> all_s.log 2>&1 && [ -f /home/user/out/$n.png ] && touch /home/user/out/$n.done; done
