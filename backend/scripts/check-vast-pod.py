#!/usr/bin/env python3
"""Periksa status pod Vast.ai dan progres model dari komputer yang menjalankan aplikasi."""

import argparse
import hashlib
import ipaddress
import json
import os
import re
import sqlite3
import subprocess
import sys
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen

PROJECT = Path(__file__).resolve().parents[2]
VAST_INSTANCES = "https://console.vast.ai/api/v1/instances/"
PHASE_NAMES = {
    "idle": "Belum disewa",
    "renting": "Memproses sewa",
    "starting": "Menyalakan pod",
    "warming": "Menyiapkan model / ComfyUI",
    "ready": "Siap",
    "failed": "Gagal",
    "destroying": "Sedang dihapus",
}

REMOTE_CHECK = r'''
import hashlib
import json
import sys
import time
from pathlib import Path
from urllib.request import urlopen

roots = (Path("/opt/workspace-internal/ComfyUI/models"), Path("/workspace/ComfyUI/models"))
root = next((path for path in roots if path.is_dir()), roots[0])
models = {
    "PRISM": ("diffusion_models/PRISM_DMAD_PDMD_int8.safetensors", 20284678584),
    "Molmo": ("text_encoders/Molmo2-8B-Minimax-H3/molmo2_8b_int8_convrot.safetensors", 9294242248),
    "Audio VAE": ("vae/minimax_h3_audio_vae_fp32.safetensors", 605254808),
}
def stat(path):
    try:
        return path.stat()
    except FileNotFoundError:
        return None


def snapshot():
    files, fingerprints = {}, {}
    for name, (relative, expected) in models.items():
        final = root / relative
        final_stat = stat(final)
        if final_stat and final_stat.st_size == expected and not final.with_name(final.name + ".aria2").exists():
            files[name] = {"done": True}
            continue
        part = final.with_name(final.name + ".part")
        part_stat = stat(part)
        current = part_stat or final_stat
        allocated = current.st_blocks * 512 if current else 0
        files[name] = {"done": False, "allocated": min(allocated, expected), "expected": expected}
        candidate = part if part_stat else final
        try:
            control = candidate.with_name(candidate.name + ".aria2").read_bytes()
        except FileNotFoundError:
            control = b""
        fingerprints[name] = (
            current.st_size if current else 0,
            current.st_mtime_ns if current else 0,
            allocated,
            hashlib.sha256(control).hexdigest(),
        )
    return files, fingerprints


def log_tail(name):
    try:
        with Path(name).open("rb") as log:
            size = log.seek(0, 2)
            log.seek(max(0, size - 32768))
            return log.read().decode("utf-8", errors="replace")
    except FileNotFoundError:
        return ""


def downloader_active():
    for entry in Path("/proc").glob("[0-9]*/comm"):
        try:
            if entry.read_text().strip() in {"aria2c", "curl", "wget"}:
                return True
        except OSError:
            continue
    return False


files, previous = snapshot()
seconds = int(sys.argv[1]) if previous else 0
progressed = set()
if seconds:
    for _ in range(2):
        time.sleep(seconds / 2)
        files, current = snapshot()
        progressed.update(name for name, signature in previous.items() if current.get(name) != signature)
        previous = current

setup_log = log_tail("/root/huobao-setup.log")
download = {
    "seconds": seconds,
    "progressed": sorted(progressed),
    "active": downloader_active(),
    "started": "[huobao] Downloading" in setup_log,
    "failed": "[huobao] H3 model download failed" in setup_log,
}

required = {
    "MolmoH3EncoderLoader", "MolmoH3ReferenceToVideo", "MiniMaxH3AudioLatentControlT8",
    "MiniMaxH3SigmaShift", "LoadAudio", "VHS_VideoCombine",
}
try:
    with urlopen("http://127.0.0.1:8188/object_info", timeout=6) as response:
        nodes = json.load(response)
    comfy = {"reachable": True, "missing": sorted(required - nodes.keys())}
except (OSError, ValueError):
    comfy = {"reachable": False, "missing": []}
    comfy["start_error"] = "Traceback (most recent call last)" in log_tail("/root/comfyui.log")

print(json.dumps({"models": files, "download": download, "comfy": comfy}))
'''


