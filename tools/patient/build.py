# Builds one patient: python args: name
import bpy, os, sys, json, math
W=os.environ['W']; name=sys.argv[sys.argv.index('--')+1]
from bl_ext.user_default.mpfb.services.locationservice import LocationService as LS
from bl_ext.user_default.mpfb.services.humanservice import HumanService as HS
from bl_ext.user_default.mpfb.services.targetservice import TargetService as TS
from bl_ext.user_default.mpfb.services.faceservice import FaceService as FS
D=LS.get_user_data()
P={'man':dict(macro=dict(gender=1.0,age=.72,muscle=.5,weight=.6,proportions=.5,height=.5,cupsize=.5,firmness=.5,race=dict(asian=.25,caucasian=.6,african=.15)),
   skin='middleage_caucasian_male',hair='short02',brow='eyebrow006',top='elvs_crude_t-shirt_male',legs='toigo_wool_pants'),
   'woman':dict(macro=dict(gender=0.0,age=.55,muscle=.45,weight=.55,proportions=.5,height=.45,cupsize=.5,firmness=.5,race=dict(asian=.25,caucasian=.6,african=.15)),
   skin='cutoff3d_indian_female_enhanced',hair='elvs_french_braid_variation',brow='eyebrow009',top='joepal_crude_t-shirt_female',legs='toigo_wool_pants')}[name]
bpy.ops.wm.read_factory_settings(use_empty=True) if False else [bpy.data.objects.remove(o,do_unlink=True) for o in list(bpy.data.objects)]
m=HS.create_human(mask_helpers=True,detailed_helpers=True,extra_vertex_groups=True,feet_on_ground=True,scale=0.1,macro_detail_dict=P['macro'])
def one(sub,n,ext):
    d=os.path.join(D,sub,n); f=[x for x in sorted(os.listdir(d)) if x.endswith(ext)]; assert f,(d,os.listdir(d)); return os.path.join(d,f[0])
rig=HS.add_builtin_rig(m,'default')
HS.set_character_skin(one('skins',P['skin'],'.mhmat'),m,skin_type='GAMEENGINE',material_instances=False)
objs={}
for k,(sub,n,t) in dict(eyes=('eyes','high-poly','Eyes'),brow=('eyebrows',P['brow'],'Eyebrows'),lash=('eyelashes','eyelashes01','Eyelashes'),teeth=('teeth','teeth_base','Teeth'),tongue=('tongue','tongue01','Tongue'),hair=('hair',P['hair'],'Hair'),top=('clothes',P['top'],'Clothes'),legs=('clothes',P['legs'],'Clothes')).items():
    objs[k]=HS.add_mhclo_asset(one(sub,n,'.mhclo'),m,asset_type=t,subdiv_levels=0,material_type='GAMEENGINE' if t!='Eyes' else 'MAKESKIN'); objs[k].name=k
FS.load_targets(m,load_microsoft_visemes=False,load_arkit_faceunits=True); FS.interpolate_targets(m)
m.name='body'; rig.name='rig'
print('KEYS',len(m.data.shape_keys.key_blocks),[k.name for k in m.data.shape_keys.key_blocks][:80])
print('BONES',len(rig.data.bones),[b.name for b in rig.data.bones])
for o in bpy.data.objects:
    if o.type=='MESH': print('MESH',o.name,len(o.data.polygons),len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0,[ (x.name,x.type) for x in o.modifiers],[s.material.name for s in o.material_slots if s.material],tuple(round(x,2) for x in o.dimensions))
bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=f'{W}/out/{name}.blend')
