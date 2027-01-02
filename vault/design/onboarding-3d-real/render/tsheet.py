import sys,glob,os
from PIL import Image, ImageDraw
out,s,cols,*n=sys.argv[1:]; s=int(s);cols=int(cols); f=[(x,f't_{x}.png' if os.path.exists(f't_{x}.png') else f'o_{x}.png') for x in n]
f=[(a,p) for a,p in f if os.path.exists(p)]; r=-(-len(f)//cols); im=Image.new('RGB',(s*cols,s*r))
for i,(a,p) in enumerate(f): t=Image.open(p).convert('RGB').resize((s,s)); ImageDraw.Draw(t).text((6,6),a,fill='white'); im.paste(t,(i%cols*s,i//cols*s))
im.save(out)