def read_config(db_path, config_id):
    uri = db_path.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        row = db.execute(
            """select id, api_key from ai_service_configs
               where provider = 'vastai' and service_type = 'video'
                 and ((? is null and is_active = 1) or id = ?)
               order by is_default desc, priority desc, id limit 1""",
            (config_id, config_id),
        ).fetchone()
    if not row or not row[1].strip():
        raise ValueError("Konfigurasi video Vast.ai tidak ditemukan di database aplikasi.")
    return row[0], row[1].strip()


def get_json(url, headers=None):
    request = Request(url)
    for name, value in (headers or {}).items():
        request.add_unredirected_header(name, value)
    with urlopen(request, timeout=8) as response:
        return json.load(response)


def read_saved_instance(db_path, api_key):
    uri = db_path.resolve().as_uri() + "?mode=ro"
    key = "vast_pod:" + hashlib.sha256(api_key.encode()).hexdigest()
    with closing(sqlite3.connect(uri, uri=True)) as db:
        row = db.execute("select value from app_settings where key = ?", (key,)).fetchone()
    return json.loads(row[0]).get("instanceId") if row else None


def check_via_ssh(instance, args):
    host = instance.get("ssh_host") or ""
    port = int(instance.get("ssh_port") or 0)
    if not re.fullmatch(r"[A-Za-z0-9.-]+\.vast\.ai", host) or not 1 <= port <= 65535:
        raise ValueError("Vast.ai belum memberikan alamat SSH yang valid.")
    ssh = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=6",
           "-o", "StrictHostKeyChecking=accept-new", "-p", str(port)]
    if args.identity:
        ssh.extend(["-i", str(args.identity.expanduser()), "-o", "IdentitiesOnly=yes"])
    if args.known_hosts:
        ssh.extend(["-o", f"UserKnownHostsFile={args.known_hosts.expanduser().resolve()}"])
    result = subprocess.run(
        [*ssh, f"root@{host}", "python3", "-", str(args.interval)],
        input=REMOTE_CHECK, capture_output=True, text=True, timeout=args.interval + 25, encoding="utf-8",
    )
    if result.returncode:
        message = result.stderr.strip().splitlines()
        raise ValueError(message[-1] if message else f"SSH berhenti dengan kode {result.returncode}.")
    lines = result.stdout.strip().splitlines()
    if not lines:
        raise ValueError("Pod tidak mengembalikan hasil pemeriksaan.")
    return json.loads(lines[-1])


def comfy_address(instance):
    try:
        address = ipaddress.ip_address(instance["public_ipaddr"])
        port = int(instance["ports"]["8188/tcp"][0]["HostPort"])
    except (KeyError, IndexError, TypeError, ValueError):
        return None
    if not address.is_global or not 1 <= port <= 65535:
        return None
    host = f"[{address}]" if address.version == 6 else str(address)
    return f"http://{host}:{port}"


