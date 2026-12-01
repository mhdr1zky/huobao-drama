# blocking_sequence.py — Render frame-by-frame checkpoint sequence via Blender headless.
# Uses scene.render.use_overwrite = False so already-rendered frames are skipped on resume.
# Usage: blender -b -P blocking_sequence.py -- <config.json>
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

out_dir = os.path.abspath(cfg["output_dir"])
os.makedirs(out_dir, exist_ok=True)

res_x = int(cfg.get("width", 576))
res_y = int(cfg.get("height", 1024))
fps = int(cfg.get("fps", 24))
duration_sec = float(cfg.get("duration_sec", 4.0))
total_frames = max(2, int(round(fps * duration_sec)))
lens_mm = float(cfg.get("lens_mm", 35))
pose = cfg.get("pose", "standing")
distance_m = float(cfg.get("distance_m", 0.85))
cam_move_z = float(cfg.get("cam_dolly_y", -0.4))
samples = int(cfg.get("samples", 8))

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
    return root


sitting = pose == "sitting"
if sitting:
    add_box(-1.6, -0.35, 0.42, 1.6, 0.05, 0.47, make_mat((0.12, 0.12, 0.12), 0.35))
p1 = add_person(distance_m / 2, 0 if sitting else 0.6, 15, [0.60, 0.42, 0.25], sitting)
p2 = add_person(-distance_m / 2, 0 if sitting else 0.6, -15, [0.20, 0.25, 0.16], sitting)

bpy.ops.object.light_add(type="AREA", location=(0, 1.5, 2.6))
bpy.context.object.data.energy = 300
bpy.context.object.data.size = 3
sc.world = bpy.data.worlds.new("w")
sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

start_cam = (0.0, 2.8, 1.2 if sitting else 1.45)
end_cam = (0.0, 2.8 + cam_move_z, 1.2 if sitting else 1.45)
look_at = Vector((0.0, -0.1 if sitting else 0.6, 0.85 if sitting else 1.15))

bpy.ops.object.camera_add(location=start_cam)
cam = bpy.context.object
cam.data.lens = lens_mm
cam.data.sensor_fit = "VERTICAL"
cam.data.sensor_height = 36
sc.camera = cam

cam.location = start_cam
cam.rotation_euler = (look_at - Vector(start_cam)).to_track_quat("-Z", "Y").to_euler()
cam.keyframe_insert(data_path="location", frame=1)
cam.keyframe_insert(data_path="rotation_euler", frame=1)

cam.location = end_cam
cam.rotation_euler = (look_at - Vector(end_cam)).to_track_quat("-Z", "Y").to_euler()
cam.keyframe_insert(data_path="location", frame=total_frames)
cam.keyframe_insert(data_path="rotation_euler", frame=total_frames)

sc.frame_start = 1
sc.frame_end = total_frames
sc.render.fps = fps
sc.render.engine = "CYCLES"
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.render.resolution_x = res_x
sc.render.resolution_y = res_y
sc.render.image_settings.file_format = "PNG"
sc.render.use_overwrite = False
sc.render.filepath = os.path.join(out_dir, "frame_####.png")

bpy.ops.render.render(animation=True)
print("BLENDER_SEQUENCE_OK", out_dir, total_frames)
