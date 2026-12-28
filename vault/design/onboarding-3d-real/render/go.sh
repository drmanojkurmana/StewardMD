# go.sh : gather newest lit stops, pack, copy page
rm -rf /tmp/mix; mkdir -p /tmp/mix; cp /home/user/kt/*.png /tmp/mix/ 2>/dev/null; cp /home/user/k1/*.png /tmp/mix/
for f in /tmp/mix/k??.png /tmp/mix/[ablr]?.png; do b=${f%.png}; [ -f ${b}_z.png ] || rm -f $f; done
cp /home/user/kg2/keys.json /tmp/mix/; cd /home/user/pv; rm -rf site; python3 pack.py /tmp/mix /home/user/kg2/geo.bin site | tail -1; cp app.js index.html three.module.min.js site/; du -sh site
