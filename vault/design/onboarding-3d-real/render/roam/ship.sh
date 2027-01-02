# builds the page and lays out his link's folder
cd /home/user/live/vault/design/onboarding-3d; cp index.html /tmp/index_app.html; python3 - <<'P'
p='index.html'; s=open(p).read(); s=s.replace('<title>StewardMD 3D intro</title>','<title>StewardMD 3D intro</title><meta name="claude:search" content="The StewardMD welcome in live 3D: a capsule with real places inside. Open it, choose who you are, walk in, and find your tools on the table.">',1); open(p,'w').write(s)
P
NODE_DIR=/home/user/tools node build.mjs > /tmp/build.log 2>&1 || echo "BUILD ERROR $(grep -m1 rror /tmp/build.log)"; cp /tmp/index_app.html index.html; cp StewardMD-3D.html /mnt/user-data/outputs/intro-live/index.html
