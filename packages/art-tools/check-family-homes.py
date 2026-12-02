"""Verify saved Blender files, packaged GLBs and connected room plans for both homes."""
import bpy,json,zipfile,struct,math
from pathlib import Path
from collections import deque
from mathutils import Vector
BASE=Path('art/buildings/family-homes');results=[]

def reachable_rooms(plan,floor):
 y=plan['floors'][floor];step=.2;radius=.3
 walls=[w for w in plan['walls'] if w['y']<=y+.1 and w['y']+w['height']>y+1.8]
 def inside(x,z):
  p=plan['footprint'];inside=False
  for i,a in enumerate(p):
   b=p[i-1]
   if (a[1]>z)!=(b[1]>z) and x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]:inside=not inside
  return inside
 def clear(ix,iz):
  x=ix*step;z=iz*step
  if not inside(x,z):return False
  for wall in walls:
   along=x-wall['x'] if wall['axis']=='x' else z-wall['z'];normal=z-wall['z'] if wall['axis']=='x' else x-wall['x']
   if abs(normal)>.09+radius or abs(along)>wall['length']/2+radius:continue
   if not any(lo+radius<along<hi-radius and bottom<=.01 and top>=1.9 for lo,hi,bottom,top in wall['openings']):return False
  if floor:
   for stair in plan['stairs']:
    if 'opening' not in stair:continue
    a,b,c,d=stair['opening']
    if a-radius<x<c+radius and b-radius<z<d+radius:return False
  return True
 start=(0,4.0) if plan['id']=='family-ranch' else ((2.3,4.2) if floor==0 else (3.5,3.8))
 seed=(round(start[0]/step),round(start[1]/step));assert clear(*seed),(plan['id'],'entry/landing blocked',floor)
 seen={seed};queue=deque([seed])
 while queue:
  a,b=queue.popleft()
  for p in [(a+1,b),(a-1,b),(a,b+1),(a,b-1)]:
   if p not in seen and -60<p[0]<70 and -35<p[1]<45 and clear(*p):seen.add(p);queue.append(p)
 checked=[]
 for room in plan['rooms']:
  if room['floor']!=floor:continue
  a,b,c,d=room['rect'];cx=(a+c)/2;cz=(b+d)/2
  assert any(abs(ix*step-cx)<.8 and abs(iz*step-cz)<.8 for ix,iz in seen),(plan['id'],floor,'unreachable room',room['name'])
  checked.append(room['name'])
 return checked

for name in ['family-ranch','three-bedroom']:
 root=BASE/name;plan=json.loads((root/'layout.json').read_text());report=json.loads((root/'report.json').read_text())
 assert len([r for r in plan['rooms'] if r['name'].startswith('Bedroom')])==3
 bpy.ops.wm.open_mainfile(filepath=str((root/(name+'.blend')).resolve()))
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH'];hinges=[o for o in bpy.context.scene.objects if o.get('doorHinge')]
 assert all(h.children for h in hinges)
 assert all(abs(s-1)<.0001 for o in meshes for s in o.scale)
 assert any(i.packed_file for i in bpy.data.images),'Modeling reference must be retained in the source'
 assert len([o for o in meshes if o.name.startswith('Bed timber base')])==3
 for o in meshes:
  if o.name.startswith('Bay floor'):assert all(p.normal.z>.9 for p in o.data.polygons), 'Bay floor normals must face up'
  if o.name.startswith('Ivory gable infill'):
   center=sum(v.co.y for v in o.data.vertices)/len(o.data.vertices)
   assert all((p.center.y-center)*p.normal.y>0 for p in o.data.polygons), 'Gable normals must face out'
 for door in plan['doors']:
  found=False
  for w in plan['walls']:
   normal=abs(door['z']-w['z']) if door['axis']=='x' else abs(door['x']-w['x']);u=door['x']-w['x'] if door['axis']=='x' else door['z']-w['z']
   if w['axis']==door['axis'] and normal<.01 and abs(w['y']-door['y'])<.01 and any(lo<=u-door['width']/2+.001 and hi>=u+door['width']/2-.001 and bottom==0 and top>=2.3 for lo,hi,bottom,top in w['openings']):found=True
  assert found,(name,'door is not in a matching opening',door['id'])
 exports={}
 with zipfile.ZipFile(root/'exports.zip') as archive:
  assert archive.testzip() is None
  for suffix,key in [('', 'furnished'),('-lod','distance')]:
   data=archive.read(name+suffix+'.glb');magic,version,length=struct.unpack_from('<III',data)
   assert magic==0x46546c67 and version==2 and length==len(data)==report[key]['bytes']
   size=struct.unpack_from('<I',data,12)[0];gltf=json.loads(data[20:20+size]);assert not any('uri' in b for b in gltf.get('buffers',[])+gltf.get('images',[]))
   count=sum(bool(n.get('extras',{}).get('doorHinge')) for n in gltf['nodes']);assert count==report[key]['hinges']
   exports[key]={'validGlb':True,'triangles':report[key]['triangles'],'meshes':len(gltf['meshes']),'hinges':count}
 assert exports['distance']['triangles']<exports['furnished']['triangles']*.65
 rooms=[reachable_rooms(plan,floor) for floor in range(len(plan['floors']))]
 if name=='three-bedroom':
  stair=next(s for s in plan['stairs'] if 'opening' in s);assert stair['base']+stair['rise']==plan['floors'][1];assert stair['rise']/stair['steps']<=.21
  bpy.context.view_layer.update();graph=bpy.context.evaluated_depsgraph_get()
  for i in range(stair['steps']):
   z=stair['startZ']+(i+.5)*(stair['endZ']-stair['startZ'])/stair['steps'];y=stair['base']+(i+1)*stair['rise']/stair['steps']
   hit=bpy.context.scene.ray_cast(graph,Vector((stair['x'],-z,y+.02)),Vector((0,0,1)),distance=1.9)
   assert not hit[0], ('Stair headroom blocked',i,hit[4].name if hit[0] else '')
 results.append({'id':name,'sourceReopened':True,'unitScale':True,'threeBedrooms':True,'doorsMatchOpenings':True,'connectedRoomPlans':rooms,'exports':exports})
(BASE/'validation.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results))
