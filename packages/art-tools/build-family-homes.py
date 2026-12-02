"""Build two original furnished homes from the generated glossy architectural reference.
Standalone assets only: no live map, gameplay, or persistent data is changed.
"""
import bpy,json,math,hashlib,zipfile,os
from pathlib import Path
from mathutils import Vector
BASE=Path('art/buildings/family-homes');BASE.mkdir(parents=True,exist_ok=True)
REFERENCE=BASE/'reference.jpg'
PALETTE={'cream':'e5d3ae','sage':'7a886d','brick':'a65e43','navy':'303d54','roof':'29364c','glass':'60a5ae','metal':'606c72','wood':'a67c50','floor':'b99569','white':'eee8d8','green':'667c54','blue':'66869b','rose':'b8817c','dark':'24313a','tile':'babfbb','lamp':'ffcf73'}
M={};parts=[];hinges=[];role='shell';layout={}
def material(name,color):
 m=bpy.data.materials.new(name);m.use_nodes=True
 c=[int(color[i:i+2],16)/255 for i in [0,2,4]];c=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in c]
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=.35;p.inputs['Coat Weight'].default_value=.22
 if name=='metal':p.inputs['Metallic'].default_value=.35
 if name=='glass':p.inputs['Alpha'].default_value=.35;m.surface_render_method='DITHERED'
 if name=='lamp':p.inputs['Emission Color'].default_value=(*c,1);p.inputs['Emission Strength'].default_value=.6
 return m

def box(name,x,y,z,w,h,d,mat='cream',bevel=.015):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y));o=bpy.context.object;o.name=name;o.dimensions=(w,d,h);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bevel:
  b=o.modifiers.new('Soft architectural bevel','BEVEL');b.width=min(bevel,min(w,h,d)*.23);b.segments=1;bpy.ops.object.modifier_apply(modifier=b.name)
 o.data.materials.append(M[mat]);o['part']=role;parts.append(o);return o

def mesh(name,verts,faces,mat):
 d=bpy.data.meshes.new(name);d.from_pydata([(x,-z,y) for x,y,z in verts],[],faces);d.update();o=bpy.data.objects.new(name,d);bpy.context.collection.objects.link(o);o.data.materials.append(M[mat]);o['part']=role;parts.append(o);return o

def beam(name,a,b,width,mat='cream'):
 a=Vector((a[0],-a[2],a[1]));b=Vector((b[0],-b[2],b[1]));v=b-a
 o=box(name,0,0,0,width,v.length,width,mat);o.location=(a+b)/2;o.rotation_euler=v.to_track_quat('Z','Y').to_euler();return o

def roof(name,x,z,w,d,y,rise,hip=False):
 global role
 old=role;role='roof';a=w/2;b=d/2
 if hip:
  r=max(0,(w-d)/2);verts=[(x-a,y,z-b),(x+a,y,z-b),(x+a,y,z+b),(x-a,y,z+b),(x-r,y+rise,z),(x+r,y+rise,z)];faces=[(0,4,5,1),(1,5,2),(2,5,4,3),(3,4,0)]
  if d>w:
   r=(d-w)/2;verts[4]=(x,y+rise,z-r);verts[5]=(x,y+rise,z+r);faces=[(0,4,1),(1,4,5,2),(2,5,3),(3,5,4,0)]
 else:
  verts=[(x-a,y,z-b),(x+a,y,z-b),(x+a,y,z+b),(x-a,y,z+b),(x,y+rise,z-b),(x,y+rise,z+b)];faces=[(0,4,5,3),(4,1,2,5)]
  mesh('Ivory gable infill',verts,[(0,4,1),(3,2,5)],'cream')
 mesh(name,verts,faces,'roof')
 for i,j in [(0,1),(1,2),(2,3),(3,0)]:beam('Cream eave fascia',verts[i],verts[j],.15,'cream')
 if not hip:
  for i,j in [(0,4),(4,1),(3,5),(5,2)]:beam('Navy gable edge',verts[i],verts[j],.13,'navy')
 # Modeled shingle courses sit on the roof, not on a flat facade texture.
 for side in [-1,1]:
  for i in range(1,7):
   t=i/7
   if hip:
    zz=z+side*b*(1-t);xx=w/2*(1-t)+max(0,(w-d)/2)*t
    if d>w:
     xx=x+side*a*(1-t);zz=d/2*(1-t)+(d-w)/2*t
     beam('Roof shingle course',(xx,y+rise*t+.015,z-zz),(xx,y+rise*t+.015,z+zz),.025,'navy')
    else:beam('Roof shingle course',(x-xx,y+rise*t+.015,zz),(x+xx,y+rise*t+.015,zz),.025,'navy')
   else:
    xx=x+side*a*(1-t);beam('Roof shingle course',(xx,y+rise*t+.015,z-b),(xx,y+rise*t+.015,z+b),.025,'navy')
 role=old

