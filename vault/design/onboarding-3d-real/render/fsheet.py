import sys; from PIL import Image, ImageDraw
out, s, c, *ns = sys.argv[1:]; s, c = int(s), int(c); r = -(-len(ns)//c); im = Image.new('RGB', (s*c, s*r)); d = ImageDraw.Draw(im)
for i, n in enumerate(ns): im.paste(Image.open(f'/home/user/out/t/{n}.png').convert('RGB').resize((s, s), 1), (i%c*s, i//c*s)); d.text((i%c*s+8, i//c*s+8), n, fill='white')
im.save(out)
