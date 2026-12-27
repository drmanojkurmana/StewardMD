# writes the list of tools that have a real baked model, with their true size: python3 mkreal.py
import json, os, glob
M = '/home/user/live/models/'; m = json.load(open('/home/user/r/toolmap.json')); L = []; P = '/home/user/live/vault/design/onboarding-3d/src/real-tools.js'; import re; old = {q[1]: q[0] for q in re.findall(r"^(  '[^\n]*?: \['(\w+)'[^\n\]]*\]),?$", open(P).read(), re.M)}
for name, i in m.items():
    if all(os.path.exists(f'{M}t-{i}{e}') for e in ('2.bin', '.webp', '_sh.webp', '.json')):
        a = json.load(open(f'{M}t-{i}.json')); L.append(f"  '{name}': ['{i}', {a[3]-a[0]:.3f}, {a[5]:.3f}, {a[4]-a[1]:.3f}, {(a[0]+a[3])/2:.3f}, {-(a[1]+a[4])/2:.3f}]")
    elif i in old: L.append(old[i])   # being made again: keep the last good one
open('/home/user/live/vault/design/onboarding-3d/src/real-tools.js', 'w').write('// Tools with a real baked model: file, width, height, depth, middle (metres). Written by render/mkreal.py.\nexport const REAL = {\n'+',\n'.join(L)+'\n};\n'); print(len(L), 'real tools')