def wall(name,x,z,length,axis='x',y=.3,height=3.2,holes=(),exterior=False,mat='cream'):
 # Rectangular wall panels around actual window/door openings, no boolean hull.
 global role
 role='shell' if exterior else 'interior'
 holes=list(holes);xs=sorted(set([-length/2,length/2]+[max(-length/2,min(length/2,v)) for a,b,c,d in holes for v in [a,b]]));ys=sorted(set(([0,height,.9] if exterior and mat=='sage' else [0,height])+[max(0,min(height,v)) for a,b,c,d in holes for v in [c,d]]))
 layout['walls'].append({'name':name,'x':x,'z':z,'length':length,'axis':axis,'y':y,'height':height,'openings':[list(h) for h in holes]})
 for a,b in zip(xs,xs[1:]):
  for c,d in zip(ys,ys[1:]):
   if b-a<.01 or d-c<.01 or any(lo<(a+b)/2<hi and bottom<(c+d)/2<top for lo,hi,bottom,top in holes):continue
   u=(a+b)/2;px=x+u if axis=='x' else x;pz=z if axis=='x' else z+u
   panelmat='cream' if exterior and mat=='sage' and d<=.901 else mat
   box(name+' panel',px,y+(c+d)/2,pz,b-a if axis=='x' else .18,d-c,.18 if axis=='x' else b-a,panelmat)
   if exterior:
    # Courses are clipped to each solid panel, leaving real openings untouched.
    for k in range(math.ceil(c/.32),math.floor(d/.32)+1):
     yy=k*.32
     if yy<=c+.025 or yy>=d-.025:continue
     box('Siding or masonry joint',px,y+yy,pz,b-a if axis=='x' else .20,.018,.20 if axis=='x' else b-a,'wood' if mat=='brick' or panelmat=='cream' and mat=='sage' else 'cream',0)
 role='shell'

def window(x,z,width=1.5,axis='x',y=.3,bottom=.9,height=1.45,normal=1):
 # Sized to match the corresponding hole in the wall.
 yy=y+bottom+height/2
 box('Teal inset window glass',x,yy,z,width,height,.035,'glass') if axis=='x' else box('Teal inset window glass',x,yy,z,.035,height,width,'glass')
 for off in [-width/2,width/2,0]:
  box('Cream window jamb',x+off if axis=='x' else x,yy,z if axis=='x' else z+off,.075 if axis=='x' else .23,height+.16,.23 if axis=='x' else .075)
 for v in [y+bottom-.04,y+bottom+height+.04]:box('Window head and sill',x,v,z,width+.22 if axis=='x' else .25,.09,.25 if axis=='x' else width+.22)

