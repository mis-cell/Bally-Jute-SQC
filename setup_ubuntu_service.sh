#!/bin/bash
# ==============================================================================
# SQC - STATISTICAL QUALITY CONTROL SYSTEM
# Ubuntu Server Isolated Service Setup Script (Non-Destructive)
# ==============================================================================

set -e

echo "=================================================================="
echo "🐧 SQC System - Automated Ubuntu Server Installer"
echo "=================================================================="

if [ "$EUID" -ne 0 ]; then
  echo "❌ Please run this script with sudo or as root: sudo bash setup_ubuntu_service.sh"
  exit 1
fi

APP_DIR="/var/www/sqc"
TARGET_PORT="${PORT:-3001}"

# Check if another non-SQC service is already listening on TARGET_PORT
if command -v ss >/dev/null 2>&1; then
  PORT_PID=$(ss -ltnp "sport = :$TARGET_PORT" 2>/dev/null | grep -oE 'pid=[0-9]+' | head -n1 | cut -d= -f2 || true)
  if [ -n "$PORT_PID" ]; then
    PROC_CMD=$(ps -p "$PORT_PID" -o args= 2>/dev/null || true)
    if [[ "$PROC_CMD" != *"sqc"* && "$PROC_CMD" != *"server.cjs"* && "$PROC_CMD" != *"server.js"* ]]; then
      echo "❌ Port $TARGET_PORT is already used by another process (PID $PORT_PID: $PROC_CMD)."
      echo "   Set a different PORT in $APP_DIR/.env before running setup so other apps are unaffected."
      exit 1
    fi
  fi
fi

echo "1️⃣ Syncing application files cleanly to $APP_DIR (preserving existing .env & logs)..."
mkdir -p "$APP_DIR"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete \
    --exclude='.git' \
    --exclude='node_modules' \
    --exclude='dist' \
    --exclude='logs' \
    --exclude='.env' \
    --exclude='SQC' \
    ./ "$APP_DIR/"
else
  tar --exclude='./.git' --exclude='./node_modules' --exclude='./dist' --exclude='./logs' --exclude='./.env' --exclude='./SQC' -cf - . | (cd "$APP_DIR" && tar -xf -)
fi

cd "$APP_DIR"

if [ ! -f "$APP_DIR/.env" ] && [ -f "$APP_DIR/.env.example" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  echo "📝 Created initial $APP_DIR/.env from .env.example — review DB credentials inside $APP_DIR/.env."
fi

echo "2️⃣ Installing Node.js dependencies (including build tools)..."
npm ci --include=dev 2>/dev/null || npm install --include=dev

echo "3️⃣ Initializing PostgreSQL database 'SQC'..."
node setup-db.cjs || echo "⚠️ Database notice: Verify PostgreSQL service & credentials in $APP_DIR/.env."

echo "4️⃣ Building production web client bundle..."
npm run build

chown -R www-data:www-data "$APP_DIR" 2>/dev/null || true

echo "5️⃣ Registering Systemd background service 'sqc.service'..."
cp "$APP_DIR/sqc.service" /etc/systemd/system/sqc.service

systemctl daemon-reload
systemctl enable sqc
systemctl restart sqc

echo "=================================================================="
echo "🎉 SQC Installed & Running as an Isolated Systemd Service on Port $TARGET_PORT!"
echo "Check Status: sudo systemctl status sqc"
echo "View Logs  : sudo journalctl -u sqc -f"
echo "=================================================================="
