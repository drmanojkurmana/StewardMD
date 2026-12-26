# Printed things and screens, drawn with PIL
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random, os
D = '/home/user/r/tex/'; F = '/home/user/assets/inter-variable-%s.ttf'; SER = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
ft = lambda s, b=1: ImageFont.truetype(F % (700 if b else 400), s)
def save(im, n): im.convert('RGB').save(D+n); return D+n
def books(n=40, seed=1):   # one strip per spine, stacked in a sheet: (path, count)
    rnd = random.Random(seed); T = ['MEDICINE', 'SURGERY', 'PATHOLOGY', 'PHARMACOLOGY', 'PHYSIOLOGY', 'ANATOMY', 'PAEDIATRICS', 'OBSTETRICS', 'RADIOLOGY', 'ORTHOPAEDICS', 'CARDIOLOGY', 'NEUROLOGY', 'MICROBIOLOGY', 'CLINICAL METHODS', 'DERMATOLOGY', 'OPHTHALMOLOGY', 'ANAESTHESIA', 'CRITICAL CARE', 'BIOCHEMISTRY', 'PSYCHIATRY', 'ECG', 'HAEMATOLOGY', 'NEPHROLOGY', 'EMERGENCY'];
    C = ['#1f3f5b', '#7b2326', '#1d4a3c', '#c9b48a', '#2b2b30', '#a8642a', '#e6dfcf', '#39546b', '#5a2d3f', '#0f5c63', '#8f8a7e', '#b33a2b', '#24324f', '#d7d2c6', '#53632f']; W, H = 640, 80; im = Image.new('RGB', (W, H*n)); d = ImageDraw.Draw(im)
    for i in range(n):
        c = rnd.choice(C); y = i*H; d.rectangle((0, y, W, y+H), fill=c); L = sum(int(c[j:j+2], 16) for j in (1, 3, 5)) > 400; ink = '#2a2320' if L else rnd.choice(['#e9dcb8', '#f3f0e8', '#d8b25a']); a = rnd.randint(30, 70)
        for x in rnd.sample([24, 40, W-60, W-44], 2): d.rectangle((x, y, x+rnd.choice([3, 6, 9]), y+H), fill=ink)
        f = ImageFont.truetype(SER, 30) if rnd.random() < .45 else ft(rnd.choice([28, 34, 38])); t = rnd.choice(T); w = d.textlength(t, font=f); d.text(((W-w)/2+rnd.randint(-40, 40), y+H/2), t, font=f, fill=ink, anchor='lm')
    return save(im, f'books{seed}.png'), n
def laptop():
    W, H = 1280, 800; im = Image.new('RGB', (W, H), '#f7f4ec'); d = ImageDraw.Draw(im); d.rectangle((0, 0, W, 64), fill='#0f3b38'); d.text((32, 32), 'Ward list', font=ft(28), fill='#fff', anchor='lm'); d.rectangle((0, 64, 250, H), fill='#ece6d8')
    for i in range(7): d.rounded_rectangle((24, 100+i*64, 226, 144+i*64), 10, fill='#0f3b38' if i == 1 else '#ded6c4')
    for i in range(6):
        y = 100+i*108; d.rounded_rectangle((282, y, W-32, y+90), 14, fill='#ffffff', outline='#e2dbcb'); d.ellipse((304, y+24, 346, y+66), fill=['#e59a3c', '#4aa58e', '#4aa58e', '#c9543e', '#4aa58e', '#e59a3c'][i])
        for j, w in enumerate((300, 460)): d.rounded_rectangle((370, y+24+j*26, 370+w-(i*37 % 120), y+36+j*26), 5, fill=['#57534a', '#b9b2a2'][j])
        d.rounded_rectangle((W-190, y+28, W-60, y+62), 16, fill='#dcece6')
    return save(im, 'laptop.png')
