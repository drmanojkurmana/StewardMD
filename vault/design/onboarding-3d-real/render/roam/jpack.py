# python3 jpack.py <place folder> : puts a place's light pictures into a few data files, so an update is a handful of files
import sys, os, json, base64
D = sys.argv[1]; J = json.load(open(f'{D}/place.json')); F = sorted(f for f in os.listdir(D) if f.endswith('.webp')); n = 4; B = [{} for _ in range(n)]; S = [0]*n; J['pack'] = {}
key = lambda f: J['keys'][f[2:-5]]['s']
for f in sorted(F, key=key): b = base64.b64encode(open(f'{D}/{f}', 'rb').read()).decode(); tot = sum(os.path.getsize(f'{D}/{x}') for x in F)*4/3/n; i = next(i for i in range(n) if S[i] < tot or i == n-1); B[i][f] = b; S[i] += len(b); J['pack'][f] = i
for i in range(n): p = f'{D}/light-{i}.json'; json.dump(B[i], open(p, 'w'), separators=(',', ':')); J['size'][f'light-{i}.json'] = os.path.getsize(p)
[os.remove(f'{D}/{f}') for f in F]; json.dump(J, open(f'{D}/place.json', 'w'), separators=(',', ':')); print([round(s/1e6, 2) for s in S])
