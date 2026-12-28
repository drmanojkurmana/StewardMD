# the free floor of a place as a map of distances to the nearest thing in the way: python3 sd.py <solved name> <place>
import sys, json, base64, numpy as np; from scipy import ndimage as ni
sys.path.insert(0,'/home/user/roam'); name,place=sys.argv[1:3]; W=np.load(f'/home/user/roam/{name}_walk.npy'); C=.05; B={'wing_r':(-1.8,1.9),'gh-gold_r':(-11.4,-31.4)}.get(name,(-2.6,-4.1)); GH=name[:2]=='gh'; R=int(.24/C)
if GH: ny,nx=W.shape; Y,X=np.mgrid[:ny,:nx]; X=X*C+B[0]; Y=Y*C+B[1]; W=W&~((np.abs(X)<2.95)&(Y>-28.7)&(Y<-6.15))   # not through the flowers
y,x=np.mgrid[-R:R+1,-R:R+1]; reg=np.pad(ni.binary_dilation(W,(x*x+y*y<=R*R)),2); sd=(ni.distance_transform_edt(reg)-ni.distance_transform_edt(~reg))*C; sd=sd[2:-2,2:-2][::2,::2]
d=np.clip(np.round(sd*100)+100,0,255).astype(np.uint8); j={'x':B[0],'y':B[1],'c':.1,'w':d.shape[1],'h':d.shape[0],'d':base64.b64encode(d.tobytes()).decode()}
out={'sd':j}
if GH: HT=np.load(f'/home/user/roam/{name}_h.npy'); h=np.clip(np.round(HT[::2,::2]*100)+10,0,255).astype(np.uint8); j['g']=base64.b64encode(h.tobytes()).decode()   # HT: ground height
elif 'wing' not in name: out['door']=[[1.7-.722,-4.12,.003],[1.7+.722,-3.998,2.336]]
z={'wing_r':(1.,4.35),'gh-gold_r':(-.05,14)}.get(name,(0,3.0)); out['box']=[-26,26,-32,-1.8,*z] if GH else [B[0],B[0]+d.shape[1]*.1,B[1],B[1]+d.shape[0]*.1,*z]; json.dump(out,open(f'/home/user/roam/{place}.roam.json','w')); print(place,d.shape,len(j['d']))
