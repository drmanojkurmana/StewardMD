# A summer sky for the ceiling panels above the CT scanner: billowed cloud with the light from one side, and leaves at one corner.
import numpy as np; from PIL import Image; from scipy.ndimage import zoom, gaussian_filter, map_coordinates; import tex
def nz(n, f, r): g = r.random((f+3, f+3)); z = zoom(g, n/f, order=3)[:n, :n]; return (z-.5)*2
def make(out='skyart.png', n=1400, seed=11):
    r = np.random.default_rng(seed); y, x = np.mgrid[0:n, 0:n].astype(float); wx, wy = [sum(nz(n, 3*2**o, r)*.5**o for o in range(4)) for _ in range(2)]
    base = sum(nz(n, 2*2**o, r)*.55**o for o in range(3)); bil = sum((1-np.abs(nz(n, 6*2**o, r)))*.52**o for o in range(6)); bil = (bil-bil.mean())/bil.std(); bil = map_coordinates(bil, [np.clip(y+wy*70, 0, n-1), np.clip(x+wx*70, 0, n-1)], order=1)
    base = (base-base.mean())/base.std(); d = base*1.15+bil*.42-.55; a = np.clip(d/.75, 0, 1); a = a*a*(3-2*a); th = gaussian_filter(np.clip(d, 0, 3), 3); lit = np.clip(.5+(gaussian_filter(th, 5)-np.roll(np.roll(gaussian_filter(th, 5), 26, 0), 26, 1))*1.1, 0, 1); shade = np.clip(1-.30*np.clip(gaussian_filter(th, 24), 0, 1.3), .5, 1)
    top, low = np.array([.17, .42, .80]), np.array([.44, .68, .93]); g = (y/n)[..., None]; sky = top*(1-g)+low*g; cloud = (np.array([.72, .78, .87])*(1-lit[..., None])+np.array([1, .985, .955])*lit[..., None])*(.55+.45*shade[..., None]); im = sky*(1-a[..., None])+cloud*a[..., None]
    im = im*.86+im.mean(2, keepdims=True)*.14; im = Image.fromarray((np.clip(im, 0, 1)**.95*255).astype('uint8')).crop((110, 110, n-110, n-110)).resize((1600, 1600), Image.LANCZOS); return [[tex.save(im.crop((i*800, j*800, i*800+800, j*800+800)), f'skyq{i}{j}.png') for j in range(2)] for i in range(2)]
if __name__ == '__main__': make()
