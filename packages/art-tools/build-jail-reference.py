"""Reference-led, editable glossy jail compound. No runtime files are overwritten.
Run: blender -b -t 4 --python-exit-code 1 --python packages/art-tools/build-jail-reference.py
Coordinates: helpers accept game X/Y-up/Z; Blender uses X/-Z/Y-up.
"""
import bpy, json, math, hashlib
from pathlib import Path
from mathutils import Vector
OUT = Path('art/buildings/jail-reference'); OUT.mkdir(parents=True, exist_ok=True)
PLAN = json.loads(Path('art/building-kits/jail-meshy/integration-layout.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
M = {}; parts = []; group = 'architecture'; role = 'shell'; hinges = []
colors = {'concrete':(.48,.50,.56,1),'panel':(.57,.59,.64,1),'navy':(.075,.10,.18,1),'steel':(.09,.12,.16,1),'yellow':(1,.59,.018,1),'glass':(.035,.56,.68,1),'white':(.83,.86,.88,1),'floor':(.29,.33,.35,1),'court':(.20,.33,.36,1),'cloth':(.12,.23,.27,1),'lamp':(1,.67,.11,1)}
for name, color in colors.items():
 m=bpy.data.materials.new(name);m.diffuse_color=color;m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=color;p.inputs['Roughness'].default_value=.28 if name in ['navy','glass','yellow'] else .42;p.inputs['Metallic'].default_value=.35 if name in ['steel','navy'] else .04;p.inputs['Coat Weight'].default_value=.32
 if name=='lamp':p.inputs['Emission Color'].default_value=color;p.inputs['Emission Strength'].default_value=2.5
 M[name]=m

def record(o,name,mat):
 o.name=name;o.data.materials.append(M[mat]);o['part']=role;o['module']=group;parts.append(o);return o

def box(name,x,y,z,w,h,d,mat='concrete',bevel=.025):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y));o=bpy.context.object;o.dimensions=(w,d,h);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bevel:
  mod=o.modifiers.new('Rounded reference edges','BEVEL');mod.width=min(bevel,min(w,h,d)*.25);mod.segments=2;bpy.ops.object.modifier_apply(modifier=mod.name)
 return record(o,name,mat)

def rod(name,a,b,r=.035,mat='steel',vertices=8):
 a=Vector((a[0],-a[2],a[1]));b=Vector((b[0],-b[2],b[1]));v=b-a
 # Build cylinders directly: avoids thousands of dependency-graph operator updates.
 direction=v.normalized();axis=direction.cross(Vector((0,0,1)))
 if axis.length<.01:axis=direction.cross(Vector((0,1,0)))
 axis.normalize();other=direction.cross(axis);coords=[]
 for center in [a,b]:
  for i in range(vertices):coords.append(center+r*(math.cos(i*math.tau/vertices)*axis+math.sin(i*math.tau/vertices)*other))
 faces=[tuple(reversed(range(vertices))),tuple(range(vertices,vertices*2))]
 faces += [(i,(i+1)%vertices,(i+1)%vertices+vertices,i+vertices) for i in range(vertices)]
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(coords,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);return record(o,name,mat)

def poly(name,x,y,z,r,h,mat='navy',vertices=8):
 return rod(name,(x,y-h/2,z),(x,y+h/2,z),r,mat,vertices)

def hinge(name,x,z,objs):
 h=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(h);h.location=(x,-z,0);h['doorHinge']=True;h['module']=group;hinges.append(h);bpy.context.view_layer.update()
 for o in objs:
  world=o.matrix_world.copy();o.parent=h;o.matrix_world=world
 return h

def lightbar(x,y,z,w=.7):
 box('Amber light housing',x,y,z,w+.15,.24,.18,'navy');box('Amber luminous lens',x,y,z+.105,w,.12,.05,'lamp')

