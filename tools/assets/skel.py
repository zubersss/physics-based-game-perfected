# Bare wood (saved as .blend) + leaf placements (npz) of one tree scan.
import bpy,os,sys,numpy as np
name=sys.argv[1]; RAW=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','raw')
bpy.ops.wm.open_mainfile(filepath=f'{RAW}/polyhaven/{name}/{name}.blend')
gn=bpy.data.objects[name+'_geometry_nodes']
def bypass(ng):
    for n in list(ng.nodes):
        if n.bl_idname=='GeometryNodeRealizeInstances' and n.inputs[0].links and n.outputs[0].links:
            src=n.inputs[0].links[0].from_socket
            for l in list(n.outputs[0].links): ng.links.new(src,l.to_socket)
            ng.nodes.remove(n)
for m in gn.modifiers:
    if m.type=='NODES': bypass(m.node_group)
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
inv=gn.matrix_world.inverted(); inst={}
for i in dg.object_instances:
    if i.is_instance and i.parent and i.parent.original==gn:
        nm=i.object.original.name if i.object.original else i.object.name
        if i.object.type=='MESH': inst.setdefault(nm+':'+i.object.data.name,[]).append(np.array(inv@i.matrix_world))
for k,v in inst.items(): print(k,len(v))
np.savez(f'{RAW}/wood/{name}_inst.npz',**{k.replace('/','_'):np.array(v) for k,v in inst.items()})
e=gn.evaluated_get(dg)
try:
    me=e.to_mesh(); print('own mesh',len(me.vertices),len(me.polygons),[m.name for m in me.materials])
except Exception as x: print(x)
