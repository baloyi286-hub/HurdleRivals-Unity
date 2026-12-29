import bpy, os
from mathutils import Vector
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]/'web'/'public'
def look(obj,point):obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
for name in ['John','Mary','Kai','Nova','Riley','Jules','Mika','Sam']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'models'/f'{name}.glb'))
    for o in bpy.context.scene.objects:
        if o.animation_data:
            o.animation_data.action=None
            for t in o.animation_data.nla_tracks:t.mute=True
    scene.frame_set(1)
    bpy.ops.object.camera_add(location=(.27,-4,1.64))
    cam=bpy.context.object;look(cam,(0,0,1.46));cam.data.type='ORTHO';cam.data.ortho_scale=.85;scene.camera=cam
    def light(loc,power,size,color):
      bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=color;look(o,(0,0,1.45))
    light((-2,-3,4),210,3,(1,.91,.81));light((3,-2,2),100,3,(.87,.93,1));light((0,2,3),220,2,(1,.88,.72))
    scene.world=bpy.data.worlds.new('Portrait world');scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.18,.21,.26,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.75
    scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False
    scene.render.resolution_x=160;scene.render.resolution_y=160;scene.render.resolution_percentage=100
    scene.render.film_transparent=True;scene.view_settings.view_transform='AgX'
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
    (ROOT/'portraits').mkdir(exist_ok=True);scene.render.filepath=str(ROOT/'portraits'/f'{name.lower()}.png')
    bpy.ops.render.render(write_still=True)
    print('PORTRAIT',name,flush=True)
