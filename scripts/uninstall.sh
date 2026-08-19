#!/usr/bin/env bash
set -euo pipefail
APP="/opt/hozinking-live-panel"
if [ "$EUID" -ne 0 ]; then echo "Jalankan: sudo bash scripts/uninstall.sh"; exit 1; fi
systemctl disable --now hozinking-live-panel 2>/dev/null || true
rm -f /etc/systemd/system/hozinking-live-panel.service
systemctl daemon-reload
if [ -d "$APP" ]; then
  read -r -p "Hapus $APP beserta data, media, dan .env? [y/N] " a
  if [[ "$a" =~ ^[Yy]$ ]]; then rm -rf "$APP"; echo "Semua data aplikasi dihapus."; else echo "Data dipertahankan."; fi
fi
echo "Service dihapus."
