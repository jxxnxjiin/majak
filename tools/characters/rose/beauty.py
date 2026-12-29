"""게임에 내보낸 메시를 같은 색으로 조명해 촬영한다."""
import bpy
from math import radians, sin, cos
from mathutils import Vector as V

def render(root,eye_level,args):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    final = 'beauty' in args
    if final:
        args.remove('beauty')
    scene.cycles.samples = 6 if final else 3
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (.58,.5,.53)
    scene.use_nodes = False
    scene.render.use_compositing = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.film_transparent = True
    for ob in list(scene.objects):
        if ob.type!='MESH':
            continue
        if ob.name in ['Face','Lids','Eyes','Hair','Fall','Lock','Bows','Crown','Band']:
            ob.location.z += eye_level
            ob.location.y -= .095
        tree = ob.active_material.node_tree
        shader = tree.nodes.get('Principled BSDF')
        color = tree.nodes.new('ShaderNodeVertexColor')
        color.layer_name = 'Tone'
        socket = color.outputs[0]
        if ob.name=='Eyes':
            m = tree.nodes.new('ShaderNodeMixRGB')
            m.blend_type = 'MULTIPLY'
            m.inputs[0].default_value = 1
            tree.links.new(socket,m.inputs[1])
            tree.links.new(tree.nodes.get('Image Texture').outputs[0],m.inputs[2])
            socket = m.outputs[0]
            shader.inputs['Emission Strength'].default_value = .46
        else:
            shader.inputs['Emission Strength'].default_value = .224 if ob.name=='Face' else .081
        tree.links.new(socket,shader.inputs['Base Color'])
        tree.links.new(socket,shader.inputs['Emission Color'])
    arm = bpy.data.objects['Sleeve']
    arm.modifiers.clear()
    arm.parent = None
    other = arm.copy()
    scene.collection.objects.link(other)
    for s,ob in [(-1,other),(1,arm)]:
        ob.location = (s*.61,0,1.352)
        ob.scale.x = s
        ob.rotation_euler = (.034,.291*s,3.14159)
        ob.rotation_euler.rotate_axis('Z',.76*s)
    reverse = 'back' in args
    for p,power,size,tint in [((-3,-4,6),156,4,(1,.88,.79)),((4,-3,3),128,4,(.8,.88,1)),((2,2,5),180,4,(1,.85,.71)), ((-1,-4,-1.8),218,5,(1,.854,.86))]:
        if reverse:
            p = (p[0],-p[1],p[2])
        bpy.ops.object.light_add(type='AREA',location=p)
        ob = bpy.context.object
        ob.data.energy,ob.data.size,ob.data.color = power,size,tint
        ob.rotation_euler = (V((0,0,1.2))-ob.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    for arg in args:
        full = arg in ('full','back')
        angle = radians({'face':12 if final else 0,'side':78,'three':32,'full':0,'back':173}[arg])
        target = V((0,0,-.39 if full else 2.166))
        cam.location = target+V((10*sin(angle),-10*cos(angle),.53))
        cam.rotation_euler = (target-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.ortho_scale = 7.97 if full else 3.15
        scene.render.resolution_x,scene.render.resolution_y = (440,740) if full else (640,548)
        directory = root/'renders'/'.work'
        directory.mkdir(exist_ok=True)
        if final:
            scene.render.resolution_x,scene.render.resolution_y = (692,1140) if full else (1080,918)
        scene.render.filepath = str(directory/f'{arg}.png')
        bpy.ops.render.render(write_still=True)