def window(x,y,z,side=False):
 # Deep frame, inset pane and individual rounded bars, rather than painted rectangles.
 normal=(1 if x>0 else -1)*(1 if abs(x)>6 else -1) if side else (-1 if z < -3 else 1)
 box('Inset window surround',x,y,z,.15 if side else 1.38,1.22,1.38 if side else .15,'navy')
 box('Shadowed glazing',x+normal*.085 if side else x,y,z if side else z+normal*.085,.025 if side else 1.12,.96,1.12 if side else .025,'steel',0)
 for t in [-.44,-.22,0,.22,.44]:
  rod('Vertical security bar',(x+normal*.11 if side else x+t,y-.48,z+t if side else z+normal*.12),(x+normal*.11 if side else x+t,y+.48,z+t if side else z+normal*.12),.027,'white',6)
 box('Window sill',x,y-.65,z,.23 if side else 1.5,.13,1.5 if side else .23,'panel')

def door(x,z,label='Entrance',width=1.6,height=2.75):
 start=len(parts)
 box(label+' navy frame',x,height/2,z,width+.22,height+.16,.17,'navy')
 # Frame sides leave an actual clear opening; remove the solid construction helper.
 o=parts.pop();bpy.data.objects.remove(o,do_unlink=True)
 for sx in [-1,1]:box(label+' jamb',x+sx*(width/2+.06),height/2,z,.12,height,.22,'navy')
 box(label+' lintel',x,height+.04,z,width+.24,.12,.22,'navy')
 for sx in [-1,1]:
  leafstart=len(parts);cx=x+sx*width/4
  box(label+' door leaf',cx,height/2,z,width/2-.025,height-.08,.12,'steel')
  box(label+' barred inset',cx,2.05,z+.075,width*.30,.48,.035,'navy')
  for t in [-.16,0,.16]:box(label+' door bar',cx+t,2.05,z+.10,.027,.46,.03,'white',0)
  rod(label+' pull handle',(x+sx*.12,1.1,z+.16),(x+sx*.12,1.48,z+.16),.028,'white')
  hinge(label.lower().replace(' ','-')+('-left-door-hinge' if sx<0 else '-right-door-hinge'),x+sx*width/2,z,parts[leafstart:])
 lightbar(x,3.12,z+.10,1.05)
 for sx in [-1,1]:
  box('Yellow entrance bollard',x+sx*(width/2+.28),.55,z+.22,.25,1.1,.25,'yellow')
  for y in [.3,.65]:box('Bollard dark band',x+sx*(width/2+.28),y,z+.354,.26,.13,.015,'navy',0)

# Real U plan, matching the existing shell's exact wall and door positions.
for w in PLAN['jail']['walls']:
 box('Concrete wall',w['x'],w['y']+w['height']/2,w['z'],w['width'],w['height'],w['depth'])
for slab in PLAN['jail']['slabs']:
 x,z,w,d=[slab[k] for k in ['x','z','width','depth']]
 role='interior';box('Interior floor',x,.035,z,w,.07,d,'floor',0)
 role='roof';box('Navy flat roof',x,5.52,z,w+.22,.22,d+.22,'navy',.055)
 role='shell'
# Continuous perimeter parapets follow the U outline, with no trim across roof module joins.
outline=[(-8,-7),(8,-7),(8,7),(4,7),(4,-1),(-4,-1),(-4,7),(-8,7)]
for i,(x,z) in enumerate(outline):
 nx,nz=outline[(i+1)%len(outline)];cx=(x+nx)/2;cz=(z+nz)/2;w=abs(nx-x);d=abs(nz-z)
 role='roof';box('Raised navy roof rim',cx,5.75,cz,w+.28 if w else .28,.40,d+.28 if d else .28,'navy',.045)
 role='shell'
 # Ground plinth and mid-story belt, divided automatically around all three doors.
 segments=[(0,1)]
 if z==nz and z in [-1,7] and w>0:
  doors=[0] if z==-1 else [-6,6]
  cuts=[]
  for doorx in doors:
   lo=(doorx-.98-min(x,nx))/w;hi=(doorx+.98-min(x,nx))/w
   if hi>0 and lo<1:cuts.append((max(0,lo),min(1,hi)))
  last=0;segments=[]
  for lo,hi in sorted(cuts):
   if lo>last:segments.append((last,lo))
   last=hi
  if last<1:segments.append((last,1))
 for lo,hi in segments:
  length=(w or d)*(hi-lo);a=(lo+hi)/2
  px=min(x,nx)+w*a if w else x;pz=min(z,nz)+d*a if d else z
  box('Continuous yellow safety stripe',px,.72,pz,length if w else .30,.19,length if d else .30,'yellow',.01)
  box('Concrete foundation band',px,.22,pz,length if w else .31,.38,length if d else .31,'concrete')
 box('Mid-story concrete belt',cx,2.85,cz,w+.20 if w else .32,.22,d+.20 if d else .32,'panel')
 # Vertical panel joints and projecting corner pilasters.
 length=w or d
 for t in range(1,int(length/2)):
  a=t*2/length;px=x+(nx-x)*a;pz=z+(nz-z)*a
  box('Concrete panel joint',px,3.95,pz,.035 if w else .24,2.4,.035 if d else .24,'navy',0)
