"""Paints an iris (fibres, crypts, collarette) and the white of the eye with its vessels, from rules."""
import numpy as np, cv2, sys
def lin(c): c=np.array(c)/255.; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
enc=lambda c: np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-6,None)**(1/2.4)-.055)
def vn(sh,f,rs,wrap=True): # smooth noise, wraps along x
    fy,fx=f; g=rs.rand(fy+3,fx); h,w=sh; X=(np.arange(w)/w*fx);Y=(np.arange(h)/h*fy); i=X.astype(int);j=Y.astype(int); a=X-i;b=(Y-j)[:,None]; a=a*a*(3-2*a);b=b*b*(3-2*b); G=lambda q,p:g[q][:,p%fx]
    return (G(j,i)*(1-a)+G(j,i+1)*a)*(1-b)+(G(j+1,i)*(1-a)+G(j+1,i+1)*a)*b
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def iris(path,seed,inner,outer,ring):
    rs=np.random.RandomState(seed); W=2048;H=256; v=(np.arange(H)+.5)[:,None]/H # v 0 pupil edge, 1 limbus
    fib=np.zeros((H,W),np.float32); lay=np.zeros((H,W),np.float32)
    for k in range(1500): # fibres: thin wavy threads from the collarette out, and from the pupil to the collarette
        x0=rs.rand()*W; out=rs.rand()<.68; a,b=((.24+.05*rs.rand(),.80+.16*rs.rand()) if out else (.03,.24+.06*rs.rand())); n=40; t=np.linspace(0,1,n); wv=(rs.normal()*9*np.sin(t*np.pi*rs.uniform(.6,2)+rs.rand()*6)+rs.normal()*7*t); x=x0+wv; y=(a+(b-a)*t)*H; am=rs.uniform(.25,1); th=rs.choice([1,1,2,2,3])
        pts=np.c_[x,y]; tmp=(pts*8).astype(np.int32)
        for off in(-W,0,W): cv2.polylines(fib,[tmp+[off*8,0]],False,float(am),th,cv2.LINE_AA,3) if am>rs.rand()*.6 else cv2.polylines(lay,[tmp+[off*8,0]],False,float(am),th+1,cv2.LINE_AA,3)
    fib=cv2.GaussianBlur(fib,(0,0),.8);lay=cv2.GaussianBlur(lay,(0,0),2.0)
    cr=np.zeros((H,W),np.float32)
    for k in range(46): # crypts: dark gaps
        x=rs.rand()*W;y=rs.choice([.27,.33,.42,.6],p=[.35,.3,.2,.15])*H+rs.normal()*8; ax=(rs.uniform(9,26),rs.uniform(9,24)); 
        for off in(-W,0,W): cv2.ellipse(cr,((x+off)*1.,y),0,0,360,1.,-1) if 0 else cv2.ellipse(cr,(int(x+off),int(y)),(int(ax[0]),int(ax[1])),rs.uniform(-15,15),0,360,float(rs.uniform(.35,.9)),-1,cv2.LINE_AA)
    cr=cv2.GaussianBlur(cr,(0,0),3.5)
    clr=vn((H,W),(3,22),rs)*.5+vn((H,W),(5,60),rs)*.3; wob=.27+.035*(vn((1,W),(1,24),rs)-.5)*2+.012*(vn((1,W),(1,90),rs)-.5)*2; col=np.exp(-((v-wob)/.030)**2)
    h=.30+.40*fib+.16*lay-.42*cr+.30*col+.16*(clr-.4); h*=1-.15*sm(.75,.95,v)
    furrow=sum(np.exp(-((v-(c+.02*(vn((1,W),(1,9),rs)-.5)))/.010)**2) for c in(.62,.76)); h-=.08*furrow
    t=np.clip(sm(.10,.62,v+.25*(clr-.4)),0,1)[...,None]; c=lin(inner)*(1-t)+lin(outer)*t; c=c*(.42+1.05*np.clip(h,0,1.2))[...,None]
    k=sm(.84,1.0,v)[...,None]; c=c*(1-k)+lin(ring)*k; p=(1-sm(.0,.045,v))[...,None]; c=c*(1-p)+lin((28,16,10))*p
    cv2.imwrite(path,(np.clip(enc(c),0,1)*255).astype(np.uint8)[::-1,:,::-1])
def sclera(path,seed,red=.6): # across: angle round the eye. up: 0 at the limbus, 1 at the equator
    rs=np.random.RandomState(seed); W=2048;H=512; base=np.ones((H,W,3))*lin((226,214,202)); v=(np.arange(H)+.5)[:,None]/H; n1=vn((H,W),(4,14),rs);n2=vn((H,W),(12,50),rs)
    base*=(1-.10*(n1-.5)-.07*(n2-.5))[...,None]; base*=1-np.array([.02,.10,.16])*(sm(.25,1.,v)*.9)[...,None]; base=base*(1-(.55*(1-sm(0,.07,v)))[...,None])+lin((120,100,92))*(.55*(1-sm(0,.07,v)))[...,None]
    fine=np.zeros((H,W),np.float32);big=np.zeros((H,W),np.float32)
    def grow(img,x,y,dx,dy,w,am,dep):
        L=int(rs.uniform(60,190)*(1 if dep==0 else .55)); p=[(x,y)]; turn=0
        for i in range(L):
            turn=turn*.80+rs.normal()*.075; c,s=np.cos(turn),np.sin(turn); dx,dy=dx*c-dy*s,dx*s+dy*c; dy=dy-.05; q=np.hypot(dx,dy); dx/=q;dy/=q; x+=dx*2.4;y+=dy*2.4; p.append((x,y))
            if dep<3 and rs.rand()<.020: grow(img,x,y,dx+rs.normal()*.8,dy+rs.normal()*.3,w*.62,am*.8,dep+1)
            if y<16: break
        a=(np.array(p)*8).astype(np.int32); n=len(a)
        for off in(-W,0,W):
            for i in range(0,n-1,6): f=1-.55*i/n; cv2.polylines(img,[a[i:i+8]+[off*8,0]],False,float(am*f),max(1,int(round(w*f))),cv2.LINE_AA,3)
    for k in range(46): grow(big,rs.rand()*W,H*rs.uniform(.55,1),rs.normal()*.5,-1,rs.choice([1.,2.,2.,3.]),rs.uniform(.35,.95),0)
    for k in range(190): grow(fine,rs.rand()*W,H*rs.uniform(.08,.95),rs.normal(),-1+rs.normal(),1.,rs.uniform(.15,.5),2)
    b=cv2.GaussianBlur(big,(0,0),1.1); bh=cv2.GaussianBlur(big,(0,0),7); f=cv2.GaussianBlur(fine,(0,0),.8); u=np.arange(W)/W*2*np.pi; side=(np.abs(np.cos(u))**1.5*.75+.35)[None]
    m=(red*side*(1.05*b+.55*f+.55*bh))[...,None]; tint=np.array([.55,2.3,2.0]); c=base*np.exp(-m*tint)
    c=c*(1-(.16*side*sm(.2,.9,v))[...,None]*red)+lin((205,120,105))*(.16*side*sm(.2,.9,v))[...,None]*red
    cv2.imwrite(path,(np.clip(enc(c),0,1)*255).astype(np.uint8)[::-1,:,::-1])
iris('out/iris-arjun.png',4,(150,96,50),(106,67,36),(40,24,14)); iris('out/iris-meera.png',9,(128,80,45),(90,56,32),(32,20,13)); iris('out/iris-raghav.png',14,(142,102,66),(102,75,49),(50,40,36))
sclera('out/sclera.png',2)