def door(name,x,z,y=.3,width=.95,axis='x'):
 global role
 role='interior';layout['doors'].append({'id':name,'x':x,'z':z,'y':y,'width':width,'height':2.3,'axis':axis})
 for off in [-width/2-.055,width/2+.055]:box('Door jamb',x+off if axis=='x' else x,y+1.15,z if axis=='x' else z+off,.10 if axis=='x' else .24,2.3,.24 if axis=='x' else .10)
 box('Door lintel',x,y+2.35,z,width+.2 if axis=='x' else .24,.12,.24 if axis=='x' else width+.2)
 role='door';start=len(parts)
 box('Paneled '+name,x,y+1.14,z,width-.035,2.26,.065,'navy') if axis=='x' else box('Paneled '+name,x,y+1.14,z,.065,2.26,width-.035,'navy')
 for v in [.62,1.65]:box('Raised door panel',x,y+v,z+.045 if axis=='x' else z,width*.72 if axis=='x' else .09,.67,.09 if axis=='x' else width*.72,'sage')
 box('Brass door handle',x+width*.3 if axis=='x' else x+.07,y+1.05,z+.10 if axis=='x' else z+width*.3,.10,.07,.10,'lamp')
 h=bpy.data.objects.new(name+'-door-hinge',None);bpy.context.collection.objects.link(h);h.location=(x-width/2,-z,y) if axis=='x' else (x,-z+width/2,y);h['doorHinge']=True;h['width']=width;hinges.append(h);bpy.context.view_layer.update()
 for o in parts[start:]:m=o.matrix_world.copy();o.parent=h;o.matrix_world=m
 role='shell'

def furnished_bed(x,z,y,color='green'):
 global role
 role='interior';box('Bed timber base',x,y+.28,z,1.65,.40,2.25,'wood');box('Bed mattress',x,y+.56,z,1.58,.22,2.18,'white',.06);box('Colored bed blanket',x,y+.70,z+.25,1.6,.10,1.5,color,.04);box('Headboard',x,y+.65,z-1.1,1.8,1.2,.12,'wood')
 for dx in [-.4,.4]:box('Pillow',x+dx,y+.74,z-.70,.63,.14,.48,'cream',.06)
 box('Bedside table',x+1.15,y+.35,z-.7,.5,.7,.55,'wood');box('Table lamp base',x+1.15,y+.76,z-.7,.23,.12,.23,'metal');box('Warm lamp shade',x+1.15,y+.99,z-.7,.32,.35,.32,'lamp',.04)
 box('Wardrobe',x-1.2,y+.95,z-.75,.55,1.9,.75,'wood')
 role='shell'

def living(x,z,y):
 global role
 role='interior';box('Living rug',x,y+.015,z,3.5,.025,3.1,'cream',0)
 for dx in [-1.15,1.15]:
  box('Sofa base',x+dx,y+.32,z, .85,.6,2.2,'cream',.06);box('Sofa back',x+dx+( .32 if dx>0 else -.32),y+.72,z,.22,.8,2.2,'sage',.04)
  for dz in [-.68,0,.68]:box('Sofa cushion',x+dx,y+.66,z+dz,.7,.16,.63,'white',.05)
 box('Coffee table',x,y+.38,z,1.0,.15,1.4,'wood');box('Coffee table leg',x,y+.18,z,.5,.36,.8,'wood')
 box('TV console',x,y+.35,z-2.1,2,.7,.5,'wood');box('TV screen',x,y+1.05,z-2.25,1.6,.85,.07,'dark')
 role='shell'

def kitchen(x,z,y):
 global role
 role='interior'
 for dx in [-1.2,0,1.2]:
  box('Kitchen base cabinet',x+dx,y+.46,z,1.12,.92,.65,'sage');box('Cream countertop',x+dx,y+.96,z,1.17,.10,.73,'cream');box('Kitchen upper cabinet',x+dx,y+1.9,z,1.10,.75,.38,'cream');box('Cabinet handle',x+dx,y+.65,z+.35,.28,.035,.05,'metal',0)
 box('Cooktop',x,y+1.02,z,.70,.025,.52,'dark');box('Kitchen sink',x-1.2,y+1.02,z,.65,.025,.44,'metal');beam('Sink tap',(x-1.2,y+1.02,z-.18),(x-1.2,y+1.35,z-.18),.045,'metal')
 box('Refrigerator',x+2.1,y+1.0,z,.88,2,.85,'white');box('Fridge handle',x+2.4,y+1.1,z+.45,.04,.7,.06,'metal')
 role='shell'

