#!/usr/bin/env bash
set -euo pipefail
APP="/opt/hozinking-live-panel"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ "$EUID" -ne 0 ]; then echo "Jalankan: sudo bash scripts/install.sh"; exit 1; fi
apt-get update
apt-get install -y curl ca-certificates openssl ffmpeg dnsutils
if ! command -v node >/dev/null 2>&1; then curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y nodejs; fi
mkdir -p "$APP"
cp -a "$SRC/." "$APP/"
cd "$APP"
[ -f .env ] || cp .env.example .env
if grep -q '^PANEL_PASSWORD=CHANGE_ME$' .env; then
  P="$(openssl rand -base64 24 | tr -d '\n')"
  sed -i "s#^PANEL_PASSWORD=.*#PANEL_PASSWORD=$P#" .env
  echo "Password panel dibuat otomatis. Simpan nilainya dari $APP/.env"
fi
if grep -q '^UPSTREAM_API_TOKEN=CHANGE_ME_TO_A_LONG_RANDOM_TOKEN$' .env; then
  T="$(openssl rand -base64 48 | tr -d '\n')"
  sed -i "s#^UPSTREAM_API_TOKEN=.*#UPSTREAM_API_TOKEN=$T#" .env
fi
npm install --omit=dev
install -m 0644 systemd/hozinking-live-panel.service /etc/systemd/system/hozinking-live-panel.service
systemctl daemon-reload
systemctl enable --now hozinking-live-panel
echo "Instalasi selesai."
echo "Status : systemctl status hozinking-live-panel"
echo "Log    : journalctl -u hozinking-live-panel -f"
echo "Panel  : http://127.0.0.1:3000"
