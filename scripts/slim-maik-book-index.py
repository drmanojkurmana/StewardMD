"""slim_mbx.py in.mbx out.mbx mindf : same format, word pairs (terms with "_") found on fewer than mindf pages removed. Single words untouched."""
import sys,numpy as np,struct
def load(p):
    m=np.memmap(p,np.uint8,'r'); n,t,P=np.frombuffer(m[4:16],'<u4').tolist(); avg=bytes(m[16:24]); o=[24]
    def sec(c,dt,al):
        s=np.dtype(dt).itemsize; o[0]=(o[0]+al-1)//al*al; a=np.frombuffer(m[o[0]:o[0]+c*s],dt); o[0]+=c*s; return a
    S=dict(off=sec(t+1,'<u4',4),pd=sec(P,'<u4',4),pf=sec(P,'<u2',2),len=sec(n,'<u4',4),topic=sec(n,'<u4',4),intent=sec(n,'<u4',4),pg=sec(n,'<i4',4),flags=sec(n,'<u4',4),line=sec(n+1,'<u8',8),idf=sec(t,'<f8',8),tbyte=sec(t+1,'<u4',4)); S['blob']=np.asarray(m[o[0]:]); return n,t,P,avg,S
if __name__=='__main__':
    n,t,P,avg,S=load(sys.argv[1]); df=np.diff(S['off'].astype(np.int64)); tb=S['tbyte'].astype(np.int64); us=np.zeros(t,bool)
    pos=np.flatnonzero(S['blob']==95); us[np.searchsorted(tb,pos,side='right')-1]=True
    size=lambda k:(df[k].sum()*6+k.sum()*16+(np.diff(tb)[k]).sum())/1e6
    print('terms',t,'postings',P,'| single words',(~us).sum(),'%.0f MB'%size(~us),'| pairs',us.sum(),'%.0f MB'%size(us))
    for d in (1,2,3,5): print('  pairs on exactly/below',d,'pages:',(us&(df<=d)).sum(),'%.0f MB'%size(us&(df<=d)))
    if len(sys.argv)>3:
        k=~us|(df>=int(sys.argv[3])); kp=np.repeat(k,df); ln=np.diff(tb); out=open(sys.argv[2],'wb'); T=int(k.sum())
        out.write(b'MBX1'+struct.pack('<III',n,T,int(kp.sum()))+avg); w=[24]
        def put(a,al):
            pad=(-w[0])%al; out.write(b'\0'*pad); b=a.tobytes(); out.write(b); w[0]+=pad+len(b)
        put(np.concatenate([[0],np.cumsum(df[k])]).astype('<u4'),4); put(S['pd'][kp],4); put(S['pf'][kp],2)
        for x in ('len','topic','intent','pg','flags'): put(S[x],4)
        put(S['line'],8); put(S['idf'][k],8); put(np.concatenate([[0],np.cumsum(ln[k])]).astype('<u4'),4); put(S['blob'][np.repeat(k,ln)],1); out.close(); print('wrote',sys.argv[2],round(w[0]/1e6),'MB')