def dining(x,z,y):
 global role
 role='interior';box('Dining tabletop',x,y+.78,z,1.8,.12,1.25,'wood')
 for dx in [-.65,.65]:
  for dz in [-.42,.42]:box('Dining table leg',x+dx,y+.35,z+dz,.09,.7,.09,'wood')
 for dx,dz in [(-1.2,0),(1.2,0),(0,-1),(0,1)]:
  box('Dining chair seat',x+dx,y+.45,z+dz,.5,.12,.5,'sage');box('Chair back',x+dx,y+.77,z+dz-.2,.5,.55,.08,'wood')
 role='shell'

def bathroom(x,z,y):
 global role
 role='interior';box('Bathroom tile floor',x,y+.018,z,1.8,.03,2.4,'tile',0);box('Bathtub',x,y+.3,z-.6,1.7,.6,.8,'white',.06);box('Bath inset',x,y+.61,z-.6,1.45,.02,.57,'glass')
 box('Bathroom vanity',x-.48,y+.45,z+1.0,.75,.9,.55,'wood');box('Vanity basin',x-.48,y+.95,z+1,.68,.12,.5,'white');box('Bathroom mirror',x-.48,y+1.6,z+1.3,.65,.8,.04,'glass')
 box('Toilet pedestal',x+.5,y+.22,z+.6,.34,.44,.4,'white');box('Toilet seat',x+.5,y+.47,z+.6,.5,.1,.65,'white',.06);box('Toilet cistern',x+.5,y+.75,z+.9,.5,.65,.2,'white')
 role='shell'

def porch(x,z,width,depth,roof_y=3.35,columns=()):
 global role
 role='shell';box('Raised covered porch',x,.16,z,width,.32,depth,'cream')
 for px in columns:
  box('Cream porch column',px,1.82,z+depth/2-.1,.24,3.05,.24,'cream');box('Navy column foot',px,.48,z+depth/2-.1,.36,.22,.36,'navy');box('Navy column capital',px,3.2,z+depth/2-.1,.34,.16,.34,'navy')
 roof('Porch canopy',x,z,width+.35,depth+.4,roof_y,.5,True)
 for i in range(3):box('Entry stair tread',x,.05+i*.1,z+depth/2+.8-i*.3,2.0,.10+i*.2,.3,'cream')
 layout['stairs'].append({'kind':'porch','x':x,'z':z+depth/2+.5,'width':2,'rise':.3,'steps':3})

def exterior_rect(x,z,w,d,y,h,mat,front_holes,back_holes,left_holes=(),right_holes=()):
 wall('Front facade',x,z+d/2,w,'x',y,h,front_holes,True,mat);wall('Rear facade',x,z-d/2,w,'x',y,h,back_holes,True,mat)
 wall('Left facade',x-w/2,z,d,'z',y,h,left_holes,True,mat);wall('Right facade',x+w/2,z,d,'z',y,h,right_holes,True,mat)
 for xx in [x-w/2,x+w/2]:
  for zz in [z-d/2,z+d/2]:box('Corner trim',xx,y+h/2,zz,.25,h,.25,'cream')

WIN=lambda c,w=1.5:(c-w/2,c+w/2,.9,2.35)
DOOR=lambda c,w=.95:(c-w/2,c+w/2,0,2.3)