for x,z in outline:box('Corner concrete pilaster',x,2.7,z,.36,5.4,.36,'panel',.04)
for y in [1.7,4.15]:
 for x in [-6,-3,0,3,6]:window(x,y,-7.15)
 for x in [-6,6]:window(x,y,7.15) if y>3 else None
 for x in [-8.15,8.15]:
  for z in [-4,0,4]:window(x,y,z,True)
 for x in [-3.85,3.85]:
  for z in [1,4.7]:window(x,y,z,True)
 for x in [-2.4,0,2.4]:
  if y>3:window(x,y,-.85)
role='door';door(0,-.85,'Jail entrance');door(-6,7.12,'West wing');door(6,7.12,'East wing');role='roof'
for x,z in [(-5,-4),(5,-4),(-6,3),(6,3)]:
 box('Roof HVAC curb',x,5.74,z,1.65,.12,1.25,'steel');box('Roof HVAC cabinet',x,6.05,z,1.5,.55,1.1,'panel',.07)
 for y in [5.92,6.04,6.16]:box('HVAC louver',x,y,z+.558,1.15,.035,.015,'navy',0)
role='interior'
for p in PLAN['jail']['partitions']:
 x,z,w,d,h=[p[k] for k in ['x','z','width','depth','height']]
 if d>1:box('Cell dividing wall',x,h/2,z,w,h,d)
 else:
  for i in range(int(w/.22)+1):rod('Cell security bar',(x-w/2+i*.22,0,z),(x-w/2+i*.22,h,z),.022)
  for y in [.12,h-.1]:box('Cell bar rail',x,y,z,w,.065,.09,'steel',0)
for p in PLAN['jail']['fixtures']:
 x,z,w,d=[p[k] for k in ['x','z','width','depth']]
 if p['kind']=='bed':
  box('Cell bed frame',x,.35,z,w,.14,d,'steel');box('Teal mattress',x,.52,z,w-.08,.20,d-.08,'cloth',.07);box('Pillow',x,.66,z-.7,w-.25,.14,.4,'white',.05)
  for dx in [-w*.4,w*.4]:
   for dz in [-d*.4,d*.4]:box('Bed leg',x+dx,.17,z+dz,.08,.34,.08,'steel')
 else:box('Interior '+p['kind'],x,.55,z,w,1.1,d,'navy')
architecture=list(parts);architecture_hinges=list(hinges)
# Courtyard is its own module so it can be hidden or exported separately.
group='courtyard';role='ground';box('Compound pavement',0,-.10,0,34,.15,34,'floor',0)
box('Basketball court surface',0,-.008,8.8,9,.028,9,'court',0)
for x in [-4.3,4.3]:box('Court sideline',x,.012,8.8,.055,.012,8.5,'white',0)
for z in [4.55,13.05]:box('Court baseline',0,.012,z,8.6,.012,.055,'white',0)
box('Court half line',0,.012,8.8,8.6,.012,.055,'white',0)
for i in range(32):
 a=i*math.tau/32;b=(i+1)*math.tau/32;rod('Center circle',(1.2*math.cos(a),.023,8.8+1.2*math.sin(a)),(1.2*math.cos(b),.023,8.8+1.2*math.sin(b)),.025,'white',6)
