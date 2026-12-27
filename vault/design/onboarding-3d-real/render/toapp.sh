# saves the live version (source, page, places, render scripts) into the repository, switched off: vault/design/onboarding-3d-real
W=/home/user/work/m2; T=$W/vault/design/onboarding-3d-real; S=/home/user/live/vault/design/onboarding-3d; cd $W
for f in $S/*.mjs $S/index.html $S/*.woff2 $S/*.png $S/REVIEW.md; do cp $f $T/ 2>/dev/null; done; cp $S/src/*.js $T/src/
cp /home/user/r/*.py /home/user/r/*.sh $T/render/ 2>/dev/null; cp /home/user/pv/*.sh /home/user/pv/*.py $T/render/; mkdir -p $T/test/walk; cp /tmp/{jump,seat,film15,shot,steps,tools,desk,ui01}.mjs /tmp/{jumps,seats,steps,tools,desk,one,two}.sh $T/test/walk/ 2>/dev/null
node $T/ship-app.mjs /mnt/user-data/outputs/intro-live $T/app | tail -1; (cd $T && NODE_DIR=/home/user/tools node build.mjs | tail -1); [ -f $T/StewardMD-3D.html ] && mv $T/StewardMD-3D.html $T/app/onboard-3d.html
git checkout -- onboard-3d.html; git add vault/design/onboarding-3d-real; git status --short | grep -v "vault/design/onboarding-3d-real" | head -3; git commit -qm "${1:-3D onboarding: next step}

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git push -q origin claude/onboard-3d-ten 2>&1 | grep -i "error\|reject"; git log --oneline -1; git status -sb | head -1
