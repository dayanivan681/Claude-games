# Blender (bpy) script: renders the 3D clay gremlin head used for the app icon.
# Run: python tools/icon_gremlin.py <out.png>   (needs the `bpy` module, Blender 4.2+)
import sys, math, bpy

out = sys.argv[-1] if sys.argv[-1].endswith('.png') else 'gremlin_head.png'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, rgb, rough=0.45, emit=0.0, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (0.4, 0.2, 0.1)
    if emit: b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    return m

def smooth(o, lv=2):
    mod = o.modifiers.new('sub', 'SUBSURF'); mod.levels = lv; mod.render_levels = lv
    for p in o.data.polygons: p.use_smooth = True

def sphere(name, loc, scale, m, seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, location=loc)
    o = bpy.context.object; o.name = name; o.scale = scale; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o

skin = mat('skin', (0.18, 0.62, 0.14), 0.5, sss=0.08)
inner = mat('inner', (0.95, 0.42, 0.55), 0.5)
white = mat('eye', (1.0, 0.96, 0.7), 0.25)
red = mat('pupil', (0.85, 0.03, 0.08), 0.3)
dark = mat('dark', (0.02, 0.01, 0.04), 0.6)
mouth = mat('mouth', (0.3, 0.02, 0.06), 0.6)
tooth = mat('tooth', (1, 1, 0.95), 0.3)
spark = mat('spark', (1, 1, 1), 0.2, emit=3)

head = sphere('head', (0, 0, 0), (1.0, 0.9, 0.92), skin, 48)
# leaf-shaped ears: flattened cones pointing out and up
for sd in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.42, radius2=0.0, depth=1.7, location=(sd * 1.15, 0.05, 0.62))
    e = bpy.context.object; e.scale = (1, 0.32, 1); e.rotation_euler = (0, sd * math.radians(-48), 0); e.data.materials.append(skin); smooth(e, 2)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.3, radius2=0.0, depth=1.25, location=(sd * 1.18, -0.1, 0.64))
    i = bpy.context.object; i.scale = (1, 0.18, 1); i.rotation_euler = (0, sd * math.radians(-48), 0); i.data.materials.append(inner); smooth(i, 2)
    sphere('eye', (sd * 0.38, -0.72, 0.18), (0.3, 0.2, 0.33), white)
    sphere('pupil', (sd * 0.4, -0.88, 0.14), (0.15, 0.08, 0.19), red)
    sphere('hl', (sd * 0.33 - 0.06, -0.94, 0.27), (0.05, 0.03, 0.05), spark, 16)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.05, depth=0.42, location=(sd * 0.38, -0.8, 0.6))
    br = bpy.context.object; br.rotation_euler = (0, math.radians(90) + sd * math.radians(-22), 0); br.data.materials.append(dark); smooth(br, 1)
# grin with two fangs
m = sphere('mouth', (0, -0.8, -0.32), (0.45, 0.12, 0.16), mouth)
for sd in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.07, depth=0.18, location=(sd * 0.2, -0.9, -0.24))
    t = bpy.context.object; t.rotation_euler = (math.radians(180), 0, 0); t.data.materials.append(tooth)

cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 4.1
cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -10, 1.6); cam.rotation_euler = (math.radians(81), 0, 0)
def light(name, kind, loc, energy, size=3, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color
    if kind == 'AREA': l.size = size
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = loc
    c = o.constraints.new('TRACK_TO'); c.target = head; c.track_axis = 'TRACK_NEGATIVE_Z'
light('key', 'AREA', (-4, -6, 5), 900, 4, (1, 0.95, 0.85))
light('fill', 'AREA', (5, -5, 1), 250, 4, (0.6, 0.7, 1))
light('rim', 'AREA', (0, 5, 4), 700, 3, (0.7, 1, 0.6))
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.06, 0.15, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48
try: sc.cycles.use_denoising = True
except Exception: pass
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 1024
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('rendered', out)
