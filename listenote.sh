#!/usr/bin/env bash
# Optional Linux helper. A transient user service keeps the app running
# after the terminal closes. No system files are installed.
set -euo pipefail
cd -- "$(dirname -- "$0")"
root=$(pwd -P)
unit="listenote-$(printf '%s' "$root" | sha256sum | cut -c 1-12).service"
ctl=(systemctl --user)
action=${1:-help}

usage() {
    echo "Usage  bash listenote.sh {start [PORT]|stop|restart [PORT]|status}"
}
case "$action" in
    help|-h|--help) usage; exit 0 ;;
    start|restart) (( $# <= 2 )) || { usage >&2; exit 2; } ;;
    stop|status) (( $# == 1 )) || { usage >&2; exit 2; } ;;
    *) usage >&2; exit 2 ;;
esac

running() { "${ctl[@]}" is-active --quiet "$unit"; }
if [[ $action == status ]]; then
    if running; then
        "${ctl[@]}" status --no-pager "$unit"
    else
        echo "Listenote is stopped."
        exit 3
    fi
    exit 0
fi
if [[ $action == stop ]]; then
    if running; then "${ctl[@]}" stop "$unit"; fi
    echo "Listenote is stopped."
    exit 0
fi
port=${2-${LISTENOTE_PORT:-3000}}
if ! [[ $port =~ ^[1-9][0-9]{3,4}$ ]] || ((port < 1024 || port > 65535)); then
    echo "Choose a port from 1024 to 65535." >&2
    exit 2
fi
node_path=$(command -v node)
if running; then
    if [[ $action == start ]]; then
        echo "Listenote is already running. Use restart to change the port."
        exit 0
    fi
    "${ctl[@]}" stop "$unit"
fi
args=("--setenv=LISTENOTE_PORT=$port")
for name in LISTENOTE_DATA LISTENOTE_PYTHON LISTENOTE_MODEL; do
    if [[ -n ${!name:-} ]]; then args+=("--setenv=$name=${!name}"); fi
done
systemd-run --user --collect --quiet --unit="$unit" --working-directory="$root" \
    "${args[@]}" "$node_path" "$root/server.mjs"
url="http://127.0.0.1:$port"
for attempt in {1..40}; do
    if curl --noproxy '*' -fs --max-time 1 "$url/api/session" | grep -q '"name":"Listenote"' && running; then
        echo "Open $url/"
        exit 0
    fi
    sleep 0.25
done
echo "Listenote did not start. Check the log with journalctl --user -u $unit." >&2
exit 1
