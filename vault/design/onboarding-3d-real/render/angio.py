# Coronary angiogram pictures for the cath lab screens: contrast thickness along each ray through the atlas's own coronary arteries.
import json, re, numpy as np; from scipy.ndimage import gaussian_filter; from PIL import Image, ImageFilter; import tex
def film(side, az, el, out, W=1920, H=1280, fillf=.86, shift=(0, 0)):
    L = [q for q in json.load(open('/home/user/assets/bp/heart.json')) if re.search('coronary artery', q['n']) and side in q['n'].lower()]; print([q['n'] for q in L]); P, F, n = [], [], 0
    for q in L: p = np.array(q['p']).reshape(-1, 3); i = np.array(q['i']).reshape(-1, 3); P.append(p); F.append(i+n); n += len(p)
    p = np.concatenate(P); f = np.concatenate(F); p = p-(p.max(0)+p.min(0))/2; ca, sa, ce, se = np.cos(az), np.sin(az), np.cos(el), np.sin(el)
    x = p[:, 0]*ca-p[:, 1]*sa; d = p[:, 0]*sa+p[:, 1]*ca; z = p[:, 2]*ce-d*se; d = p[:, 2]*se+d*ce; s = min(W*fillf/np.ptp(x), H*fillf/np.ptp(z)); u = W/2+(x-(x.max()+x.min())/2)*s+shift[0]; v = H/2-(z-(z.max()+z.min())/2)*s+shift[1]; d = d*s
    A = np.zeros((H, W))
    for a, b, c in f:
        x0, x1, x2, y0, y1, y2 = u[a], u[b], u[c], v[a], v[b], v[c]; det = (x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(det) < 1e-9: continue
        l, r, t, o = int(max(0, np.floor(min(x0, x1, x2)))), int(min(W-1, np.ceil(max(x0, x1, x2)))), int(max(0, np.floor(min(y0, y1, y2)))), int(min(H-1, np.ceil(max(y0, y1, y2))))
        if l > r or t > o: continue
        X, Y = np.meshgrid(np.arange(l, r+1)+.5, np.arange(t, o+1)+.5); w1 = ((X-x0)*(y2-y0)-(x2-x0)*(Y-y0))/det; w2 = ((x1-x0)*(Y-y0)-(X-x0)*(y1-y0))/det; m = (w1 >= 0) & (w2 >= 0) & (w1+w2 < 1)
        A[t:o+1, l:r+1] += np.where(m, (d[a]+w1*(d[b]-d[a])+w2*(d[c]-d[a])), 0)*np.sign(det)
    T = np.abs(A); T = gaussian_filter(T, 3.0); att = 1-np.exp(-T/30)
    y, xx = np.mgrid[0:H, 0:W]; R = np.random.default_rng(3); bg = 176+30*np.sin(xx/620+.4)*np.cos(y/520)-46*np.exp(-((xx-W*.90)/170)**2)
    for i in range(5): c0 = 40+i*285; q = y+xx*.30-.00012*(xx-W/2)**2-c0; bg += 10*np.exp(-((q)/20)**2)+10*np.exp(-((q-74)/20)**2)-5*np.exp(-((q-37)/26)**2)
    dome = np.clip((np.hypot((xx-W*.55)/1.5, y-H*1.55)-H*.62)/60, 0, 1); bg = bg*(.80+.20*dome)
    im = bg*(1-.80*att)+R.normal(0, 7, bg.shape); cir = np.clip((np.hypot(xx-W/2, y-H/2)-W*.50)/-14, 0, 1); im = im*(.05+.95*cir)
    im = Image.fromarray(np.clip(im, 0, 255).astype('uint8')).resize((960, 640), Image.LANCZOS).convert('RGB'); tex.save(im, out); return im
if __name__ == '__main__':
    import sys; v = [film('left', a, e, f'ang_{i}.png') for i, (a, e) in enumerate(((.5, 0), (-.5, .3), (1.0, -.35), (-.9, -.3)))]+[film('right', a, e, f'angr_{i}.png') for i, (a, e) in enumerate(((.7, 0), (-.7, 0)))]
    o = Image.new('RGB', (1440, 640)); [o.paste(x.resize((480, 320)), (i%3*480, i//3*320)) for i, x in enumerate(v)]; o.save('/home/user/r/c.jpg')
