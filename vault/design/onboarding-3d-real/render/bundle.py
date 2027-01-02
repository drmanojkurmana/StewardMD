# all light files into three data files: python3 bundle.py site out
import json,os,sys,shutil
S,D=sys.argv[1:]; os.makedirs(D,exist_ok=True); [os.remove(f'{D}/{f}') for f in os.listdir(D)]
J=json.load(open(f'{S}/place.json')); pk={}; bufs=[bytearray() for _ in range(3)]
for f in sorted(x for x in os.listdir(S) if x.endswith('.webp')):
    b=open(f'{S}/{f}','rb').read(); i=min(range(3),key=lambda i:len(bufs[i])); pk[f]=[i,len(bufs[i]),len(b)]; bufs[i]+=b
J['pack']=pk; json.dump(J,open(f'{D}/place.json','w'),separators=(',',':'))
for i,b in enumerate(bufs): open(f'{D}/light-{i}.bin','wb').write(b)
for f in ('app.js','index.html','three.module.min.js','shapes.bin'): shutil.copy(f'{S}/{f}',D)
print(sorted((f,os.path.getsize(f'{D}/{f}')) for f in os.listdir(D)))
