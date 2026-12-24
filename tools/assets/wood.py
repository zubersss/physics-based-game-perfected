import bpy,os,sys,math,numpy as np
name=sys.argv[1]; RAW=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','raw')
bpy.ops.wm.open_mainfile(filepath=f'{RAW}/polyhaven/{name}/{name}.blend')
keep=[]
gn=bpy.data.objects[name+'_geometry_nodes']
if name=='jacaranda_tree': src=[bpy.data.objects['jacaranda_tree_trunk_LOD1'],gn]
elif name=='tree_small_02': src=[bpy.data.objects['tree_small_02_trunk'],None]
else: src=[gn]
sc=bpy.context.scene
objs=[]
for s in src:
    if s is None:
        ng=[m for m in gn.modifiers if m.type=='NODES'][0].node_group
        for n in list(ng.nodes):
            if n.bl_idname=='GeometryNodeCollectionInfo':
                for l in list(n.outputs[0].links): ng.links.remove(l)
        bpy.context.view_layer.update()
        e=gn.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me=bpy.data.meshes.new_from_object(e)
        import bmesh
        bm=bmesh.new(); bm.from_mesh(me)
        idx=[i for i,m in enumerate(me.materials) if m and m.name=='tree_small_02_branches'][0]
        bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=idx],context='FACES'); bm.to_mesh(me)
    else: me=s.data.copy()
    o=bpy.data.objects.new('wood%d'%len(objs),me); sc.collection.objects.link(o); objs.append(o)
for o in list(bpy.data.objects):
    if o not in objs: bpy.data.objects.remove(o)
bpy.ops.file.make_paths_absolute()
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=f'{RAW}/wood/{name}_wood.blend')
for o in objs: print(o.name,len(o.data.vertices),len(o.data.polygons),[round(x,2) for x in o.dimensions])
w=bpy.data.worlds.new('w'); w.use_nodes=True; sc.world=w
w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.8,.9,1)
L=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); L.data.energy=3; L.rotation_euler=(1,0,.7); sc.collection.objects.link(L)
C=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(C); sc.camera=C
pts=np.concatenate([np.array([o.matrix_world@v.co for v in list(o.data.vertices)[::7]]) for o in objs]); h=pts[:,2].max(); 
C.data.type='ORTHO'; C.data.ortho_scale=max(h*1.05,np.ptp(pts[:,0]),np.ptp(pts[:,1])); mid=(pts.max(0)+pts.min(0))/2
sc.render.engine='CYCLES'; sc.cycles.samples=6; sc.cycles.use_denoising=False; sc.cycles.max_bounces=1
sc.render.resolution_x=sc.render.resolution_y=420; sc.render.threads_mode='FIXED'; sc.render.threads=2
for k in range(4):
    a=k*math.pi/2+.3; C.location=(mid[0]+math.sin(a)*60,mid[1]-math.cos(a)*60,h*.5); C.rotation_euler=(math.pi/2,0,a); C.data.clip_end=200
    sc.render.filepath=f'{RAW}/wood/{name}_{k}.png'; bpy.ops.render.render(write_still=True)