def download_health(models, download):
    if download["failed"]:
        return "Gagal. Log startup mencatat kegagalan unduhan model."
    if all(model["done"] for model in models.values()):
        return "Model yang diperiksa sudah lengkap."
    if download["progressed"]:
        names = ", ".join(download["progressed"])
        return f"Ada progres unduhan dalam {download['seconds']} detik ({names})."
    if not download["seconds"]:
        return "Pemantauan perubahan dilewati (--interval 0)."
    if download["active"]:
        return f"Proses unduh masih aktif. File belum berubah selama {download['seconds']} detik."
    if download["started"]:
        return f"Diduga berhenti. File belum berubah selama {download['seconds']} detik dan proses unduh tidak terlihat."
    return "Unduhan model belum mulai. Pod mungkin masih menyiapkan dependency."


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config-id", type=int, help="ID konfigurasi video Vast.ai di aplikasi.")
    parser.add_argument("--instance-id", type=int, help="ID pod jika status aplikasi tidak tersedia.")
    parser.add_argument("--db", type=Path, default=Path(os.getenv("SQLITE_PATH") or PROJECT / "data/huobao.sqlite3"))
    parser.add_argument("--app-url", default="http://127.0.0.1:5679", help="Alamat backend aplikasi.")
    parser.add_argument("--identity", type=Path, help="Path kunci privat SSH lokal.")
    parser.add_argument("--known-hosts", type=Path, help="File known_hosts untuk pemeriksaan SSH.")
    parser.add_argument("--interval", type=int, default=15, metavar="DETIK",
                        help="Jeda pengamatan unduhan (bawaan 15 detik, 0 untuk satu snapshot).")
    args = parser.parse_args()
    if not 0 <= args.interval <= 300:
        parser.error("--interval harus antara 0 dan 300 detik.")

    try:
        config_id, key = read_config(args.db, args.config_id)
        app_url = args.app_url.rstrip("/") + f"/api/v1/settings/vastai/managed/{config_id}"
        try:
            app = get_json(app_url)["data"]
        except (OSError, ValueError, KeyError):
            app = {}
        instance_id = args.instance_id or app.get("instanceId")
        if not instance_id and not app:
            instance_id = read_saved_instance(args.db, key)
            if instance_id:
                print("Status backend tidak tersedia. Memeriksa ID pod dari database.")
        phase = app.get("phase")
        print("Diperiksa:", datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %z"))
        if phase and (not args.instance_id or app.get("instanceId") == args.instance_id):
            print("Aplikasi:", PHASE_NAMES.get(phase, phase))
        if app.get("error") and (not args.instance_id or app.get("instanceId") in (None, args.instance_id)):
            print("Error aplikasi:", app["error"])
        if not instance_id:
            print("ID pod belum tersedia. Gunakan --instance-id jika ingin memeriksa pod tertentu.")
            return 0

        instances = get_json(VAST_INSTANCES, {"Authorization": f"Bearer {key}"})["instances"]
        instance = next((item for item in instances if item["id"] == instance_id), None)
        if not instance:
            print(f"Pod #{instance_id} tidak tercatat aktif di Vast.ai.")
            return 1
        provider_status = instance.get("actual_status") or "belum tersedia"
        print(f"Vast.ai #{instance_id}: {provider_status} ({instance.get('gpu_name') or 'GPU belum terdeteksi'})")
        if provider_status != "running":
            return 0

        if args.interval:
            print(f"Mengamati perubahan unduhan hingga {args.interval} detik...", flush=True)
        report = check_via_ssh(instance, args)
        for name, model in report["models"].items():
            if model["done"]:
                print(f"{name}: selesai")
            else:
                print(f"{name}: belum selesai (~{model['allocated'] / 1e9:.1f} dari {model['expected'] / 1e9:.1f} GB di disk)")
        print("Kondisi unduhan:", download_health(report["models"], report["download"]))
        comfy = report["comfy"]
        if not comfy["reachable"]:
            print("ComfyUI: belum merespons di dalam pod")
            if comfy.get("start_error"):
                print("Log ComfyUI mencatat error Python saat server tidak merespons.")
        elif comfy["missing"]:
            print("ComfyUI: node belum siap", ", ".join(comfy["missing"]))
        else:
            print("ComfyUI: siap di dalam pod")
            if address := comfy_address(instance):
                try:
                    get_json(address + "/system_stats")
                    print("Alamat ComfyUI:", address)
                except (OSError, ValueError):
                    print("Alamat publik ComfyUI belum merespons.")
        return 0
    except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError) as error:
        print(f"Pengecekan gagal: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
