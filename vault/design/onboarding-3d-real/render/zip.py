
# zips the shape files in his link's folder
import gzip,glob,os,json,sys
D=sys.argv[1]
for f in glob.glob(D+'/*/shapes.bin')+glob.glob(D+'/models/*.bin'):
    b=open(f,'rb').read()
    if b[:2]!=b'\x1f\x8b': open(f,'wb').write(gzip.compress(b,9,mtime=0))
    p=os.path.dirname(f)+'/place.json'
    if os.path.exists(p): J=json.load(open(p)); J['size']['shapes.bin']=os.path.getsize(f); json.dump(J,open(p,'w'),separators=(',',':'))
