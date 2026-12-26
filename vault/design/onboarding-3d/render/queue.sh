#!/bin/bash
# renders the finals named in q.txt one after another; add lines any time
cd /home/user/r; touch q.txt done.txt
while true; do n=$(grep -vxF -f done.txt q.txt | head -1); if [ -z "$n" ]; then sleep 5; [ -f stop ] && exit; continue; fi; ./run.sh $n > log_$(echo $n|tr ' ' _).txt 2>&1; echo "$n" >> done.txt; f=$(echo $n|cut -d' ' -f1); cp /home/user/out/$f*.png /mnt/project-files/3d-onboarding/work/ 2>/dev/null; done
