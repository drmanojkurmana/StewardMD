# a chest film computed from the app's own atlas anatomy (BodyParts3D): the ray's path through bone, heart, vessels and air
import json, re, numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageFont
A='/home/user/assets/bp/'; W,H=900,1050; w=.40; cx,cz=0.0,1.315; s=W/w
def proj(parts):   # front-to-back thickness, and mask
    acc=np.zeros((H,W))
    for q in parts:
        P=np.array(q['p']).reshape(-1,3); X=(P[:,0]-cx)*s+W/2; Z=H/2-(P[:,2]-cz)*s; Y=P[:,1]; f=np.full((H,W),1e9); b=np.full((H,W),-1e9)
        for a,c,d in np.array(q['i']).reshape(-1,3):
            xs=(X[a],X[c],X[d]); zs=(Z[a],Z[c],Z[d]); x0,x1=int(max(0,min(xs))),int(min(W-1,max(xs)))+1; y0,y1=int(max(0,min(zs))),int(min(H-1,max(zs)))+1
            if x1<=x0 or y1<=y0: continue
            gx,gy=np.meshgrid(np.arange(x0,x1),np.arange(y0,y1)); D=(X[c]-X[a])*(Z[d]-Z[a])-(X[d]-X[a])*(Z[c]-Z[a])
            if abs(D)<1e-6: continue
            u=((gx-X[a])*(Z[d]-Z[a])-(X[d]-X[a])*(gy-Z[a]))/D; v=((X[c]-X[a])*(gy-Z[a])-(gx-X[a])*(Z[c]-Z[a]))/D; m=(u>=-.02)&(v>=-.02)&(u+v<=1.02); y=Y[a]+u*(Y[c]-Y[a])+v*(Y[d]-Y[a]); F=f[y0:y1,x0:x1]; B=b[y0:y1,x0:x1]; F[m]=np.minimum(F[m],y[m]); B[m]=np.maximum(B[m],y[m])
        acc+=np.where(b>f,b-f,0)
    return acc
L=lambda f,rx,no='$^': [q for q in json.load(open(A+f+'.json')) if re.search(rx,q['n']) and not re.search(no,q['n'])]
bl=lambda a,r: np.asarray(Image.fromarray(a.astype('float32')).filter(ImageFilter.GaussianBlur(r))) if False else __import__('scipy.ndimage',fromlist=['x']).gaussian_filter(a.astype(float),r)
skel=json.load(open(A+'skel.json')); print(sorted({q['n'] for q in skel if re.search('(?i)rib|clav|scap|stern|manub|thoracic|xiph',q['n'])})[:60])
ribs=[q for q in skel if re.search('(?i)\\brib\\b',q['n'])]; other=[q for q in skel if re.search('(?i)clavicle|scapula|stern|manub|vertebra|humerus',q['n'])]
each=lambda qs: sum(np.where((t:=proj([q]))>0,.0042+np.minimum(t,.05)*.22,0) for q in qs)
R=each(ribs); O=sum(np.where((t:=proj([q]))>0,.0028+np.minimum(t,.05)*.20,0) for q in other)
ht=proj(L('heart','(?i)Wall of (ventricle|left atrium|right atrium)')); ht=np.maximum(ht,0)*.55; gv=proj(L('heart','(?i)Arch of aorta|Ascending aorta|Descending (thoracic )?aorta|Pulmonary trunk|pulmonary artery|Brachiocephalic|carotid|subclav','(?i)abdom|oesoph|bronchial'))*.8
br=proj(L('thor','(?i)segmental bronchial')); tr=proj(L('thor','Trachea|main bronchus')); dia=proj(L('thor','Diaphragm'))
rm=R>0; lung=np.zeros((H,W)); 
E0=np.full(H,np.nan); E1=np.full(H,np.nan)
for y in range(H):
    xs=np.where(rm[y])[0]
    if len(xs)>4: E0[y],E1[y]=xs[0],xs[-1]
ok=np.where(~np.isnan(E0))[0]; import scipy.ndimage as nd
E0=nd.gaussian_filter1d(nd.minimum_filter1d(np.interp(np.arange(H),ok,E0[ok]),55),20)+14; E1=nd.gaussian_filter1d(nd.maximum_filter1d(np.interp(np.arange(H),ok,E1[ok]),55),20)-14
for y in range(ok[0],ok[-1]): lung[y,int(E0[y]):int(E1[y])]=1
dm=dia>0; top=np.where(dm.any(0),dm.argmax(0),H); top=np.where(top<H,top,H)
import scipy.ndimage as nd
ht=nd.grey_closing(ht,size=(70,70))
top=nd.gaussian_filter1d(top.astype(float),7); yy=np.arange(H)[:,None]; below=yy>top[None,:]; lung[below]=0
hy=np.array(L('skel','(?i)First thoracic|clavicle')[0]['p']).reshape(-1,3) if 0 else None
mid=np.abs(np.arange(W)-W/2)[None,:]; lung*=(mid>24+26*np.clip((260-yy)/260,0,1)); apex=int(H/2-(1.475-cz)*s); lung[:max(0,apex)]=0; print('apex',apex,'dome',top[W//4],top[3*W//4])
gy,gx=np.mgrid[-44:45,-44:45]; ker=(gx*gx+gy*gy<44*44).astype('float32'); from scipy.signal import fftconvolve as fc; er=fc((lung>0).astype('float32'),ker,'same')>ker.sum()-1.5; op=fc(er.astype('float32'),ker,'same')>.5; lung=np.where(yy<330,op,nd.binary_opening(lung>0,iterations=9)); lung=bl(lung,5.); sh=np.clip(1-((np.arange(W)-W/2)/(W*.60))**2,0,1)[None,:]
body=  .045+.045*sh+.010*np.clip((yy-H*.62)/(H*.4),0,1); air=lung*(.046+.018*sh); med=.030*np.exp(-((np.arange(W)-W/2)/44.)**2)[None,:]
mu=body-air+med+bl(ht,3.0)*.60*lung.clip(.35)+bl(gv,2.)*.62+bl(br,1.6)*.42*lung-bl(tr,2.)*.60+bl(R,1.1)*.80+bl(O,1.1)*.95+dm*.0
mu+=bl(np.random.default_rng(3).normal(0,1,(H,W)),1.0)*.0016
v=1-np.exp(-(mu.clip(0)*13.0)**1.25); lo,hi=np.percentile(v,1.5),np.percentile(v,99.3); g=np.clip((v-lo)/(hi-lo),0,1)**1.12; im=Image.fromarray((8+g*232).astype('uint8')); d=ImageDraw.Draw(im); d.text((40,60),'R',font=ImageFont.truetype('/home/user/r/'+'x.ttf',54) if False else __import__('sys').modules.get('tex',__import__('tex')).ft(54),fill=246)
im=Image.merge('RGB',[im.point(lambda p:int(p*.90+4)),im.point(lambda p:int(p*.96+6)),im.point(lambda p:min(255,int(p*.98+12)))]); im.save('/home/user/r/tex/cxr.png'); im.resize((600,700)).save('/home/user/r/cxr_p.png')