role='prop'
rod('Basketball upright',(-4,0,4.1),(-4,3.1,4.1),.07);box('Basketball backboard',-4,3,4.55,1.6,1,.10,'white')
box('Backboard target',-4,2.87,4.62,.6,.42,.025,'navy',0)
for i in range(16):
 a=i*math.tau/16;b=(i+1)*math.tau/16;rod('Hoop ring',(-4+.24*math.cos(a),2.65,4.98+.24*math.sin(a)),(-4+.24*math.cos(b),2.65,4.98+.24*math.sin(b)),.023,'yellow',6)
for x,z in [(-10,9),(-10,12),(10,3)]:
 box('Courtyard bench seat',x,.55,z,2,.14,.65,'navy');box('Courtyard bench back',x,.95,z-.27,2,.6,.12,'concrete')
 for dx in [-.75,.75]:box('Bench support',x+dx,.25,z,.14,.5,.5,'steel')
for x in [8.2,10.2]:rod('Pullup upright',(x,0,10),(x,2.6,10),.075,'yellow')
rod('Pullup crossbar',(8.2,2.6,10),(10.2,2.6,10),.065)
box('Weight bench cushion',8.5,.65,13,1.8,.22,.55,'navy',.06)
for x in [7.9,9.1]:box('Weight bench legs',x,.28,13,.14,.56,.55,'steel')
rod('Exercise barbell',(7.5,1.2,13),(9.5,1.2,13),.04,'white')
for x in [7.7,9.3]:rod('Barbell weight',(x-.06,1.2,13),(x+.06,1.2,13),.25,'steel',12)
poly('Courtyard bin',-10,.5,15,.35,1,'navy',12);poly('Bin lid',-10,1.02,15,.39,.08,'steel',12)
# Open chain-link fencing with real holes and consistent 4m panels.
group='fencing';role='fence'
def fence(a,b):
 dx=b[0]-a[0];dz=b[1]-a[1];length=math.hypot(dx,dz);ux=dx/length;uz=dz/length
 for y in [.18,2.9]:rod('Fence horizontal rail',(a[0],y,a[1]),(b[0],y,b[1]),.035)
 for i in range(math.ceil((length+5.4)/.38)+1):
  intercept=-2.7+i*.38
  for direction in [-1,1]:
   # Clip both diagonal wire families to the full rectangular panel.
   delta=direction*2.7;p=-intercept/delta;q=(length-intercept)/delta
   t0=max(0,min(p,q));t1=min(1,max(p,q))
   if t1-t0<.001:continue
   u0=intercept+delta*t0;u1=intercept+delta*t1
   rod('Chain link wire',(a[0]+ux*u0,.2+2.7*t0,a[1]+uz*u0),(a[0]+ux*u1,.2+2.7*t1,a[1]+uz*u1),.009,'steel',4)
fence_posts=set()
def run_fence(a,b):
 length=math.hypot(b[0]-a[0],b[1]-a[1]);count=math.ceil(length/4)
 for i in range(count):
  lo=i/count;hi=(i+1)/count;p=(a[0]+(b[0]-a[0])*lo,a[1]+(b[1]-a[1])*lo);q=(a[0]+(b[0]-a[0])*hi,a[1]+(b[1]-a[1])*hi)
  fence(p,q);fence_posts.add(p);fence_posts.add(q)
for a,b in [((-17,-17),(17,-17)),((-17,-17),(-17,17)),((17,-17),(17,17)),((-17,17),(-2,17)),((2,17),(6,17)),((8,17),(17,17))]:run_fence(a,b)
for x,z in sorted(fence_posts):
 rod('Fence post',(x,0,z),(x,3.15,z),.065);poly('Yellow fence cap',x,3.18,z,.10,.10,'yellow',8)
# Gate panels, individually named and pivoted for future animation.
group='gates';role='door'
for x,w,label in [(0,4,'Vehicle'),(7,2,'Pedestrian')]:
 for side in [-1,1]:
  start=len(parts);lo=x-w/2 if side<0 else x;hi=x if side<0 else x+w/2
  for y in [.25,2.6]:rod(label+' gate frame',(lo,y,17),(hi,y,17),.065)
  for i in range(int((hi-lo)/.2)+1):rod(label+' gate bar',(lo+i*.2,.25,17),(lo+i*.2,2.6,17),.028)
  box(label+' gate yellow band',(lo+hi)/2,.8,17,hi-lo,.16,.09,'yellow')
  hinge(label.lower()+('-left-door-hinge' if side<0 else '-right-door-hinge'),lo if side<0 else hi,17,parts[start:])
