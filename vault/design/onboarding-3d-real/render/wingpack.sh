# bash wingpack.sh <wing|wingc|wingo> : packs a corridor
p=$1; S=/home/user/pl/$p; O=/mnt/user-data/outputs/intro-live/$p; rm -rf $O; FREE=1 Q=82 python3 /home/user/pv/pack.py $S $S/geo.bin $O | tail -1; python3 /home/user/pv/jpack.py $O; bash /home/user/pv/zip.py 2>/dev/null; du -sh $O