def monitor(name='mon', alarm=False, rows=('ecg', 'spo2', 'resp', 'art'), w=1280, h=800):   # shapes only, no numbers: nothing on it can be read as a patient's value
    im = Image.new('RGB', (w, h), '#05080a'); d = ImageDraw.Draw(im); C = dict(ecg='#5dff8f', spo2='#5fd0ff', resp='#ffe27a', art='#ff6b6b', co2='#f5f5f5'); rh = h/len(rows)
    for i, r in enumerate(rows):
        y0 = rh*(i+.55); P = []
        for x in range(0, int(w*.74), 2):
            t = (x/w*4.6) % 1; v = 0
            if r == 'ecg': v = 1.0*math.exp(-((t-.40)/.018)**2)-.22*math.exp(-((t-.36)/.015)**2)-.3*math.exp(-((t-.44)/.018)**2)+.13*math.exp(-((t-.2)/.04)**2)+.24*math.exp(-((t-.68)/.06)**2)
            if r in ('spo2', 'art'): v = .9*math.exp(-((t-.3)/.11)**2)+.42*math.exp(-((t-.56)/.12)**2)
            if r == 'resp': v = .5+.5*math.sin(x/w*14)
            if r == 'co2': q = (x/w*3) % 1; v = .8 if .3 < q < .7 else (.8*max(0, (q-.24)/.06) if .24 < q <= .3 else .8*max(0, 1-(q-.7)/.05) if q >= .7 else 0)
            P.append((x+20, y0+rh*.22-v*rh*.55))
        g = Image.new('RGB', (w, h)); ImageDraw.Draw(g).line(P, fill=C[r], width=5, joint='curve'); im = Image.blend(im, Image.blend(im, g, .5), 0); from PIL import ImageChops as IC; im = IC.add(im, g); im = IC.add(im, g.filter(ImageFilter.GaussianBlur(7)))
        d = ImageDraw.Draw(im); d.rounded_rectangle((w*.79, rh*i+rh*.22, w*.96, rh*i+rh*.5), 8, fill=C[r]); d.rounded_rectangle((w*.79, rh*i+rh*.6, w*.88, rh*i+rh*.7), 5, fill='#55606a'); d.line((0, rh*i, w, rh*i), fill='#1b242b', width=2)
    return save(im, name+'.png')
def poster(name, title, sub='', bg='#f3ecdc', fg='#17413d', art=None, w=700, h=1000):
    im = Image.new('RGB', (w, h), bg); d = ImageDraw.Draw(im); d.text((w/2, 78), title, font=ft(52), fill=fg, anchor='mm'); 
    if sub: d.text((w/2, 134), sub, font=ft(26, 0), fill=fg, anchor='mm')
    if art: art(im, d)
    return save(im, name+'.png')
def sheet(name='sheet', w=600, h=850, lines=22, head=True, seed=1, col='#fbfaf5', ink='#5b616b'):   # a page of handwriting-like lines
    r = random.Random(seed); im = Image.new('RGB', (w, h), col); d = ImageDraw.Draw(im)
    if head: d.rectangle((40, 40, w-40, 96), outline='#7d8894', width=2); d.line((w*.55, 40, w*.55, 96), fill='#7d8894', width=2)
    for i in range(lines):
        y = 130+i*(h-170)/lines; d.line((40, y+12, w-40, y+12), fill='#dfe3e6', width=1); x = 48; end = w-60-r.random()*200*(r.random() < .4)
        while x < end:
            L = r.randint(22, 78); P = [(x+k, y+6*math.sin(k*.55+r.random()*2)*r.uniform(.4, 1)) for k in range(0, L, 4)]; d.line(P, fill=ink, width=2); x += L+14
    return save(im, name+'.png')
