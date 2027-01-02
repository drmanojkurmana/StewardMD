import os, sys
import json,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from colors import PAL
import colorsys
meta=json.load(open(os.path.join(os.environ.get('DERM_WORK','/tmp/derm'),'out','derm-meta.json')))
LV=meta['levels']
def hx(lv):
    h,s,l=PAL[lv]; r,g,b=colorsys.hls_to_rgb((h%360)/360,l/100,s/100)
    return '#%02x%02x%02x'%(round(r*255),round(g*255),round(b*255))
cols=",".join('%s:"%s"'%(l,hx(l)) for l in LV)
print("    var COL = {"+cols+"};")
parts=[]
for v,d in meta['views'].items():
    a=",".join('%s:[%s,%s,%d]'%(l,round(p['x'],4),round(p['y'],4),p['r']) for l,p in d['anchors'].items())
    parts.append('      %s: { w: %d, h: %d, at: { %s } }'%(v,d['w'],d['h'],a))
print("    var VIEWS = {\n"+",\n".join(parts)+"\n    };")
