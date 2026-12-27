from fontTools.ttLib import TTFont;import glob,os
from fontTools.varLib.instancer import instantiateVariableFont as I
R='/home/user/work/StewardMD/'
for f in glob.glob(R+'fonts/*.woff2')+glob.glob(R+'assets/fonts/*.woff2'):
    t=TTFont(f);print(os.path.basename(f),[ (a.axisTag,a.minValue,a.maxValue) for a in t['fvar'].axes] if 'fvar' in t else '')
    if 'tkinson' in f or 'nter' in f:
        t.flavor=None;n='/home/user/assets/'+os.path.basename(f)[:-6]+'.ttf'
        if 'fvar' in t:
            for w in (400,700):
                q=TTFont(f);q.flavor=None;q=I(q,{a.axisTag:(w if a.axisTag=='wght' else a.defaultValue) for a in q['fvar'].axes});q.save(n[:-4]+f'-{w}.ttf')
        else:t.save(n)
