#!/usr/bin/env bash
set -euo pipefail
APP="/opt/hozinking-live-panel"
REPO="${HOZINKING_GIT_REPO:-https://github.com/hozin-king/hozinking-live-panel.git}"
TMP="/tmp/hozinking-update-$$"
BACKUP="/opt/hozinking-live-panel-backups"
if [ "$EUID" -ne 0 ]; then echo "Jalankan sebagai root."; exit 1; fi
mkdir -p "$TMP" "$BACKUP"
git clone --depth 1 "$REPO" "$TMP/repo"
CURRENT="$(cat "$APP/VERSION" 2>/dev/null || echo 0.0.0)"
LATEST="$(cat "$TMP/repo/VERSION")"
echo "Versi: $CURRENT -> $LATEST"
if [ "$CURRENT" = "$LATEST" ]; then rm -rf "$TMP"; echo "Sudah terbaru."; exit 0; fi
STAMP="$(date +%Y%m%d-%H%M%S)"; mkdir -p "$BACKUP/$STAMP"
cp -a "$APP/.env" "$BACKUP/$STAMP/.env" 2>/dev/null || true
cp -a "$APP/data" "$BACKUP/$STAMP/data" 2>/dev/null || true
cp -a "$APP/media" "$BACKUP/$STAMP/media" 2>/dev/null || true
cp -a "$APP/VERSION" "$BACKUP/$STAMP/VERSION" 2>/dev/null || true
systemctl stop hozinking-live-panel
rsync -a --delete --exclude ".env" --exclude "data/" --exclude "media/" "$TMP/repo/" "$APP/"
cd "$APP"
npm install --omit=dev
node server/index.js --check
systemctl start hozinking-live-panel
sleep 3
if ! systemctl is-active --quiet hozinking-live-panel; then
  systemctl stop hozinking-live-panel || true
  rsync -a "$BACKUP/$STAMP/" "$APP/"
  systemctl start hozinking-live-panel || true
  rm -rf "$TMP"
  echo "Update gagal dan rollback dilakukan."
  exit 1
fi
rm -rf "$TMP"
echo "Update berhasil."
