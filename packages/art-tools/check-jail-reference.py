"""Reopen and validate the reference-built Blender source and both GLB exports."""
import bpy,json,struct
from pathlib import Path
from mathutils import Vector
root=Path('art/buildings/jail-reference')
bpy.ops.wm.open_mainfile(filepath=str((root/'jail-compound.blend').resolve()))
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
hinges=[o for o in bpy.context.scene.objects if o.get('doorHinge')]
assert len(hinges)==11, len(hinges)
assert all(h.children for h in hinges), 'Every pivot must retain its door pieces'
assert all(max(abs(s-1) for s in o.scale)<.00001 for o in meshes), 'Geometry must have applied unit scale'
assert bpy.data.images.get('APPROVED JAIL ENTRANCE REFERENCE').packed_file, 'Source reference must be packed'
assert len([c for c in bpy.data.collections if c.name.startswith('tower-')])==4
assert len([o for o in meshes if o.name.startswith('Cyan lookout glazing')])==4
roof=[o for o in meshes if o.get('module')=='architecture' and o.get('part')=='roof']
def bounds(o):
 v=[o.matrix_world@Vector(c) for c in o.bound_box]
 return [min(p[i] for p in v) for i in range(3)],[max(p[i] for p in v) for i in range(3)]
# Game courtyard point (0,0,8) maps to Blender (0,-8,0).
assert not any((lambda a,b:a[0]<0<b[0] and a[1]<-8<b[1])(*bounds(o)) for o in roof), 'Courtyard must remain open to sky'
for o in meshes:
 if o.get('module')!='fencing':continue
 a,b=bounds(o)
 if a[1]<-16.9 and b[1]>-17.1:
  assert not (a[0]<1.899 and b[0]>-1.899), ('Fence must leave the vehicle opening clear',o.name,a,b)
exports={}
for name,hinge_count in [('jail-building.glb',6),('jail-compound.glb',11)]:
 raw=(root/name).read_bytes();magic,version,length=struct.unpack_from('<III',raw)
 assert magic==0x46546c67 and version==2 and length==len(raw)
 size,kind=struct.unpack_from('<II',raw,12);assert kind==0x4e4f534a
 data=json.loads(raw[20:20+size]);assert not any('uri' in v for v in data.get('buffers',[])+data.get('images',[]))
 count=sum(bool(n.get('extras',{}).get('doorHinge')) for n in data['nodes']);assert count==hinge_count,(name,count)
 exports[name]={'validSelfContainedGlb':True,'hinges':count,'meshCount':len(data['meshes']),'bytes':len(raw)}
report={'sourceReopened':True,'unitScaleMeshes':len(meshes),'hinges':len(hinges),'fourTowers':True,'openCourtyard':True,'clearVehicleOpening':True,'referencePacked':True,'exports':exports}
(root/'validation.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
