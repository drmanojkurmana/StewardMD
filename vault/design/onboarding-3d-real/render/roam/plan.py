import sys; sys.path.insert(0,'/home/user/roam'); from geo import *; from PIL import Image, ImageDraw
name,x0,x1,y0,y1=sys.argv[1],*map(float,sys.argv[2:6]); z0=float(sys.argv[6]) if len(sys.argv)>6 else 0; S=int(sys.argv[7]) if len(sys.argv)>7 else 80
P,T,I,H,_,_=load(f'/home/user/pl/{name}/geo.bin'); print(name,'min',P.min(0).round(2),'max',P.max(0).round(2),'tris',len(I))
t=P[I]; m=(t[:,:,0].max(1)>x0)&(t[:,:,0].min(1)<x1)&(t[:,:,1].max(1)>y0)&(t[:,:,1].min(1)<y1); s=samples(P,I[m],.04)
W,Hh=int((x1-x0)*S),int((y1-y0)*S); im=np.zeros((Hh,W,3),np.uint8)
def lay(a,b,c):
    q=s[(s[:,2]>z0+a)&(s[:,2]<z0+b)]; X=((q[:,0]-x0)*S).astype(int); Y=((y1-q[:,1])*S).astype(int); k=(X>=0)&(X<W)&(Y>=0)&(Y<Hh); im[Y[k],X[k]]=c
lay(-.1,.06,(60,60,60)); lay(1.9,2.6,(40,70,120)); lay(1.0,1.9,(90,190,90)); lay(.15,1.0,(230,150,60))
i=Image.fromarray(im); d=ImageDraw.Draw(i)
for x in range(int(np.ceil(x0)),int(x1)+1): d.line([((x-x0)*S,0),((x-x0)*S,Hh)],fill=(255,255,255) if x==0 else (110,110,110)); d.text(((x-x0)*S+2,2),str(x),fill=(255,255,0))
for y in range(int(np.ceil(y0)),int(y1)+1): d.line([(0,(y1-y)*S),(W,(y1-y)*S)],fill=(255,255,255) if y==0 else (110,110,110)); d.text((2,(y1-y)*S+2),str(y),fill=(255,255,0))
i.save(f'/tmp/plan_{name}.png')
