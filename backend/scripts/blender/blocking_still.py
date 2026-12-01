# blocking_still.py — Render still 3D blocking (RGB + optional depth) via Blender headless.
# Usage: blender -b -P blocking_still.py -- <config.json>
import json
import math
import os
import sys
import bpy
from mathutils import Vector

argv = sys.argv
cfg_path = argv[argv.index("--") + 1]
with open(cfg_path, "r", encoding="utf-8") as f:
    cfg = json.load(f)

out_rgb = os.path.abspath(cfg["output_rgb"])
out_depth = os.path.abspath(cfg["output_depth"]) if cfg.get("output_depth") else None
res_x = int(cfg.get("width", 576))
res_y = int(cfg.get("height", 1024))
lens_mm = float(cfg.get("lens_mm", 35))
pose = cfg.get("pose", "standing")
distance_m = float(cfg.get("distance_m", 0.85))
yaw_deg = float(cfg.get("yaw_deg", 15))
cam_angle = cfg.get("camera_angle", "eye-level")
samples = int(cfg.get("samples", 16))
colors = cfg.get("colors", [[0.60, 0.42, 0.25], [0.20, 0.25, 0.16]])

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def make_mat(rgb, rough=0.6):
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb[:3], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    return m


def add_box(x0, y0, z0, x1, y1, z1, mat):
    bpy.ops.mesh.primitive_cube_add(location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.object
    o.scale = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    o.data.materials.append(mat)
    return o


def add_sphere(x, y, z, r, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z))
    o = bpy.context.object
    o.scale = scale
    o.data.materials.append(mat)
    return o


skin = make_mat((0.55, 0.36, 0.24))
hair = make_mat((0.02, 0.02, 0.02))
dark = make_mat((0.05, 0.05, 0.06))

# Floor & back wall
add_box(-3, -0.6, -0.02, 3, 3, 0, make_mat((0.35, 0.33, 0.30), 0.2))
add_box(-3, -0.47, 0, 3, -0.45, 2.5, make_mat((0.85, 0.85, 0.82)))


def add_person(x, y, yaw, shirt_rgb, sitting):
    bpy.ops.object.empty_add(location=(0, 0, 0))
    root = bpy.context.object
    before = set(bpy.data.objects)
    mat_shirt = make_mat(shirt_rgb, 0.8)
    if sitting:
        for dx in (-0.12, 0.12):
            add_box(dx - 0.08, -0.15, 0.47, dx + 0.08, 0.32, 0.62, dark)
            add_box(dx - 0.07, 0.24, 0, dx + 0.07, 0.36, 0.55, dark)
        add_box(-0.21, -0.22, 0.55, 0.21, 0.02, 1.12, mat_shirt)
        kz, ky = 1.31, -0.08
    else:
        for dx in (-0.1, 0.1):
            add_box(dx - 0.07, -0.08, 0, dx + 0.07, 0.08, 0.9, dark)
        add_box(-0.21, -0.12, 0.9, 0.21, 0.12, 1.48, mat_shirt)
        kz, ky = 1.67, 0.0
    add_sphere(0, ky, kz, 0.115, skin, (0.9, 1, 1.15))
    add_sphere(0, ky + 0.12, kz - 0.01, 0.025, skin)
    add_sphere(0, ky - 0.03, kz + 0.07, 0.12, hair, (0.95, 0.95, 0.6))
    for o in set(bpy.data.objects) - before - {root}:
        o.parent = root
    root.rotation_euler = (0, 0, math.radians(yaw))
    root.location = (x, y, 0)


c1 = colors[0] if len(colors) > 0 else [0.60, 0.42, 0.25]
c2 = colors[1] if len(colors) > 1 else [0.20, 0.25, 0.16]

if pose == "sitting":
    add_box(-1.6, -0.35, 0.42, 1.6, 0.05, 0.47, make_mat((0.12, 0.12, 0.12), 0.35))
    add_person(distance_m / 2, 0, yaw_deg, c1, True)
    add_person(-distance_m / 2, 0, -yaw_deg, c2, True)
    cam_pos, look_at = [0.0, 2.6, 1.2], [0.0, -0.1, 0.85]
elif pose == "facing":
    add_person(distance_m / 2, 0.7, 90, c1, False)
    add_person(-distance_m / 2, 0.7, -90, c2, False)
    cam_pos, look_at = [0.0, 3.2, 1.45], [0.0, 0.7, 1.15]
else:
    add_person(distance_m / 2, 0.6, yaw_deg, c1, False)
    add_person(-distance_m / 2, 0.6, -yaw_deg, c2, False)
    cam_pos, look_at = [0.0, 3.1, 1.45], [0.0, 0.6, 1.15]

if cam_angle == "low-angle":
    cam_pos[2] = max(0.35, cam_pos[2] - 0.65)
elif cam_angle == "high-angle":
    cam_pos[2] = cam_pos[2] + 0.85

bpy.ops.object.light_add(type="AREA", location=(0, 1.5, 2.6))
bpy.context.object.data.energy = 300
bpy.context.object.data.size = 3

sc.world = bpy.data.worlds.new("w")
sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

bpy.ops.object.camera_add(location=tuple(cam_pos))
cam = bpy.context.object
cam.rotation_euler = (Vector(look_at) - Vector(cam_pos)).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = lens_mm
cam.data.sensor_fit = "VERTICAL"
cam.data.sensor_height = 36
sc.camera = cam

sc.render.engine = "CYCLES"
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.render.resolution_x = res_x
sc.render.resolution_y = res_y
sc.render.filepath = out_rgb

if out_depth:
    sc.view_layers[0].use_pass_z = True
    sc.use_nodes = True
    tree = sc.node_tree
    rl = tree.nodes.get("Render Layers")
    norm = tree.nodes.new("CompositorNodeNormalize")
    inv = tree.nodes.new("CompositorNodeInvert")
    fo = tree.nodes.new("CompositorNodeOutputFile")
    fo.base_path = os.path.dirname(out_depth)
    fo.file_slots[0].path = os.path.splitext(os.path.basename(out_depth))[0] + "_"
    tree.links.new(rl.outputs["Depth"], norm.inputs[0])
    tree.links.new(norm.outputs[0], inv.inputs[1])
    tree.links.new(inv.outputs[0], fo.inputs[0])

os.makedirs(os.path.dirname(out_rgb), exist_ok=True)
bpy.ops.render.render(write_still=True)
print("BLENDER_STILL_OK", out_rgb)
