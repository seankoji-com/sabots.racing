"""Run Blender -b --factory-startup -P art/sailor/harbour.py from the repo root.
Pose the rig from sailor.glb, then bake the atlas and normals for the scenery shader.
"""
import base64
import json
import struct
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector, Matrix

bpy.ops.import_scene.gltf(filepath=str(Path("public/sailor.glb").resolve()))
rig = next(o for o in bpy.context.selected_objects if o.type == 'ARMATURE')
source = next(o for o in bpy.context.selected_objects if o.type == 'MESH')
bones = rig.pose.bones
image = bpy.data.images['sailor_kit']
pixels = np.array(image.pixels[:]).reshape((1024, 1024, 4))
update = bpy.context.view_layer.update


def aim(start, end, direction):
    joint = bones[start]
    turn = (bones[end].head-joint.head).rotation_difference(Vector(direction))
    m = joint.matrix.copy()
    joint.matrix = Matrix.LocRotScale(m.translation, turn @ m.to_quaternion(), m.to_scale())
    update()


def figure(pose):
    fishing = pose == 'angler'
    for b in bones:
        b.matrix_basis.identity()
    update()
    for side, s in [('l', 1), ('r', -1)]:
        def arm(upper, fore, palm):
            aim('upper_arm_'+side, 'forearm_'+side, upper)
            aim('forearm_'+side, 'hand_'+side, fore)
            aim('hand_'+side, 'fingers_'+side, palm)
        if fishing:
            arm((s*.035, -.093, -.17), (-s*.135, -.158, -.027+s*.043), (-s*.04, -.076, .012))
        elif s == 1 or pose == 'cheer':
            arm((s*.12, -.05, .15), (s*.04, -.065, .2), (s*.01, -.04, .09))
        else:
            arm((-.066, -.055, -.18), (.11, -.16, .09), (.01, -.05, .064))
        aim('thigh_'+side, 'shin_'+side, (s*.048, -.075+s*.04, -.31))
        aim('shin_'+side, 'foot_'+side, (s*.015, .066, -.34))
    bones['head'].rotation_mode = 'XYZ'
    bones['head'].rotation_euler.x = .08 if fishing else -.12
    update()
    obj = source.copy()
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new('Scenery silhouette', 'DECIMATE')
    mod.ratio = .16
    update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    floor = min(v.co.z for v in mesh.vertices)
    verts = {}
    faces = bytearray()
    # glTF +Y up, faces +Z. Millimetres, signed normals, sRGB and kit id.
    for tri in mesh.loop_triangles:
        for j in tri.loops:
            v = mesh.vertices[mesh.loops[j].vertex_index]
            x,y,z = v.co
            nx,ny,nz = v.normal
            u,w = mesh.uv_layers.active.data[j].uv
            rgb = pixels[int(w*1024)%1024, int(u*1024)%1024]
            tint = round(rgb[3]*255)
            col = [min(255,round(255*c**(1/2.2))) for c in rgb[:3]]
            key = struct.pack('<3h3b4B2H', round(1170*x), round(1190*(z-floor)), round(-1170*y),
                              round(nx*127),round(nz*127),round(-ny*127),*col,tint,round(u*65535),round(w*65535))
            faces.extend(struct.pack('<H', verts.setdefault(key,len(verts))))
    encoded = struct.pack('<H',len(verts))+b''.join(verts)+faces
    print(pose,len(verts),len(faces)//6, 'hands', [tuple(round(v*1.18,3) for v in bones['fingers_'+s].head) for s in 'lr'])
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    return base64.b64encode(encoded).decode()


models = {name: figure(name) for name in ('wave','cheer','angler')}
Path('src/render/environment/people.json').write_text(json.dumps(models,indent=2)+'\n')