def ranch():
 global role
 layout['footprint']=[[-8, -5], [8, -5], [8, -2], [12, -2], [12, 5], [5.5, 5], [5.5, 7.2], [-4.5, 7.2], [-4.5, 5], [-8, 5]]
 layout['rooms']=[{'name':n,'floor':0,'rect':r} for n,r in [('Bedroom 1',[-8,-5,-3.2,-1]),('Bedroom 2',[-3.2,-5,.8,-1]),('Bedroom 3',[-8,1,-3.2,5]),('Bathroom',[-3.2,1,-.8,5]),('Living room',[.8,-1,8,5]),('Kitchen and dining',[.8,-5,8,-1]),('Garage',[8,-2,12,5]),('Hall',[-8,-1,.8,1])]]
 role='interior';box('Main floor',0,.24,0,16,.12,10,'floor');box('Garage floor',10,.24,1.5,4,.12,7,'tile')
 exterior_rect(0,0,16,10,.3,3.2,'sage',[WIN(-6),WIN(-4.2,1),DOOR(0,1.05),WIN(4.3,3.8)],[WIN(-5.5),WIN(-1.2),WIN(5,2.4)],[WIN(-3),WIN(3)],[WIN(-3.5,1),DOOR(2.5)])
 for x,w in [(-6,1.5),(-4.2,1),(4.3,3.8)]:window(x,5,w)
 for x,w in [(-5.5,1.5),(-1.2,1.5),(5,2.4)]:window(x,-5,w)
 for z in [-3,3]:window(-8,z,axis='z')
 window(8,-3.5,1,'z');door('front-entry',0,5,width=1.05);door('garage-link',8,2.5,axis='z')
 for z in [-1,1]:wall('Bedroom hall wall',-3.6,z,8.8,'x',holes=[DOOR(-1.9),DOOR(2.4)] if z==-1 else [DOOR(-1.9),DOOR(1.6)])
 for z in [-3,3]:wall('Bedroom divider',-3.2,z,4,'z')
 wall('Bedroom kitchen divider',.8,-3,4,'z');wall('Bathroom foyer wall',-.8,3,4,'z')
 for name,x,z in [('bedroom-1',-5.5,-1),('bedroom-2',-1.2,-1),('bedroom-3',-5.5,1),('bathroom',-2,1)]:door(name,x,z)
 wall('Garage rear',10,-2,4,'x',exterior=True,mat='sage');wall('Garage side',12,1.5,7,'z',holes=[WIN(0)],exterior=True,mat='sage');window(12,1.5,axis='z')
 wall('Garage front',10,5,4,'x',holes=[(-1.5,1.5,0,2.6)],exterior=True,mat='sage')
 role='garage-door';start=len(parts);box('Sectional garage leaf',10,1.6,5,2.96,2.55,.1,'cream')
 for y in [.7,1.3,1.9,2.5]:box('Garage section seam',10,y,5.06,2.9,.025,.025,'wood',0)
 for x in [9.15,10,10.85]:box('Garage upper glazing',x,2.5,5.07,.65,.42,.035,'glass')
 g=bpy.data.objects.new('garage-overhead-door-hinge',None);bpy.context.collection.objects.link(g);g.location=(10,-5,2.9);g['doorHinge']=True;hinges.append(g);bpy.context.view_layer.update()
 for o in parts[start:]:m=o.matrix_world.copy();o.parent=g;o.matrix_world=m
 role='shell';roof('Ranch hip roof',0,0,16.5,10.5,3.55,1.9,True);roof('Set-back garage hip roof',10,1.5,4.5,7.5,3.5,1.1,True)
 porch(.5,6.1,10,2.2,3.35,[-4.4,-1.4,1.6,5.4])
 for a,b in [(-4.4,-1.4),(1.6,5.4)]:
  box('Porch handrail',(a+b)/2,1.18,7.1,b-a,.12,.13)
  for i in range(1,int((b-a)/.35)):box('Porch baluster',a+i*.35,.83,7.1,.06,.62,.06)
 furnished_bed(-5.8,-3,.3,'green');furnished_bed(-1.35,-3,.3,'blue');furnished_bed(-5.8,3,.3,'rose');bathroom(-2,3,.3);living(4.5,2.3,.3);kitchen(4.1,-4.45,.3);dining(3,-2.1,.3)
 role='roof';box('Ranch brick chimney',-5.5,5.1,-2.5,.8,1.4,.85,'brick');box('Chimney cap',-5.5,5.85,-2.5,1,.14,1.05,'cream')

