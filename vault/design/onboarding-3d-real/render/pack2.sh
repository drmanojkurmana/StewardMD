# full intro site: bash pack2.sh
rm -rf /tmp/mix2; mkdir -p /tmp/mix2; cp /home/user/kt/*.png /tmp/mix2/ 2>/dev/null; rm -f /tmp/mix2/k14* /tmp/mix2/k15*; cp /home/user/k1/*.png /tmp/mix2/
for f in /tmp/mix2/*.png; do case $f in *_z.png) ;; *) [ -f ${f%.png}_z.png ] || rm -f $f;; esac; done
cp ${KJ:-/home/user/kg3}/keys.json /tmp/mix2/; cd /home/user/pv; rm -rf site2; mkdir -p site2/models; python3 pack.py /tmp/mix2 ${KJ:-/home/user/kg3}/geo.bin site2/college | tail -1
cp /home/user/live/vault/design/onboarding-3d/StewardMD-3D.html site2/index.html; cp /home/user/live/models/room_env.webp /home/user/live/models/t-*.webp /home/user/live/models/t-*2.bin site2/models/; rm -f site2/models/t-*_env.webp; cp /home/user/live/models/{college,ward}2.bin /home/user/live/models/{college,ward}{,_env}.webp site2/models/; du -sh site2
