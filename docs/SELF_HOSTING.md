# Self-hosting Open Chords (SQLite + Node + Caddy)

Open Chords is served from the Hermes host at **https://open-chords.duckdns.org** — no Vercel, no DynamoDB.

## Layout

| Piece | Where | Notes |
| --- | --- | --- |
| Frontend (static build) | `/var/www/open-chords` | published by `scripts/deploy.sh` |
| API (Node HTTP + SQLite) | `server/app.mjs` | systemd unit `open-chords-api`, listens `127.0.0.1:9311` |
| Database | `/home/hermes/data/open-chords/open-chords.sqlite` | WAL mode, single file |
| Reverse proxy + TLS | Caddy (`/etc/caddy/Caddyfile`) | `/api/*` → `127.0.0.1:9311`, everything else → static with SPA fallback |
| Env / secrets | `/home/hermes/.config/open-chords.env` | `JWT_SECRET`, `OPEN_CHORDS_DB`, `PORT` (chmod 600) |
| Backups | `/home/hermes/backups/open-chords/` | daily 03:30 systemd timer, keeps 14 days |
| DuckDNS keepalive | `open-chords-duckdns.timer` | refreshes the record every 15 min using `~/.hermes/duckdns-token` |

## Schema

- `songs(songId PK, userId, ownerEmail, title, artist, content, youtubeId, type, collection, sourceUrl, extra JSON, createdAt, updatedAt)`
- `users(email PK, userId UNIQUE, passwordHash, role, createdAt, resetToken, resetExpiry)`
- `collections(collectionId PK, userId, ownerEmail, name, description, visibility, songIds JSON, createdAt, updatedAt)`
- `recordings(id PK, songId, userId, ownerEmail, title, mime, size, createdAt)` — audio files live in `~/data/open-chords/recordings/<id>` and are served at `/api/recordings/<id>/file` (Range supported). Uploads are base64 JSON to `POST /api/songs/:id/recordings` (any signed-in user, max 20 MB); deletes are owner/admin only.

Passwords stay scrypt (`salt:key`), so hashes migrated from DynamoDB verify unchanged.

## Deploy

```bash
./scripts/deploy.sh          # build + rsync dist to /var/www/open-chords
sudo systemctl restart open-chords-api   # after server/ changes
```

## Migration source

`server/migrate.mjs <dynamodb-export.json>` imported the old DynamoDB tables
(export kept in `~/documents/open-chords-migration/dynamodb-export.json`).

## API surface (same routes as the old Vercel functions)

- `GET /api/health`
- `GET/POST /api/songs`, `GET/PUT/DELETE /api/songs/:id`
- `GET/POST /api/songs/:id/recordings`, `GET /api/recordings/:id/file`, `DELETE /api/recordings/:id`
- `GET/POST /api/collections`, `GET/PUT/DELETE /api/collections/:id`
- `POST /api/auth/signup|signin|change-password|forgot-password|reset-password`, `GET /api/auth/me`
- `GET /api/admin/users`, `GET/DELETE /api/admin/songs`, `DELETE /api/admin/delete-user`, `PATCH /api/admin/update-role`, `POST /api/admin/reset-password`

Differences from the Vercel version: `ownerEmail` is only returned to the owner
or an admin, and `forgot-password` never returns the reset token (an admin
resets passwords from the admin panel until an email channel is wired up).