def family():
 global role
 layout['footprint']=[[-5, -5], [5, -5], [5, -1], [9, -1], [9, 5], [3.6, 5], [3.6, 6.3], [1, 6.3], [1, 5], [-0.8, 5], [-0.8, 5.6], [-1.5, 6.2], [-4.1, 6.2], [-4.8, 5.6], [-4.8, 5], [-5, 5]]
 layout['rooms']=[{'name':n,'floor':f,'rect':r} for n,f,r in [('Living and dining',0,[-5,-5,1.8,5]),('Kitchen',0,[5,-1,9,5]),('Entry and stairs',0,[1.8,-5,5,5]),('Bedroom 1',1,[-5,1,-.5,5]),('Bedroom 2',1,[-5,-5,-1.5,-1]),('Bedroom 3',1,[-1.5,-5,1.8,-1]),('Bathroom',1,[-.5,1,1.8,5]),('Hallway',1,[-5,-1,1.8,1]),('Stair corridor',1,[1.8,-5,2.85,5])]]
 role='interior';box('Ground floor',0,.24,0,10,.12,10,'floor');box('Kitchen floor',7,.24,2,4,.12,6,'tile')
 # Four slabs surround the full stair opening; no ceiling blocks the climb.
 for x,z,w,d in [(-1.075,0,7.85,10),(4.575,0,.85,10),(3.5,-4.5,1.3,1),(3.5,3.8,1.3,2.4)]:box('Upper floor around stair void',x,3.44,z,w,.12,d,'floor')
 for level,mat in [(0,'brick'),(1,'cream')]:
  y=.3+level*3.2
  front=[(-4.7,-.9,0,3.0),DOOR(2.3,1.05)] if level==0 else [(-4.7,-.9,0,3.0),WIN(2.5,1.6)]
  exterior_rect(0,0,10,10,y,3.2,mat,front,[WIN(-3),WIN(.3,1.5)], [WIN(-2),WIN(2)], [DOOR(1.2)] if level==0 else [WIN(-3.8,1)])
  for x,w in [(-3,1.5),(.3,1.5)]:window(x,-5,w,y=y)
  for z in [-2,2]:window(-5,z,axis='z',y=y)
  if level:window(2.5,5,1.6,y=y);window(5,-3.8,1,'z',y=y)
  # Connected two-level chamfered bay, with real floor and window openings.
  role='interior';mesh('Bay floor',[(-4.8,y,5),(-4.8,y,5.6),(-4.1,y,6.2),(-1.5,y,6.2),(-.8,y,5.6),(-.8,y,5)],[(0,1,2,3,4,5)],'floor')
  points=[(-4.8,5),(-4.8,5.6),(-4.1,6.2),(-1.5,6.2),(-.8,5.6),(-.8,5)]
  for (ax,az),(bx,bz) in zip(points,points[1:]):
   # Each bay face is framed glazing above a real low masonry sill.
   length=math.hypot(bx-ax,bz-az);cx=(ax+bx)/2;cz=(az+bz)/2
   role='shell';o=box('Bay low wall',cx,y+.35,cz,length,.7,.15,mat);o.rotation_euler.z=-math.atan2(bz-az,bx-ax)
   o=box('Bay glass',cx,y+1.65,cz,max(.15,length-.14),1.75,.04,'glass');o.rotation_euler.z=-math.atan2(bz-az,bx-ax)
   for px,pz in [(ax,az),(bx,bz)]:box('Bay mullion',px,y+1.7,pz,.12,2.1,.12,'cream')
   if length>1.2:box('Bay center window mullion',cx,y+1.7,cz,.08,1.85,.08,'cream')
   o=box('Bay cream sill',cx,y+.8,cz,length+.12,.12,.25);o.rotation_euler.z=-math.atan2(bz-az,bx-ax)
   o=box('Bay window head',cx,y+2.65,cz,length+.12,.14,.22);o.rotation_euler.z=-math.atan2(bz-az,bx-ax)
  roof('Bay canopy',-2.8,5.6,4.5,1.8,y+2.9,.50,True)
 door('front-entry',2.3,5,width=1.05);door('side-kitchen',5,1.2,axis='z')
 wall('Kitchen front',7,5,4,'x',holes=[WIN(0,2.4)],exterior=True,mat='brick');window(7,5,2.4)
 wall('Kitchen side',9,2,6,'z',holes=[WIN(0)],exterior=True,mat='brick');window(9,2,axis='z')
 wall('Kitchen back',7,-1,4,'x',holes=[WIN(0)],exterior=True,mat='brick');window(7,-1)
 # Upstairs bedrooms and bath open into a two-metre central hall.
 for z in [-1,1]:wall('Upper hallway partition',-1.6,z,6.8,'x',3.5,3.2,[DOOR(-1.5),DOOR(2.1)])
 wall('Upper rear bedroom divider',-1.5,-3,4,'z',3.5);wall('Upper front bath divider',-.5,3,4,'z',3.5)
 for z in [-3,3]:wall('Upper corridor wall',1.8,z,4,'z',3.5)
 for n,x,z in [('bedroom-1',-3.1,1),('bedroom-2',-3.1,-1),('bedroom-3',.5,-1),('bathroom',.5,1)]:door(n,x,z,3.5)
 role='stairs';layout['stairs'].append({'x':3.5,'startZ':-4,'endZ':2.6,'width':1.2,'base':.3,'rise':3.2,'steps':16,'opening':[2.85,-4,4.15,2.6]})
 for i in range(16):box('Interior stair tread',3.5,.3+(i+1)*.2-.05,-4+(i+.5)*6.6/16,1.2,.10,6.6/16+.015,'wood')
 for x in [2.9,4.1]:
  beam('Stair stringer',(x,.25,-4),(x,3.45,2.6),.12,'navy');beam('Stair handrail',(x,1.2,-4),(x,4.4,2.6),.055,'wood')
  for i in range(0,17,4):beam('Stair baluster',(x,.3+i*.2,-4+i*6.6/16),(x,1.2+i*.2,-4+i*6.6/16),.035,'cream')
 role='shell';roof('Main gabled roof',0,0,10.6,10.6,6.75,2.1);roof('Single-storey kitchen roof',7,2,4.5,6.5,3.55,.9,True)
 porch(2.3,5.65,2.6,1.3,3.15,[1.15,3.45]);roof('Entry front gable',2.3,5.65,2.9,1.8,3.2,.9)
 living(-2.7,2.6,.3);dining(-2.5,-2.6,.3);kitchen(6.7,-.35,.3)
 furnished_bed(-3.1,3.2,3.5,'green');furnished_bed(-3.1,-3.1,3.5,'rose');furnished_bed(.1,-3.1,3.5,'blue');bathroom(.65,3,3.5)
 role='roof';box('Brick chimney',3.2,8,-2,.8,1.8,.9,'brick');box('Chimney stone cap',3.2,8.95,-2,1.05,.16,1.15,'cream')

