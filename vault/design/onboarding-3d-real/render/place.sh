# bash place.sh <place> : packs one lit place for his link and for the app
set -e; p=$1; S=/home/user/pl/$p; O=/mnt/user-data/outputs/intro-live/$p; rm -rf $O; Q=${Q:-82} python3 /home/user/pv/pack.py $S $S/geo.bin $O | tail -1; python3 - $O $p <<'P'
import sys, json; f=sys.argv[1]+'/place.json'; J=json.load(open(f)); W={'tower':1.6}
if sys.argv[2] in W: J['water']=W[sys.argv[2]]
E={'phc':3.0,'clinic-out':2.35}
if sys.argv[2] in E: J['end']=E[sys.argv[2]]
json.dump(J,open(f,'w'))
P
python3 /home/user/pv/jpack.py $O; du -sh $O
