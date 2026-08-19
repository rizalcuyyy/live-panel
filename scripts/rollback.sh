#!/usr/bin/env bash
set -euo pipefail
APP="/opt/hozinking-live-panel"
BACKUP="/opt/hozinking-live-panel-backups"
if [ "$EUID" -ne 0 ]; then echo "Jalankan sebagai root."; exit 1; fi
LATEST="$(find "$BACKUP" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort | tail -n1 || true)"
[ -n "$LATEST" ] || { echo "Backup tidak ditemukan."; exit 1; }
echo "Backup: $LATEST"
read -r -p "Rollback? [y/N] " a
[[ "$a" =~ ^[Yy]$ ]] || exit 0
systemctl stop hozinking-live-panel
rsync -a --exclude ".env" "$LATEST/" "$APP/"
cp -a "$LATEST/.env" "$APP/.env" 2>/dev/null || true
systemctl start hozinking-live-panel
echo "Rollback selesai."
