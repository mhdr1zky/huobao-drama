#!/usr/bin/env bash
set -eo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
runtime="$root/tmp/linux-launcher"
url=http://127.0.0.1:3013
backend_url=http://127.0.0.1:5679
backend_pid=
frontend_pid=

if [[ ${1:-} == --install-shortcut ]]; then
    shortcut="$root/Huobao Drama.desktop"
    # Path is a desktop-entry string. Escape backslashes and newlines in the workspace path.
    desktop_path=${root//\\/\\\\}
    desktop_path=${desktop_path//$'\n'/\\n}
    cat >"$shortcut" <<EOF
[Desktop Entry]
Type=Application
Name=Huobao Drama
Comment=Jalankan Huobao Drama di browser
Exec=bash ./start-linux.sh
Path=$desktop_path
Icon=applications-multimedia
Terminal=true
Categories=AudioVideo;
EOF
    chmod +x -- "$shortcut"
    printf 'Peluncur dibuat di %s\n' "$shortcut"
    exit 0
fi

cleanup() {
    local pid
    for pid in "$frontend_pid" "$backend_pid"; do
        [[ -n $pid ]] || continue
        kill -TERM -- "-$pid" 2>/dev/null || true
    done
    for pid in "$frontend_pid" "$backend_pid"; do
        [[ -n $pid ]] || continue
        wait "$pid" 2>/dev/null || true
    done
    frontend_pid=
    backend_pid=
}

render_progress() {
    local frame=$1 pct=$2 label=$3 elapsed=${4:-0}
    local filled=$((pct / 5))
    local empty=$((20 - filled))
    local bar='' i
    for ((i = 0; i < filled; i++)); do bar+='#'; done
    for ((i = 0; i < empty; i++)); do bar+='-'; done
    if [[ -t 1 ]]; then
        printf '\r\033[K  %s [%s] %3d%%  %s (%ds)' "$frame" "$bar" "$pct" "$label" "$elapsed"
    fi
}

finish_progress() {
    local pct=$1 label=$2
    local filled=$((pct / 5))
    local empty=$((20 - filled))
    local bar='' i
    for ((i = 0; i < filled; i++)); do bar+='#'; done
    for ((i = 0; i < empty; i++)); do bar+='-'; done
    if [[ -t 1 ]]; then
        printf '\r\033[K  ✓ [%s] %3d%%  %s\n' "$bar" "$pct" "$label"
    else
        printf '  ✓ [%s] %3d%%  %s\n' "$bar" "$pct" "$label"
    fi
}

run_step_with_progress() {
    local pct=$1 label=$2
    shift 2
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local started=$SECONDS idx=0 pid
    "$@" &
    pid=$!
    [[ -t 1 ]] || printf '%s...\n' "$label"
    while kill -0 "$pid" 2>/dev/null; do
        render_progress "${frames[$((idx % 10))]}" "$pct" "$label" "$((SECONDS - started))"
        idx=$((idx + 1))
        sleep 0.12
    done
    wait "$pid"
}

fail() {
    [[ -t 1 ]] && printf '\n'
    printf '\n%s\nLog: %s\n' "$1" "$runtime" >&2
    if [[ -t 0 ]]; then
        read -r -p 'Tekan Enter untuk menutup jendela. ' || true
    fi
    exit 1
}

open_browser() {
    [[ ${1:-} == --no-browser ]] && return 0
    xdg-open "$url" 9>&- >/dev/null 2>&1 &
}

health() {
    curl -fsS --noproxy '*' --max-time 2 "$1/api/v1/health" 2>/dev/null |
        LC_ALL=C grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"'
}

wait_for_service() {
    local name=$1 pid=$2 base=$3 start_pct=$4 end_pct=$5
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local started=$SECONDS deadline=$((SECONDS + 120)) idx=0 pct=$start_pct elapsed
    [[ -t 1 ]] || printf 'Menjalankan %s...\n' "$name"
    while (( SECONDS < deadline )) && kill -0 "$pid" 2>/dev/null; do
        if health "$base"; then
            if [[ $name == Backend ]] || curl -fsS --noproxy '*' --max-time 2 "$base/" >/dev/null 2>&1; then
                finish_progress "$end_pct" "$name siap"
                return 0
            fi
        fi
        elapsed=$((SECONDS - started))
        if (( pct < end_pct - 1 && idx % 6 == 0 )); then
            pct=$((pct + 1))
        fi
        render_progress "${frames[$((idx % 10))]}" "$pct" "Menyiapkan $name..." "$elapsed"
        idx=$((idx + 1))
        sleep 0.15
    done
    cleanup
    fail "$name gagal siap. Periksa log di bawah."
}

if [[ -n ${1:-} && $1 != --no-browser ]]; then
    printf 'Penggunaan: %s [--no-browser|--install-shortcut]\n' "$0" >&2
    exit 2
fi

mkdir -p -- "$runtime"
for tool in curl flock; do
    command -v "$tool" >/dev/null || fail "Perintah $tool diperlukan."
done

exec 9>"$runtime/launch.lock"
if ! flock -n 9; then
    if health "$url"; then
        open_browser "$@"
        exit 0
    fi
    fail 'Huobao Drama sedang disiapkan. Lihat jendela peluncur yang pertama.'
fi

local_node="$root/tmp/linux-node/node_modules/.bin"
if [[ -n ${HUOBAO_NODE_BIN:-} ]]; then
    [[ ${HUOBAO_NODE_BIN##*/} == node && -x $HUOBAO_NODE_BIN ]] ||
        fail 'HUOBAO_NODE_BIN harus menunjuk ke executable node.'
    export PATH="${HUOBAO_NODE_BIN%/*}:$PATH"
elif [[ -x $local_node/node ]]; then
    export PATH="$local_node:$PATH"
fi
if ! command -v node >/dev/null || ! node -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1);
'; then
    fail 'Peluncur memerlukan Node.js 22.12 atau lebih baru. Lihat bagian Linux di readme-id.md.'
fi
command -v npm >/dev/null || fail 'npm diperlukan untuk memasang dependensi.'

backend_running=0
frontend_running=0
if (exec 3<>"/dev/tcp/127.0.0.1/5679") 2>/dev/null; then
    health "$backend_url" || fail "Port 5679 sedang digunakan oleh layanan lain. Hentikan layanan tersebut lalu coba lagi."
    backend_running=1
fi
if (exec 3<>"/dev/tcp/127.0.0.1/3013") 2>/dev/null; then
    if health "$url" && curl -fsS --noproxy '*' --max-time 2 "$url/" >/dev/null 2>&1; then
        frontend_running=1
    else
        fail "Port 3013 sedang digunakan oleh layanan lain. Hentikan layanan tersebut lalu coba lagi."
    fi
fi

if (( backend_running && frontend_running )); then
    finish_progress 100 "Huobao Drama sudah berjalan di $url"
    open_browser "$@"
    exit 0
fi

export NUXT_TELEMETRY_DISABLED=1
export FFMPEG_BIN="${FFMPEG_BIN:-$(command -v ffmpeg || true)}"
export FFPROBE_BIN="${FFPROBE_BIN:-$(command -v ffprobe || true)}"

install_log="$runtime/install.log"
: >"$install_log"
if [[ ! -x $root/backend/node_modules/.bin/tsx ]] ||
    ! (cd -- "$root/backend" && node -e 'new (require("better-sqlite3"))(":memory:").close()') >>"$install_log" 2>&1; then
    run_step_with_progress 25 'Memasang dependensi backend...' \
        bash -c 'cd -- "$1" && npm ci --include=dev --no-audit --no-fund >>"$2" 2>&1' _ "$root/backend" "$install_log" ||
        fail 'Pemasangan dependensi backend gagal. Periksa install.log.'
fi
if [[ ! -x $root/frontend/node_modules/.bin/nuxt ]]; then
    run_step_with_progress 45 'Memasang dependensi frontend...' \
        bash -c 'cd -- "$1" && npm install --include=dev --no-package-lock --no-audit --no-fund >>"$2" 2>&1' _ "$root/frontend" "$install_log" ||
        fail 'Pemasangan dependensi frontend gagal. Periksa install.log.'
fi
finish_progress 50 'Dependensi siap'

# Give each service its own process group so closing the launcher also stops its children.
set -m
trap cleanup EXIT
trap 'exit 0' HUP INT TERM
export HUOBAO_RESTART_FILE="$runtime/restart.json"
supervisor="$root/scripts/supervise-service.mjs"

if (( ! backend_running )); then
    (
        cd -- "$root/backend"
        export PORT=5679 HUOBAO_BIND_HOST=127.0.0.1
        exec node "$supervisor" backend "$runtime/backend.lifecycle.log" --import tsx src/index.ts
    ) 9>&- >"$runtime/backend.log" 2>&1 &
    backend_pid=$!
    wait_for_service Backend "$backend_pid" "$backend_url" 55 75
else
    finish_progress 75 'Backend sudah aktif'
fi

if (( ! frontend_running )); then
    (
        cd -- "$root/frontend"
        exec node "$supervisor" frontend "$runtime/frontend.lifecycle.log" ./node_modules/nuxt/bin/nuxt.mjs dev --no-fork --port 3013 --host 127.0.0.1
    ) 9>&- >"$runtime/frontend.log" 2>&1 &
    frontend_pid=$!
    wait_for_service Frontend "$frontend_pid" "$url" 75 95
else
    finish_progress 95 'Frontend sudah aktif'
fi

finish_progress 100 "Huobao Drama siap di $url"
printf 'Biarkan jendela ini terbuka. Tekan Ctrl+C untuk menghentikan aplikasi.\n'
open_browser "$@"
if [[ -n $backend_pid && -n $frontend_pid ]]; then
    wait -n "$backend_pid" "$frontend_pid" || true
elif [[ -n $frontend_pid ]]; then
    wait "$frontend_pid" || true
elif [[ -n $backend_pid ]]; then
    wait "$backend_pid" || true
fi
cleanup
fail 'Salah satu layanan berhenti. Periksa backend.log atau frontend.log.'
