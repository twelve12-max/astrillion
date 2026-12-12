#!/usr/bin/env bash
# Astrillion internet-wide multiplayer for macOS + any Cloudflared-supported host.
# Starts server.js, exposes its WebSocket relay through a Cloudflare Quick Tunnel,
# prints a public wss:// address, and cleans everything up on exit.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-8787}"
TOOLS_DIR="$ROOT/.tools"
CF_BIN="$TOOLS_DIR/cloudflared"
RUN_TMP="$(mktemp -d)"
SERVER_LOG="$RUN_TMP/server.log"
CF_LOG="$RUN_TMP/cloudflared.log"
SERVER_PID=""
CF_PID=""

shutdown() {
  trap - EXIT INT TERM
  echo
  echo "Stopping multiplayer server + Cloudflare Tunnel…"
  if [[ -n "$CF_PID" ]]; then kill "$CF_PID" 2>/dev/null || true; wait "$CF_PID" 2>/dev/null || true; fi
  if [[ -n "$SERVER_PID" ]]; then kill "$SERVER_PID" 2>/dev/null || true; wait "$SERVER_PID" 2>/dev/null || true; fi
  rm -rf "$RUN_TMP"
  echo "Stopped. Local + public multiplayer ports/sockets closed."
}
trap shutdown EXIT
trap 'exit 130' INT
trap 'exit 0' TERM

fail_with_logs() {
  echo "$1" >&2
  if [[ -s "$SERVER_LOG" ]]; then echo "--- server.js log ---" >&2; tail -50 "$SERVER_LOG" >&2; fi
  if [[ -s "$CF_LOG" ]]; then echo "--- cloudflared log ---" >&2; tail -60 "$CF_LOG" >&2; fi
  exit 1
}

command -v node >/dev/null 2>&1 || { echo "Node.js is required. Install Node, then retry." >&2; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "curl is required." >&2; exit 1; }

# Fail clearly instead of accidentally tunneling an already-running server.
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use. Stop the existing server or choose PORT=<free-port>." >&2
  echo "No processes were stopped." >&2
  exit 1
fi

download_cloudflared() {
  local os arch asset url archive tmp_dl
  os="$(uname -s)"
  arch="$(uname -m)"
  tmp_dl="$RUN_TMP/cloudflared-download"
  mkdir -p "$tmp_dl" "$TOOLS_DIR"

  case "$os/$arch" in
    Darwin/arm64)
      asset="cloudflared-darwin-arm64.tgz"
      ;;
    Darwin/x86_64)
      asset="cloudflared-darwin-amd64.tgz"
      ;;
    Linux/x86_64)
      # Standalone binary rather than archive.
      echo "Downloading cloudflared (Linux amd64)…"
      curl -fL --retry 3 -o "$tmp_dl/cloudflared" \
        "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
      mv "$tmp_dl/cloudflared" "$CF_BIN"
      chmod +x "$CF_BIN"
      return
      ;;
    Linux/aarch64|Linux/arm64)
      echo "Downloading cloudflared (Linux arm64)…"
      curl -fL --retry 3 -o "$tmp_dl/cloudflared" \
        "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
      mv "$tmp_dl/cloudflared" "$CF_BIN"
      chmod +x "$CF_BIN"
      return
      ;;
    *)
      echo "No automatic cloudflared download for $os/$arch." >&2
      echo "Install cloudflared from https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/ then retry." >&2
      exit 1
      ;;
  esac

  archive="$tmp_dl/cloudflared.tgz"
  url="https://github.com/cloudflare/cloudflared/releases/latest/download/$asset"
  echo "Downloading cloudflared ($os/$arch)…"
  curl -fL --retry 3 -o "$archive" "$url"
  tar -xzf "$archive" -C "$tmp_dl" cloudflared
  mv "$tmp_dl/cloudflared" "$CF_BIN"
  chmod +x "$CF_BIN"
}

if command -v cloudflared >/dev/null 2>&1; then
  CF_RUNNER="$(command -v cloudflared)"
elif [[ -x "$CF_BIN" ]]; then
  CF_RUNNER="$CF_BIN"
else
  download_cloudflared
  CF_RUNNER="$CF_BIN"
fi

cd "$ROOT"
echo "Starting node server.js on http://127.0.0.1:$PORT …"
PORT="$PORT" node server.js >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

server_ready=false
for _ in {1..60}; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then fail_with_logs "node server.js exited before startup."; fi
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/"; then server_ready=true; break; fi
  sleep 0.25
done
[[ "$server_ready" == true ]] || fail_with_logs "node server.js did not become ready."

echo "Creating secure Cloudflare Tunnel → http://127.0.0.1:$PORT …"
"$CF_RUNNER" tunnel --url "http://127.0.0.1:$PORT" >"$CF_LOG" 2>&1 &
CF_PID=$!

PUBLIC_URL=""
for _ in {1..60}; do
  if ! kill -0 "$CF_PID" 2>/dev/null; then fail_with_logs "cloudflared exited before creating a tunnel."; fi
  if [[ -s "$CF_LOG" ]]; then
    PUBLIC_URL="$(grep -oE 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' "$CF_LOG" | head -n 1 || true)"
    if [[ -n "$PUBLIC_URL" ]]; then break; fi
  fi
  sleep 0.5
done
[[ -n "$PUBLIC_URL" ]] || fail_with_logs "No Cloudflare Tunnel address appeared within 30 seconds."

PUBLIC_URL="${PUBLIC_URL%/}"
WSS_URL="${PUBLIC_URL/https:/wss:}"
DIRECT_PLAY_URL="${PUBLIC_URL}/#mp"
GITHUB_PAGES_URL="${GITHUB_PAGES_URL:-https://twelve12-max.github.io/astrillion/}"
LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
LAN_ADDRESS="http://${LAN_IP:-192.168.x.x}:$PORT"

cat <<EOF

════════════════════════════════════════════════════════════════
 ASTRILLION — INTERNET-WIDE MULTIPLAYER READY
════════════════════════════════════════════════════════════════
 Multiplayer server address: $WSS_URL
 Direct play URL:            $DIRECT_PLAY_URL
 GitHub Pages URL:           $GITHUB_PAGES_URL
 Local LAN address:          $LAN_ADDRESS

 ANY DEVICE, ANYWHERE
   1. Open Direct Play URL
      OR open GitHub Pages and click Multiplayer.
   2. If using GitHub Pages, paste this into Multiplayer server address:
         $WSS_URL
   3. Choose Host Room or Join Room.
   4. Share / enter the 6-digit room code.

 SAME WI-FI (no Cloudflare required in another run)
   Open / enter $LAN_ADDRESS

 KEEP THIS LAPTOP AWAKE, ONLINE, AND THIS SCRIPT RUNNING.
 Press Ctrl+C to stop everything and close all sockets.
════════════════════════════════════════════════════════════════

EOF

while kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$CF_PID" 2>/dev/null; do
  sleep 1
done

echo "A multiplayer process stopped. Recent server output:"
tail -20 "$SERVER_LOG" || true
echo "Recent cloudflared output:"
tail -30 "$CF_LOG" || true