def film(name='film'):   # a chest film, painted softly for the light box
    import numpy as np
    W, H = 700, 840; y, x = np.mgrid[0:H, 0:W]; X = (x-W/2)/(W/2); Y = (y-H/2)/(H/2); g = lambda cx, cy, sx, sy, p=2: np.exp(-(np.abs((X-cx)/sx)**p+np.abs((Y-cy)/sy)**p)); body = 1/(1+np.exp((np.abs(X)-.93+.12*(Y < -.6)*(-Y-.6)*4)*30)); lung = g(-.43, -.05, .30, .62, 3.4)+g(.45, -.05, .28, .60, 3.4)*.98; v = .62*body-.5*lung; v += .34*g(0, .1, .085, 2, 4)+.33*g(.12, .28, .3, .26, 2.6)+.1*g(.08, -.32, .12, .14); v += .2*g(-.45, .86, .42, .24)+.18*g(.45, .92, .4, .24)
    for i in range(9):
        c = -.78+i*.155; 
        for s in (-1, 1): R = np.abs(Y-(c+.33*((np.abs(X)-.42)**2)*2.2-(.12 if 0 else 0)+.16*(np.abs(X)-.4))); v += .085*np.exp(-(R/.022)**2)*(np.sign(X) == s)*(np.abs(X) > .1)*(np.abs(X) < .86)
    for s in (-1, 1): v += .16*np.exp(-((Y+.80-.10*np.abs(X))/.03)**2)*(np.sign(X) == s)*(np.abs(X) > .06)*(np.abs(X) < .85)
    rng = np.random.default_rng(3); im = np.clip(v, 0, 1)**.9; im = Image.fromarray((np.clip(im*255+rng.normal(0, 3, im.shape), 0, 255)).astype('uint8')).filter(ImageFilter.GaussianBlur(1.4)); rgb = Image.merge('RGB', [im.point(lambda p: int(p*.86+6)), im.point(lambda p: int(p*.95+9)), im.point(lambda p: min(255, int(p*1.0+20)))]); d = ImageDraw.Draw(rgb); d.text((40, 40), 'R', font=ft(44), fill='#dfe8f0'); return save(rgb, name+'.png')
def label(name, big, small='', bg='#ffffff', fg='#143f3b', w=600, h=300, band=None):
    im = Image.new('RGB', (w, h), bg); d = ImageDraw.Draw(im); 
    if band: d.rectangle((0, 0, w, h*.26), fill=band)
    f_ = ft(int(h*(.2 if small else .66))); f_ = f_ if f_.getlength(big) < w*.94 else ft(int(h*(.2 if small else .66)*w*.94/f_.getlength(big))); d.text((w/2, h*.5), big, font=f_, fill=fg, anchor='mm'); d.text((w/2, h*.76), small, font=ft(int(h*.1), 0), fill=fg, anchor='mm'); return save(im, name+'.png')

def shop(i):   # inside of a lit shop: shelves of goods, a counter, tube lights
    import random; r=random.Random(40+i); W,H=1000,676; im=Image.new('RGB',(W,H),['#c9a878','#d6c6a2','#b9b49a','#cfa98a'][i%4]); d=ImageDraw.Draw(im); pal=[['#c9402e','#e2b04d','#f3ead2','#3f7f8f','#7b2a1f'],['#3b7fb0','#f3f3ec','#4fa07a','#e8e2cf','#b9c9d0'],['#8a5a34','#d98a2b','#f0d9a0','#7b3a24','#5f7f2c']][i%3]
    for s in range(5):
        y=70+s*96; d.rectangle((40,y+74,W-40,y+82),fill='#5d3f28'); x=50
        while x<W-70:
            w=r.randint(16,44); h=r.randint(34,70); n=r.randint(1,5); c=r.choice(pal)
            for q in range(n):
                if x<W-60: d.rounded_rectangle((x,y+74-h,x+w-3,y+73),4,fill=c); d.rectangle((x+2,y+74-h*0.62,x+w-6,y+74-h*0.35),fill=r.choice(pal)); x+=w
            x+=r.randint(0,14)
    d.rectangle((40,14,W-40,26),fill='#fffbe8'); d.rectangle((120,500,W-120,H),fill='#6b4526'); d.rectangle((110,486,W-110,506),fill='#a9764a'); [d.ellipse((x,440,x+46,488),fill=r.choice(pal)) for x in range(170,W-200,72)]
    a=Image.new('L',(W,H),0); ad=ImageDraw.Draw(a); [ad.rectangle((0,y,W,y+1),fill=int(120*(y/H)**1.6)) for y in range(H)]; im=Image.composite(Image.new('RGB',(W,H),'#2a160c'),im,a); return save(im,'shop%d.png'%i)
def shopsign(i):
    n=['MEDICALS','TIFFINS','BOOKS','OPTICALS','SWEETS','STORES','BAKERY','FRUITS','TAILORS'][i%9]; c=[('#14603f','#ffffff'),('#a3271b','#ffe7a8'),('#1f4f7a','#ffffff'),('#e0a92e','#5a1d10')][i%4]; im=Image.new('RGB',(1000,196),c[0]); d=ImageDraw.Draw(im); d.rectangle((10,10,990,186),outline=c[1],width=5); d.text((500,100),n,font=ft(120),fill=c[1],anchor='mm'); return save(im,'sign%d.png'%i)