def export(path,low=False):
 # Keep the .blend granular; export static meshes merged by material and role.
 copies=[];pivots={}
 for src in parts:
  if low and (src.get('part') in ['interior','door','stairs'] or any(word in src.name.lower() for word in ['joint','shingle course','baluster','handle','mullion'])):continue
  o=src.copy();o.data=src.data.copy();bpy.context.collection.objects.link(o);o.parent=None
  if src.parent:
   if src.parent not in pivots:
    h=src.parent.copy();bpy.context.collection.objects.link(h);h.matrix_world=src.parent.matrix_world.copy();pivots[src.parent]=h
   o.parent=pivots[src.parent]
  o.matrix_world=src.matrix_world.copy();copies.append(o)
 groups={}
 for o in copies:groups.setdefault((o.parent.name if o.parent else o.get('part'),o.data.materials[0].name),[]).append(o)
 merged=[]
 for key,objs in groups.items():
  bpy.ops.object.select_all(action='DESELECT')
  for o in objs:o.select_set(True)
  bpy.context.view_layer.objects.active=objs[0]
  if len(objs)>1:bpy.ops.object.join()
  o=bpy.context.object;o.name='-'.join(key);merged.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in merged+list(pivots.values()):o.select_set(True)
 bpy.context.view_layer.objects.active=merged[0];bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_extras=True)
 report={'bytes':path.stat().st_size,'meshes':len(merged),'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in merged),'hinges':len(pivots)}
 for o in merged+list(pivots.values()):bpy.data.objects.remove(o,do_unlink=True)
 return report

for name,build in [('family-ranch',ranch),('three-bedroom',family)]:
 if os.environ.get('STB_BUILD_HOME') and os.environ['STB_BUILD_HOME']!=name:continue
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
 M={n:material(n,c) for n,c in PALETTE.items()};parts=[];hinges=[];layout={'id':name,'units':'metres','floors':[.3] if name=='family-ranch' else [.3,3.5],'walls':[],'doors':[],'stairs':[]}
 build();bpy.context.view_layer.update();root=BASE/name;root.mkdir(exist_ok=True)
 # Pack the actual reference, never a render of the existing model.
 ref=bpy.data.images.load(str(REFERENCE.resolve()));ref.pack();ref.use_fake_user=True
 scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene['reference']='../reference.jpg';scene['buildingId']=name
 for r in sorted(set(o.get('part') for o in parts)):
  col=bpy.data.collections.new(r);scene.collection.children.link(col)
  for o in parts:
   if o.get('part')==r:
    for c in list(o.users_collection):c.objects.unlink(o)
    col.objects.link(o)
 report={'referenceSha256':hashlib.sha256(REFERENCE.read_bytes()).hexdigest(),'sourceObjects':len(parts)}
 # Package one export at a time to keep the modeling workspace small.
 with zipfile.ZipFile(root/'exports.zip','w',zipfile.ZIP_DEFLATED,9) as archive:
  for key,suffix,low in [('furnished','',False),('distance','-lod',True)]:
   path=root/(name+suffix+'.glb');report[key]=export(path,low);archive.write(path,path.name);path.unlink()
 (root/'layout.json').write_text(json.dumps(layout,indent=2)+'\n');(root/'report.json').write_text(json.dumps(report,indent=2)+'\n')
 scene.world=bpy.data.worlds.new('Slate studio');scene.world.color=(.14,.17,.22);scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False;scene.view_settings.view_transform='AgX'
 for loc,power,size in [((4,-9,18),4200,12),((-10,-3,12),3000,10),((2,12,14),3500,10)]:
  bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
 bpy.ops.object.camera_add(location=(22,-29,19));camera=bpy.context.object;camera.rotation_euler=(Vector((1,0,2.3 if name=='family-ranch' else 4.0))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=29 if name=='family-ranch' else 28;scene.camera=camera
 scene.render.resolution_x=1000;scene.render.resolution_y=760;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=90;scene.render.filepath=str((root/'preview.jpg').resolve())
 bpy.ops.wm.save_as_mainfile(filepath=str((root/(name+'.blend')).resolve()),compress=True);bpy.ops.render.render(write_still=True);print(name,report)
