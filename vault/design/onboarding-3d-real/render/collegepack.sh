# the student's college: new straight road outside, the old stops from the doors on
rm -rf /tmp/mix3; mkdir -p /tmp/mix3; cp /home/user/kt/*.png /tmp/mix3/ 2>/dev/null; rm -f /tmp/mix3/k14* /tmp/mix3/k15*; cp /home/user/k1/*.png /tmp/mix3/; cp /home/user/pl/college_new/*.png /tmp/mix3/
python3 - <<'P'
import json,os
a=json.load(open('/home/user/kg3/keys.json')); b=json.load(open('/home/user/pl/college_new/keys.json')); D='/tmp/mix3/'
keep={k:q for k,q in a['keys'].items() if q['s']>=7.05 and os.path.exists(D+k+'.png') and os.path.exists(D+k+'_z.png')}
print('old kept',sorted((q['s'],k) for k,q in keep.items())); a['keys']={**b['keys'],**keep}; a['path']=b['path']; json.dump(a,open(D+'keys.json','w'))
P
O=/mnt/user-data/outputs/intro-live/college; rm -rf $O; Q=82 python3 /home/user/pv/pack.py /tmp/mix3 /home/user/kg3/geo.bin $O | tail -1; python3 /home/user/pv/jpack.py $O; du -sh $O
