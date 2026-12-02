#!/usr/bin/env bash
set -euo pipefail

scripts="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd -- "$scripts/../.." && pwd)"
frontend="${PERF_FRONTEND_SOURCE:-$repo/frontend}"
backend="${PERF_BACKEND_SOURCE:-$repo/backend}"
python="${PERF_PYTHON:-$repo/backend/.venv-linux/bin/python}"
scratch="$(mktemp -d)"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -TERM -- "-$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Allocate distinct loopback ports without assuming the usual development
# ports are free. Every server fails on a bind conflict and owns its process.
read -r db_port api_port web_port browser_port < <("$python" - <<'PY'
import socket
sockets = [socket.socket() for _ in range(4)]
for sock in sockets:
    sock.bind(('127.0.0.1', 0))
print(*(sock.getsockname()[1] for sock in sockets))
PY
)
export PERF_API_PORT=$api_port PERF_WEB_PORT=$web_port PERF_BROWSER_PORT=$browser_port
export PERF_DIST="$scratch/dist"
export DATABASE_URL="postgresql://perf@127.0.0.1:$db_port/perf"
export DJANGO_SETTINGS_MODULE=config.e2e_settings DJANGO_DEBUG=1
export DJANGO_THROTTLE_AUTH=1000/min
export REDIS_URL= EMAIL_HOST= SENTRY_DSN=

wait_for() {
  local pid=$1 log=$2
  shift 2
  for ((attempt = 0; attempt < 100; attempt++)); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    if ! kill -0 "$pid" 2>/dev/null; then
      printf 'Benchmark server stopped (%s)\n' "$(basename -- "$log")" >&2
      return 1
    fi
    sleep .2
  done
  printf 'Benchmark server did not start (%s)\n' "$(basename -- "$log")" >&2
  return 1
}

cd -- "$frontend"
VITE_API_URL=/api npm run build -- --outDir "$PERF_DIST" > "$scratch/build.log" 2>&1 || {
  cat "$scratch/build.log" >&2
  exit 1
}
initdb -D "$scratch/postgres" -U perf --auth=trust --no-locale --encoding=UTF8 > "$scratch/init.log" 2>&1
setsid postgres -D "$scratch/postgres" -h 127.0.0.1 -p "$db_port" -k '' -c log_min_error_statement=panic > "$scratch/postgres.log" 2>&1 &
pids+=("$!")
wait_for "$!" "$scratch/postgres.log" pg_isready -h 127.0.0.1 -p "$db_port" -U perf
createdb -h 127.0.0.1 -p "$db_port" -U perf perf
cd -- "$backend"
"$python" manage.py migrate --noinput > "$scratch/migrate.log" 2>&1
setsid "$python" -m gunicorn config.wsgi:application --bind "127.0.0.1:$api_port" --workers 3 > "$scratch/backend.log" 2>&1 &
pids+=("$!")
wait_for "$!" "$scratch/backend.log" curl --noproxy '*' -fsS "http://127.0.0.1:$api_port/api/public/config/"
setsid node "$scripts/proxy.mjs" > "$scratch/proxy.log" 2>&1 &
pids+=("$!")
wait_for "$!" "$scratch/proxy.log" curl --noproxy '*' -fsS "http://127.0.0.1:$web_port/"
mkdir "$scratch/firefox"
MOZ_HEADLESS=1 GSETTINGS_BACKEND=memory setsid firefox --no-remote --profile "$scratch/firefox" --headless --remote-debugging-port "$browser_port" about:blank > "$scratch/firefox.log" 2>&1 &
pids+=("$!")
wait_for "$!" "$scratch/firefox.log" grep -q 'WebDriver BiDi listening' "$scratch/firefox.log"
printf 'Local benchmark ports: PostgreSQL %s, API %s, web %s, Firefox %s\n' "$db_port" "$api_port" "$web_port" "$browser_port" >&2
node "$scripts/measure.mjs"
