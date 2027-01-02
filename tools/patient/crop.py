# Cropped hair as thin layers over the scalp, drawn as single hairs by specialty-patient.mjs. Called by export.py and exam.py.
import bpy,bmesh
from mathutils import Vector as V
from mathutils.kdtree import KDTree
LAYERS=10; LONG=.0055
def ss(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def crop(body,eyes):
    ez=sum((eyes.matrix_world@v.co).z for v in eyes.data.vertices)/len(eyes.data.vertices)
    o=body.copy(); o.data=body.data.copy(); o.name='crop'; bpy.context.scene.collection.objects.link(o)
    if o.data.shape_keys: o.shape_key_clear()
    M=o.matrix_world.copy(); k=M.to_scale()[0]; R=M.to_3x3().normalized(); bm=bmesh.new(); bm.from_mesh(o.data)
    back=max((M@v.co).y for v in bm.verts if abs((M@v.co).z-ez)<.02)
    def grow(v): # the same hairline as project.py
        w=M@v.co
        ear=1-(1-ss(ez+.004,ez+.016,w.z))*(1-ss(back-.070,back-.058,w.y)) # not on the ear or in front of it
        return ear*max(ss(ez+.075,ez+.095,w.z),ss(-.075,-.045,w.y)*ss(ez-.055,ez-.03,w.z))*ss(.080,.074,abs(w.x))
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if grow(v)<.03 or (M@v.co).z<ez-.06],context='VERTS'); bm.normal_update()
    base=[(v.co.copy(),v.normal.copy(),grow(v)) for v in bm.verts]; first=bm.verts[:]+bm.edges[:]+bm.faces[:]
    for l in range(1,LAYERS): bmesh.ops.duplicate(bm,geom=first)
    bm.verts.ensure_lookup_table(); bm.verts.index_update(); lay=bm.loops.layers.uv.new('layer')
    kd=KDTree(len(base)); [kd.insert(b[0],i) for i,b in enumerate(base)]; kd.balance()
    # copies are appended in order, so the nth copy of a point belongs to layer n
    step={}; put=[]
    for v in bm.verts: i=kd.find(v.co)[1]; l=step.get(i,0); step[i]=l+1; put.append((i,(l+1)/LAYERS))
    for f in bm.faces:
        for q in f.loops: i,h=put[q.vert.index]; q[lay].uv=(h,base[i][2])
    for v in bm.verts:
        i,h=put[v.index]; co,nm,g=base[i]; w=(R@nm).normalized(); d=V((0,-.8,-.6)); d-=w*d.dot(w); v.co=co+R.inverted()@(w+d*.55*h)*(LONG*h*(.35+.65*g)/k)
    bm.to_mesh(o.data); bm.free(); o.data.materials.clear(); m=bpy.data.materials.new('crop'); m.use_nodes=True; o.data.materials.append(m); print('CROP',len(base),'x',LAYERS); return o
