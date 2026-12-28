# bash placex.sh <place> [old|new] : a place one can walk about in: its guided pictures (old: from before the logo) and the standpoints for free walking, packed together
set -e; p=$1; X=/home/user/pl/${p}_x; M=/home/user/pl/${p}_m; rm -rf $M; mkdir -p $M; python3 - $p ${2:-new} <<'P'
import sys, json, os, shutil; p, k = sys.argv[1:3]; X=f'/home/user/pl/{p}_x'; O=f'/home/user/pl/{p}' if k=='old' else X; M=f'/home/user/pl/{p}_m'
j=json.load(open(X+'/keys.json')); o=json.load(open(O+'/keys.json')); K={**{a:b for a,b in o['keys'].items() if not b.get('x')}, **{a:b for a,b in j['keys'].items() if b.get('x')}}; n=0
for a in list(K):
    S=X if K[a].get('x') else O
    if not (os.path.exists(f'{S}/{a}.png') and os.path.exists(f'{S}/{a}_z.png')): del K[a]; continue
    os.symlink(f'{S}/{a}.png', f'{M}/{a}.png'); os.symlink(f'{S}/{a}_z.png', f'{M}/{a}_z.png'); n+=1
o['keys']=K; json.dump(o,open(M+'/keys.json','w')); g=X+'/geo.bin'; os.symlink(g if os.path.exists(g) else f'/home/user/pl/{p}_r/geo.bin', M+'/geo.bin'); print(p,n,'pictures')
P
H=/home/user/pl/hi; rm -f $H/${p}_m; [ "${2:-new}" = old ] && { [ -d $H/$p ] && ln -s $H/$p $H/${p}_m; } || { [ -d $H/${p}_x ] && ln -s $H/${p}_x $H/${p}_m; }
D=/mnt/user-data/outputs/intro-live/$p; case $p in wing*) export FREE=1;; esac; rm -rf $D; Q=${Q:-82} python3 /home/user/pv/pack.py $M $M/geo.bin $D | tail -1
python3 - $D $p <<'P'
import sys, json; f=sys.argv[1]+'/place.json'; J=json.load(open(f)); J['roam']=json.load(open(f'/home/user/roam/{sys.argv[2]}.roam.json')); json.dump(J,open(f,'w'),separators=(',',':'))
P
python3 /home/user/pv/jpack.py $D; du -sh $D