# Four identical reference towers; upright mesh pieces retain proportions.
for n,t in enumerate(PLAN['towers']):
 group='tower-'+str(n+1);role='shell';x=t['x'];z=t['z']
 box('Tower concrete shaft',x,1.65,z,1.6,3.3,1.6,'concrete',.06)
 poly('Octagonal lookout floor',x,3.35,z,2.0,.22,'panel',8);poly('Lookout lower navy band',x,3.62,z,1.57,.28,'navy',8)
 poly('Cyan lookout glazing',x,4.2,z,1.51,1.05,'glass',8)
 for i in range(8):
  a=i*math.tau/8;rod('Lookout window mullion',(x+1.52*math.cos(a),3.65,z+1.52*math.sin(a)),(x+1.52*math.cos(a),4.75,z+1.52*math.sin(a)),.045,'navy')
 poly('Lookout roof rim',x,4.87,z,1.79,.25,'navy',8);poly('Raised roof cap',x,5.03,z,1.60,.10,'panel',8)
 for i in range(8):
  a=i*math.tau/8;b=(i+1)*math.tau/8;px=x+1.83*math.cos(a);pz=z+1.83*math.sin(a)
  rod('Catwalk safety post',(px,3.4,pz),(px,4.0,pz),.035,'yellow');rod('Catwalk yellow rail',(px,4,pz),(x+1.83*math.cos(b),4,z+1.83*math.sin(b)),.045,'yellow')
 # Two flights around the shaft and their intermediate landing.
 role='stairs'
 for flight in [0,1]:
  for i in range(9):
   xx=x-1.0+i*.25 if flight==0 else x+1.0-i*.25;yy=(i+1)*.18+flight*1.62;zz=z+1.1+flight*.85
   box('Tower stair tread',xx,yy-.045,zz,.28,.09,.75,'navy',.012)
  a=(x-1.13, .8+flight*1.62,z+1.53+flight*.85);b=(x+1.13,2.42+flight*1.62,z+1.53+flight*.85)
  if flight==1:a=(x+1.13,2.42,z+2.38);b=(x-1.13,4.04,z+2.38)
  rod('Yellow stair handrail',a,b,.045,'yellow')
 box('Tower mid landing',x+1.12,1.6,z+1.55,.65,.12,1.65,'navy')
 role='prop';rod('Searchlight pedestal',(x,5.08,z),(x,5.45,z),.09)
 rod('Searchlight housing',(x,5.55,z-.1),(x,5.55,z+.5),.32,'navy',12);rod('Searchlight amber lens',(x,5.55,z+.51),(x,5.55,z+.54),.26,'lamp',16)
 rod('Tower antenna',(x+.9,5.0,z),(x+.9,5.95,z),.025)
# Reference gatehouse uses open shell and a separate door rather than a solid cube.
group='gatehouse';role='shell'
for x in [-8.5,-5.5]:box('Gatehouse side',x,1.4,15,.18,2.8,3)
box('Gatehouse rear',-7,1.4,13.5,3,2.8,.18)
box('Gatehouse window wall',-7.5,1.4,16.5,2,2.8,.18);box('Gatehouse door lintel',-6,2.66,16.5,1,.28,.18)
box('Gatehouse cyan window',-7.5,1.75,16.61,1.6,1,.06,'glass');box('Gatehouse navy window frame',-7.5,1.75,16.57,1.78,1.18,.06,'navy')
# Glazing sits ahead of the frame.
box('Gatehouse cyan window face',-7.5,1.75,16.62,1.56,.96,.035,'glass')
box('Gatehouse safety stripe',-7.5,.7,16.61,2,.18,.06,'yellow');role='roof';box('Gatehouse roof',-7,2.94,15,3.3,.25,3.3,'navy',.06)
role='door';start=len(parts);box('Gatehouse door leaf',-6,1.18,16.5,.85,2.35,.12,'steel');hinge('gatehouse-door-hinge',-6.43,16.5,parts[start:]);lightbar(-6,2.65,16.63,.6)
# Organize editable source into named collections. Preserve all original objects.
for name in sorted(set(o['module'] for o in parts)):
 col=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(col)
 for o in parts+hinges:
  if o.get('module')!=name:continue
  for c in list(o.users_collection):c.objects.unlink(o)
  col.objects.link(o)
