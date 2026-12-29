"""내보내기 전 원본 곡면에 게임의 눈동자를 붙여 작업용 또는 최종 사진을 찍는다."""
from math import cos, radians, sin
from pathlib import Path
import bpy
from mathutils import Vector


def render(root,args):
    scene = bpy.context.scene
    mode = args[0]
    test = mode.startswith('test')
    angle = float(args[1]) if len(args)>1 else 0
    full = mode in ['back','full','testfull']
    for o in list(scene.objects):
        if o.type!='MESH':
            continue
        if o.name not in ['Jacket','Trim','Skirt','Legs','Bow','Sleeve','Lace','Embroidery']:
            o.scale = (1.375,)*3
            o.location = (0,-.072,2.21)
            if not full:
                o.rotation_euler.y = radians(-7)
                o.rotation_euler.z = radians(6)
        mat = o.data.materials[0]
        tree = mat.node_tree
        shader = tree.nodes.get('Principled BSDF')
        shade = tree.nodes.new('ShaderNodeVertexColor')
        shade.layer_name = 'Tone'
        color = shade.outputs['Color']
        if o.name=='Eyes':
            tex = tree.nodes.new('ShaderNodeTexImage')
            tex.image = bpy.data.images.load(str(Path(__file__).with_name('iris.png')))
            tex.extension = 'EXTEND'
            mul = tree.nodes.new('ShaderNodeMixRGB')
            mul.blend_type='MULTIPLY'
            mul.inputs[0].default_value=1
            tree.links.new(color,mul.inputs[1])
            tree.links.new(tex.outputs[0],mul.inputs[2])
            color = mul.outputs[0]
            emission = tree.nodes.new('ShaderNodeEmission')
            tree.links.new(color,emission.inputs[0])
            tree.links.new(emission.outputs[0],tree.nodes.get('Material Output').inputs['Surface'])
        tree.links.new(color,shader.inputs['Base Color'])
        tree.links.new(color,shader.inputs['Emission Color'])
        shader.inputs['Emission Strength'].default_value=.36 if o.name=='Face' else .215 if o.name in ['Legs','Lace','Sleeve'] else .14
        if o.name in ['Face','Lids','Hair']:
            shader.inputs['Specular IOR Level'].default_value=.22
        if o.name=='Hair':
            uv = tree.nodes.new('ShaderNodeTexCoord')
            wave = tree.nodes.new('ShaderNodeTexWave')
            wave.inputs['Scale'].default_value=19
            wave.inputs['Distortion'].default_value=1.25
            wave.inputs['Detail Scale'].default_value=.4
            tree.links.new(uv.outputs['UV'],wave.inputs['Vector'])
            tint = tree.nodes.new('ShaderNodeMixRGB')
            tint.blend_type='MULTIPLY'
            tint.inputs[0].default_value=.24
            tree.links.new(color,tint.inputs[1])
            tree.links.new(wave.outputs['Color'],tint.inputs[2])
            tree.links.new(tint.outputs[0],shader.inputs['Base Color'])
    arm = bpy.data.objects['Arm']
    arm.location=(.462,0,1.07)
    arm.rotation_euler.y=-.403
    arm.rotation_euler.x=.032
    sleeve = bpy.data.objects['Sleeve']
    mirror = sleeve.copy()
    scene.collection.objects.link(mirror)
    mirror.parent=None
    mirror.modifiers.clear()
    mirror.location=(-.462,0,1.07)
    mirror.scale.x=-1
    mirror.rotation_euler.y=.403
    mirror.rotation_euler.x=.032
    scene.world = bpy.data.worlds.new('빛')
    scene.world.color=(.54,.51,.53)
    scene.render.engine='CYCLES'
    scene.cycles.samples=3 if test else 4
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=2
    scene.cycles.use_adaptive_sampling=True
    scene.render.film_transparent=False
    scene.render.resolution_percentage=100
    scene.render.resolution_x,scene.render.resolution_y = ((480,720) if full else (576,544)) if test else ((688,1032) if full else (822,778))
    scene.view_settings.view_transform='Standard'
    scene.view_settings.look='None'
    scene.view_settings.exposure=-.35
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    for p,power,size,hue in [((0,-4,-2),67,5,(1,.92,.87)),((1,4,-1),82,4,(1,.93,.88)),((-3,-4,6),330,4,(1,.86,.76)),((4,-2,3),180,3,(1,.91,.94)),((1,2,5),460,3,(1,.76,.61))]:
        bpy.ops.object.light_add(type='AREA',location=p)
        light = bpy.context.object
        light.data.energy=power
        light.data.shape='DISK'
        light.data.size=size
        light.data.color=hue
        light.rotation_euler=(Vector((0,0,1.4))-light.location).to_track_quat('-Z','Y').to_euler()
    a=radians(angle)
    # 종이 배경을 바닥에 둥글게 이어 그림자를 받는다.
    points = [(-12,-2.875),(2,-2.875)]
    points += [(2+2*sin(radians(i)),-.875-2*cos(radians(i))) for i in range(5,91,5)]
    points += [(4,14)]
    data = bpy.data.meshes.new('스튜디오')
    data.from_pydata([(x,y,z) for y,z in points for x in (-15,15)],[],
                      [(j,j+1,j+3,j+2) for j in range(0,2*len(points)-2,2)])
    paper = bpy.data.objects.new('배경',data)
    scene.collection.objects.link(paper)
    paper.rotation_euler.z=a
    mat=bpy.data.materials.new('살구색 종이')
    mat.use_nodes=True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(.62,.49,.47,1)
    bsdf.inputs['Emission Color'].default_value=(1,.855,.825,1)
    bsdf.inputs['Emission Strength'].default_value=.45
    paper.data.materials.append(mat)
    focus = Vector((0,0,.345 if full else 2.365))
    bpy.ops.object.camera_add(location=focus+Vector((10*sin(a),-10*cos(a),.37 if full else .1)))
    camera=scene.camera=bpy.context.object
    camera.data.type='ORTHO'
    camera.data.ortho_scale=7.1 if full else 3.19
    camera.rotation_euler=(focus-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(root/'renders'/f'beauty-{mode}.png')
    bpy.ops.render.render(write_still=True)
