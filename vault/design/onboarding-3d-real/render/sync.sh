# copies every finished small building and tool to his link's folder and rebuilds the page
M=/mnt/user-data/outputs/intro-live/models; L=/home/user/live/models; cd $L
for n in hospnight hospital phc tower clinic cancer; do [ -f ${n}_env2.png ] && [ -f ${n}2.bin ] && [ ${n}_env2.png -nt ${n}_env.webp ] && python3 -c "import sys;from PIL import Image;Image.open(sys.argv[1]+'_env2.png').convert('RGB').save(sys.argv[1]+'_env.webp',quality=88)" $n; done
for n in college hospnight hospital phc tower clinic cancer; do [ -f ${n}2.bin ] && [ -f ${n}.webp ] && [ -f ${n}_env.webp ] && [ ${n}2.bin -nt $M/${n}2.bin ] && cp ${n}2.bin ${n}.webp ${n}_env.webp $M/; done; rm -f $M/ward*
python3 /home/user/r/mkreal.py; for f in t-*2.bin; do n=${f%2.bin}; [ -f ${n}_sh.webp ] && [ -f $n.json ] && [ $f -nt $M/$f ] && cp $f $n.webp ${n}_sh.webp $M/; done
bash /home/user/pv/ship.sh; python3 /home/user/pv/zip.py /mnt/user-data/outputs/intro-live; du -sh /mnt/user-data/outputs/intro-live/*
