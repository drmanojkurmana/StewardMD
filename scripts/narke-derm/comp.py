import os, sys
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np, json
from PIL import Image, ImageDraw, ImageFont
from colors import dermColor
D=os.path.join(os.environ.get('DERM_WORK','/tmp/derm'),'out'); meta=json.load(open(D+'/derm-meta.json')); LV=meta['levels']
SKIN=np.array([0.80,0.70,0.62])
def comp(view,k):
    a=np.asarray(Image.open(f'{D}/derm-{view}.webp')).astype(float)
    R,G,B,A=[a[...,i] for i in range(4)]
    code=np.rint(G/8).astype(int); lab=code-1
    pal=np.array([dermColor(l) for l in LV])
    col=np.tile(SKIN,(len(LV)+1,1)).astype(float)
    for i in range(len(LV)):
        col[i+1]=pal[i] if i>=k else SKIN*0.5+pal[i]*0.5
    c=col[np.clip(code,0,len(LV))]
    rgb=c*(R/255*1.12)[...,None]+(B/255)[...,None]*np.array([0.9,0.92,1.0])
    fg=A>0
    e=np.zeros(code.shape,bool); sel=np.zeros(code.shape,bool)
    for dy,dx in [(0,1),(1,0)]:
        a1=code[:code.shape[0]-dy,:code.shape[1]-dx]; b1=code[dy:,dx:]
        f=fg[:code.shape[0]-dy,:code.shape[1]-dx]&fg[dy:,dx:]&(a1!=b1)
        s=f&((a1==k+1)|(b1==k+1))
        e[:code.shape[0]-dy,:code.shape[1]-dx]|=f; sel[:code.shape[0]-dy,:code.shape[1]-dx]|=s
    rgb[e]*=0.5; rgb[sel]=[1,1,1]
    out=np.zeros(code.shape+(4,)); out[...,:3]=np.clip(rgb,0,1); out[...,3]=A/255
    return out
def panel(views,k,W=400):
    ims=[comp(v,k) for v in views]
    bg=np.array([0.07,0.09,0.15])
    tiles=[]
    for v,im in zip(views,ims):
        rgb=im[...,:3]*im[...,3:]+bg*(1-im[...,3:])
        t=Image.fromarray((rgb*255).astype(np.uint8))
        d=ImageDraw.Draw(t)
        try: fnt=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',26)
        except: fnt=None
        for l,p in meta['views'][v]['anchors'].items():
            if p['r']<9: continue
            x,y=p['x']*t.width,p['y']*t.height
            i=LV.index(l)
            if i==k:
                d.rounded_rectangle([x-30,y-17,x+30,y+17],8,fill=(255,255,255)); d.text((x,y),l,font=fnt,fill=(15,20,35),anchor='mm')
            else:
                d.text((x,y),l,font=fnt,fill=(255,255,255) if i>=k else (235,225,220),anchor='mm',stroke_width=2,stroke_fill=(0,0,0))
        tiles.append(t)
    Wt=sum(t.width for t in tiles); o=Image.new('RGB',(Wt,tiles[0].height),tuple((bg*255).astype(int))); x=0
    for t in tiles: o.paste(t,(x,0)); x+=t.width
    return o
if __name__=='__main__':
    k=LV.index(sys.argv[1]); views=sys.argv[2].split(',')
    o=panel(views,k); o=o.resize((o.width*2//3,o.height*2//3),Image.LANCZOS); o.save(sys.argv[3])
