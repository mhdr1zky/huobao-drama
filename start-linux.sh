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

fail() {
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
    local name=$1 pid=$2 base=$3
    local deadline=$((SECONDS + 120))
    while (( SECONDS < deadline )) && kill -0 "$pid" 2>/dev/null; do
        if health "$base"; then
            if [[ $name == Backend ]] || curl -fsS --noproxy '*' --max-time 2 "$base/" >/dev/null 2>&1; then
                return 0
            fi
        fi
        sleep 1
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
if [[ -x $local_node/node ]]; then
    export PATH="$local_node:$PATH"
fi
if ! command -v node >/dev/null || ! node -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1);
'; then
    fail 'Peluncur memerlukan Node.js 22.12 atau lebih baru. Lihat bagian Linux di readme-id.md.'
fi
command -v npm >/dev/null || fail 'npm diperlukan untuk memasang dependensi.'

for port in 5679 3013; do
    if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
        fail "Port $port sedang digunakan. Hentikan layanan yang memakai port tersebut lalu coba lagi."
    fi
done

export NUXT_TELEMETRY_DISABLED=1
export FFMPEG_BIN="${FFMPEG_BIN:-$(command -v ffmpeg || true)}"
export FFPROBE_BIN="${FFPROBE_BIN:-$(command -v ffprobe || true)}"

printf 'Memeriksa dependensi Huobao Drama...\n'
install_log="$runtime/install.log"
: >"$install_log"
if [[ ! -x $root/backend/node_modules/.bin/tsx ]] ||
    ! (cd -- "$root/backend" && node -e 'new (require("better-sqlite3"))(":memory:").close()') >>"$install_log" 2>&1; then
    printf 'Memasang dependensi backend...\n'
    (cd -- "$root/backend" && npm ci --include=dev --no-audit --no-fund) 9>&- >>"$install_log" 2>&1 ||
        fail 'Pemasangan dependensi backend gagal. Periksa install.log.'
fi
if [[ ! -x $root/frontend/node_modules/.bin/nuxt ]]; then
    printf 'Memasang dependensi frontend...\n'
    (cd -- "$root/frontend" && npm install --include=dev --no-package-lock --no-audit --no-fund) 9>&- >>"$install_log" 2>&1 ||
        fail 'Pemasangan dependensi frontend gagal. Periksa install.log.'
fi

# Give each service its own process group so closing the launcher also stops its children.
set -m
trap cleanup EXIT
trap 'exit 0' HUP INT TERM

printf 'Menjalankan backend...\n'
(
    cd -- "$root/backend"
    export PORT=5679 HUOBAO_BIND_HOST=127.0.0.1
    exec node --import tsx src/index.ts
) 9>&- >"$runtime/backend.log" 2>&1 &
backend_pid=$!
wait_for_service Backend "$backend_pid" "$backend_url"

printf 'Menjalankan frontend...\n'
(
    cd -- "$root/frontend"
    exec ./node_modules/.bin/nuxt dev --port 3013 --host 127.0.0.1
) 9>&- >"$runtime/frontend.log" 2>&1 &
frontend_pid=$!
wait_for_service Frontend "$frontend_pid" "$url"

printf '\nHuobao Drama siap di %s\nBiarkan jendela ini terbuka. Tekan Ctrl+C untuk menghentikan aplikasi.\n' "$url"
open_browser "$@"
wait -n "$backend_pid" "$frontend_pid" || true
cleanup
fail 'Salah satu layanan berhenti. Periksa backend.log atau frontend.log.'
