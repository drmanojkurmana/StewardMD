import os, sys
import colorsys
def hexc(h,s,l):
    r,g,b=colorsys.hls_to_rgb((h%360)/360,l/100,s/100); return (r,g,b)
PAL={}
for n,h,l in [(2,262,60),(3,276,50),(4,266,58),(5,252,60),(6,282,52),(7,246,50),(8,296,52)]: PAL['C%d'%n]=(h,55,l)
for n in range(1,13): PAL['T%d'%n]=(0+(n-1)*4.6,82,54 if n%2 else 47)
PAL.update({'L1':(78,70,48),'L2':(110,55,42),'L3':(145,62,38),'L4':(175,70,36),'L5':(198,80,55),
            'S1':(222,70,46),'S2':(232,62,52),'S3':(278,58,52),'S4':(312,62,52),'S5':(340,70,55)})
def dermColor(lv): return hexc(*PAL[lv])
