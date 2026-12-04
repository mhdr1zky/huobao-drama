from colorsys import hsv_to_rgb
from math import cos, radians, sin


def arrange_scene(cfg, add_person, add_box, make_mat):
    actors = cfg.get("actors")
    pose = cfg.get("pose", "standing")
    distance = float(cfg.get("distance_m", 0.85))
    yaw = float(cfg.get("yaw_deg", 15))
    colors = cfg.get("colors", [])
    first = colors[0] if colors else (0.60, 0.42, 0.25)
    second = colors[1] if len(colors) > 1 else (0.20, 0.25, 0.16)

    if actors:
        for actor in actors:
            hue = (actor["character_id"] * 0.61803398875) % 1
            add_person(actor["x_m"], actor["y_m"], actor["yaw_deg"],
                       actor.get("color") or hsv_to_rgb(hue, 0.56, 0.62), actor["pose"] == "sitting")
        xs = [actor["x_m"] for actor in actors]
        ys = [actor["y_m"] for actor in actors]
        x = (min(xs) + max(xs)) / 2
        y = (min(ys) + max(ys)) / 2
        seated = all(actor["pose"] == "sitting" for actor in actors)
        distance_to_group = max(2.5, (max(xs) - min(xs)) * 1.6)
        cam_pos = [x, max(ys) + distance_to_group, 1.2 if seated else 1.45]
        look_at = [x, y, 0.85 if seated else 1.15]
    elif pose == "sitting":
        add_box(-1.6, -0.35, 0.42, 1.6, 0.05, 0.47, make_mat((0.12, 0.12, 0.12), 0.35))
        add_person(distance / 2, 0, yaw, first, True)
        add_person(-distance / 2, 0, -yaw, second, True)
        cam_pos, look_at = [0.0, 2.6, 1.2], [0.0, -0.1, 0.85]
    elif pose == "facing":
        add_person(distance / 2, 0.7, 90, first, False)
        add_person(-distance / 2, 0.7, -90, second, False)
        cam_pos, look_at = [0.0, 3.2, 1.45], [0.0, 0.7, 1.15]
    else:
        add_person(distance / 2, 0.6, yaw, first, False)
        add_person(-distance / 2, 0.6, -yaw, second, False)
        cam_pos, look_at = [0.0, 3.1, 1.45], [0.0, 0.6, 1.15]

    angle = cfg.get("camera_angle", "eye-level")
    if angle == "low-angle":
        cam_pos[2] = max(0.35, cam_pos[2] - 0.65)
    elif angle == "high-angle":
        cam_pos[2] += 0.85
    azimuth = radians(float(cfg.get("camera_azimuth_deg", 0)))
    radius = cam_pos[1] - look_at[1]
    cam_pos[0] = look_at[0] + radius * sin(azimuth)
    cam_pos[1] = look_at[1] + radius * cos(azimuth)
    return cam_pos, look_at
