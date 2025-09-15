# MikroTik Telegram Bot — Webhook + Logging + Multiple Admin (Dockerized)

This repository contains a Telegram bot for monitoring and managing MikroTik RouterOS using **webhook** delivery from Telegram, supports **multiple admins**, and logs activities to `logs/bot.log`. It's packaged to run inside Docker.

## Quick setup

1. Copy `.env.example` to `.env` and fill values:
   - `TELEGRAM_BOT_TOKEN` — from BotFather
   - `ADMIN_CHAT_ID` — comma separated numeric chat IDs
   - `WEBHOOK_URL` — full https URL to reach your server, e.g. `https://bot.itechnetworks.my.id/webhook`
   - `MIKROTIK_*` — MikroTik API credentials

2. Make sure `WEBHOOK_URL` is reachable from the public internet and uses HTTPS.

3. Build & run with Docker Compose:
   ```
   docker compose up -d --build
   ```

4. Logs are written to `./logs/bot.log` (mounted into container).

## Features included
- Webhook mode (Telegram pushes updates to your server).
- Multiple admin support (comma-separated ADMIN_CHAT_ID).
- File logging (pino -> logs/bot.log).
- Manage hotspot users, PPPoE secrets, DHCP leases/statics, static IP addresses.
- `/run` for raw RouterOS commands (admin only), `/reboot` (admin only).
- Auto-setup helper commands to create basic Hotspot server and DHCP server (use with care).

## Security & notes
- Use a MikroTik user with limited permissions for safety if possible.
- Protect your server (firewall, only allow Telegram IPs to webhook if desired).
- For production, consider enabling log rotation (logrotate) and secrets management.

# bot-mikrotik
