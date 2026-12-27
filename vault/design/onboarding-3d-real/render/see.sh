# bash see.sh place:key ... quick looks
for q in "$@"; do p=${q%%:*}; ks=${q#*:}; timeout 160 python3 pkeys.py $p /tmp/see_$p 360 8 $ks 2>&1 | grep "KEY\|Error\|line [0-9]\|cleared" ; done