ref=bpy.data.images.load(str(Path('art/building-kits/jail-meshy/references/entrance.png').resolve()));ref.pack();ref.use_fake_user=True;ref.name='APPROVED JAIL ENTRANCE REFERENCE'
scene=bpy.context.scene;scene['reference']='art/building-kits/jail-meshy/references and original exec-e591a4be reference sheet';scene['units']='metres';scene.unit_settings.system='METRIC'
# Material/role batches reduce GLB draw calls without sacrificing editable source objects.
def export_batched(path,objects):
 copies=[]; pivots={}
 for o in objects:
  copy=o.copy();copy.data=o.data.copy();bpy.context.collection.objects.link(copy);copy.parent=None
  if o.parent:
   if o.parent not in pivots:
    h=o.parent.copy();bpy.context.collection.objects.link(h);h.matrix_world=o.parent.matrix_world.copy();pivots[o.parent]=h
   copy.parent=pivots[o.parent]
  copy.matrix_world=o.matrix_world.copy();copies.append(copy)
 batches={}
 for o in copies:
  key=(o.parent.name if o.parent else o.get('part'),o.data.materials[0].name)
  batches.setdefault(key,[]).append(o)
 exported=[]
 for key,objs in batches.items():
  bpy.ops.object.select_all(action='DESELECT')
  for o in objs:o.select_set(True)
  bpy.context.view_layer.objects.active=objs[0]
  if len(objs)>1:bpy.ops.object.join()
  o=bpy.context.object;o.name='-'.join(key);exported.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in exported+list(pivots.values()):o.select_set(True)
 bpy.context.view_layer.objects.active=exported[0]
 bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_extras=True)
 stats={'bytes':path.stat().st_size,'meshes':len(exported),'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in exported)}
 for o in exported+list(pivots.values()):bpy.data.objects.remove(o,do_unlink=True)
 return stats
bpy.context.view_layer.update()
building_stats=export_batched(OUT/'jail-building.glb',architecture)
# The compound's rear placement matches JAIL_KIT_BUILDING_Z = -5.
for o in architecture+architecture_hinges:
 if o.parent is None:o.location.y += 5
bpy.context.view_layer.update()
compound_stats=export_batched(OUT/'jail-compound.glb',parts)
report={'referenceSha256':hashlib.sha256(Path('art/building-kits/jail-meshy/references/entrance.png').read_bytes()).hexdigest(),'runtimeChanged':False,'editableMeshes':len(parts),'hinges':len(hinges),'buildingFootprint':[16,14],'compoundFootprint':[34,34],'building':building_stats,'compound':compound_stats}
# Studio preview: no camera/lighting geometry is exported to the game assets.
scene.render.engine='CYCLES';scene.cycles.samples=64;scene.cycles.use_denoising=False
scene.render.resolution_x=1100;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Reference studio world');scene.world.color=(.16,.18,.22);scene.view_settings.view_transform='AgX'
for loc,power,size in [((0,-12,35),9500,22),((-20,12,20),7000,18),((20,20,18),5000,16)]:
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name='Studio softbox';o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(39,-49,38));camera=bpy.context.object;camera.name='Compound preview camera';camera.rotation_euler=(Vector((0,0,1.2))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=53;scene.camera=camera
scene.render.image_settings.file_format='PNG';scene.render.filepath=str((OUT/'preview.png').resolve())
bpy.ops.wm.save_as_mainfile(filepath=str((OUT/'jail-compound.blend').resolve()),compress=True)
bpy.ops.render.render(write_still=True)
(OUT/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
