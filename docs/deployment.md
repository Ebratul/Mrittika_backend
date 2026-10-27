# Deployment

How to run Mrittika in production on one VPS with Docker Compose: the API, Postgres, Redis, MinIO, the website,
Nginx and Let's Encrypt. Files: [`docker-compose.prod.yml`](../docker-compose.prod.yml),
[`deploy/nginx/mrittikacateringservice.conf`](../deploy/nginx/mrittikacateringservice.conf),
[`scripts/backup.sh`](../scripts/backup.sh), [`scripts/restore.sh`](../scripts/restore.sh),
[`docker/minio-init.sh`](../docker/minio-init.sh).

```
Internet ─▶ Nginx :80/:443 ─┬─▶ frontend:3000   mrittikacateringservice.com (www → apex)
                            ├─▶ api:4000        api.mrittikacateringservice.com
                            └─▶ minio:9000      media.mrittikacateringservice.com/mrittika-media/… (GET only)
api ─▶ postgres:5432, redis:6379, minio:9000    (private network, no published ports)
```

## Before go-live

The API refuses to start in production with the console SMS provider (it would log one-time codes), and no
real SMS gateway is integrated yet because the owner has not chosen one. Add the provider (a new
`SMS_PROVIDER` value and its keys) before the first production start.

## VPS prerequisites

- Ubuntu 24.04 LTS (or Debian 13), 2 vCPU, 4 GB RAM, 40 GB SSD. PDF rendering and image processing are the
  memory peaks; the API caps both (docs/SECURITY.md).
- Docker Engine 27+ with the Compose plugin (`docker compose version` ≥ 2.24, for `env_file.required`).
- Firewall: allow 22, 80 and 443 only (`ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable`). The stack
  publishes no other port.
- A deploy user in the `docker` group; the stack lives in `/opt/mrittika`.
- Time zone does not matter (the API works in Asia/Dhaka internally); keep NTP on.
- Images are public on GHCR once the packages are made public; for private packages run
  `docker login ghcr.io` with a token that has `read:packages`.

## DNS

| Name                                | Type       | Value       |
| ----------------------------------- | ---------- | ----------- |
| `mrittikacateringservice.com`       | A (+ AAAA) | VPS address |
| `www.mrittikacateringservice.com`   | CNAME      | apex        |
| `api.mrittikacateringservice.com`   | A (+ AAAA) | VPS address |
| `media.mrittikacateringservice.com` | A (+ AAAA) | VPS address |

Do not proxy these through a CDN until it is set up deliberately: `TRUST_PROXY=1` assumes Nginx is the only
proxy in front of the API.

## Files on the server

```
/opt/mrittika/
  docker-compose.prod.yml
  deploy/nginx/mrittikacateringservice.conf
  docker/minio-init.sh
  scripts/backup.sh, scripts/restore.sh
  .env            API, Postgres, Redis (chmod 600)
  minio.env       MinIO root user only (chmod 600)
  frontend.env    website (chmod 600)
```

Copy them from the release tag (`git archive v1.0.0 docker-compose.prod.yml deploy docker scripts | tar -x -C
/opt/mrittika`). Generate secrets with `openssl rand -base64 48`; use only URL-safe characters
(`openssl rand -hex 24`) for passwords that end up in `DATABASE_URL` and `REDIS_URL`.

## Environment

### `.env` (API, Postgres, Redis)

Names only; `.env.example` has comments for each. The compose file sets `NODE_ENV=production`, `PORT`,
`DATABASE_URL`, `REDIS_URL`, `STORAGE_DRIVER=minio`, `S3_ENDPOINT`, `TRUST_PROXY=1` and `SWAGGER_ENABLED=false`
itself.

| Key                                                                                                     | What it is for                                                                                                |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`                                                     | Database role, password and name; also used to build `DATABASE_URL`                                           |
| `REDIS_PASSWORD`                                                                                        | Redis `requirepass`; also used to build `REDIS_URL`                                                           |
| `JWT_ACCESS_SECRET`                                                                                     | Signs access tokens (32+ characters)                                                                          |
| `OTP_PEPPER`                                                                                            | HMAC key for OTP codes and IP hashes (32+ characters)                                                         |
| `CORS_ORIGINS`                                                                                          | `https://mrittikacateringservice.com,https://www.mrittikacateringservice.com`; also the CSRF origin allowlist |
| `COOKIE_DOMAIN`                                                                                         | **`.mrittikacateringservice.com`**, so the website on the apex sees the session hint cookies the API sets     |
| `COOKIE_SECURE`                                                                                         | `true` (required in production)                                                                               |
| `SITE_URL`                                                                                              | `https://mrittikacateringservice.com`, for tracking links in messages                                         |
| `MEDIA_PUBLIC_BASE_URL`                                                                                 | `https://media.mrittikacateringservice.com/mrittika-media`, the base of every image URL                       |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`                                                                        | The API's own MinIO user (created by `minio-init`); never the root user                                       |
| `S3_BUCKET`, `S3_REGION`                                                                                | Defaults `mrittika-media`, `us-east-1`                                                                        |
| `SMS_PROVIDER` and the provider's keys                                                                  | Real SMS gateway (see "Before go-live")                                                                       |
| `EMAIL_PROVIDER`                                                                                        | `none` until an email provider is added                                                                       |
| `PDF_RENDERER`                                                                                          | `chromium` (default); `disabled` answers 503 on PDF routes                                                    |
| `QUEUE_WORKERS`                                                                                         | `true` (default): this container also sends SMS and runs the nightly jobs                                     |
| `JWT_ACCESS_TTL`, `CUSTOMER_ACCESS_TTL`, `STAFF_REFRESH_TTL`, `CUSTOMER_REFRESH_TTL`, `OTP_TTL_SECONDS` | Session lifetimes; defaults are the documented ones                                                           |
| `THROTTLE_TTL`, `THROTTLE_LIMIT`, `REQUEST_TIMEOUT_MS`, `LOG_LEVEL`, `API_PREFIX`                       | Defaults are fine                                                                                             |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                                               | Only for the first-run seed; remove them from the file afterwards                                             |
| `API_TAG`                                                                                               | Image tag to run, e.g. `1.0.0` (default `latest`); read by compose                                            |

### `minio.env`

| Key                                      | What it is for                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | MinIO's administrator. Only MinIO, `minio-init` and the backup scripts get it |

### `frontend.env` (Frontend)

The website image (`ghcr.io/muhammadmilon/mrittika-frontend`) reads these; the frontend repository's
`docs/deployment.md` describes them in detail. The compose file sets `API_URL=http://api:4000` for
server-side calls over the private network.

| Key                          | Value in production                                        | What it is for                      |
| ---------------------------- | ---------------------------------------------------------- | ----------------------------------- |
| `NEXT_PUBLIC_SITE_URL`       | `https://mrittikacateringservice.com`                      | Canonical URLs, sitemap, Open Graph |
| `NEXT_PUBLIC_API_URL`        | `https://api.mrittikacateringservice.com`                  | API base the browser calls          |
| `API_URL`                    | `http://api:4000` (set by compose)                         | API base for server-side rendering  |
| `NEXT_PUBLIC_MEDIA_BASE_URL` | `https://media.mrittikacateringservice.com/mrittika-media` | Image host (next/image allowlist)   |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | `bn`                                                       | Default language                    |
| `FRONTEND_TAG`               | e.g. `1.0.0` (read by compose, in `.env`)                  | Website image tag                   |

## First run

```bash
cd /opt/mrittika
alias dc='docker compose -f docker-compose.prod.yml'

# 1. Images
dc pull

# 2. TLS certificate (Nginx needs it to start). Port 80 must be free.
dc run --rm -p 80:80 --entrypoint certbot certbot certonly --standalone \
  -d mrittikacateringservice.com -d www.mrittikacateringservice.com \
  -d api.mrittikacateringservice.com -d media.mrittikacateringservice.com \
  --email <owner email> --agree-tos --no-eff-email
# The certbot service renews it later with --webroot through Nginx (the flag overrides standalone).

# 3. Data services, bucket and the API's MinIO user
dc up -d postgres redis minio
dc run --rm minio-init

# 4. Database: the API image migrates on every start; run it once explicitly to see the output
dc run --rm --no-deps --entrypoint ./node_modules/.bin/prisma api migrate deploy

# 5. Reference data and the first SUPER_ADMIN (created only while none exists; a rerun never resets it).
#    Never run the demo seed in production (it refuses NODE_ENV=production).
dc run --rm --no-deps -e SEED_ADMIN_EMAIL=<owner email> -e SEED_ADMIN_PASSWORD='<12+ chars>' \
  --entrypoint node api dist/prisma/seed.js

# 6. Everything else
dc up -d
dc ps            # all services healthy, minio-init exited 0
curl -fsS https://api.mrittikacateringservice.com/api/v1/health
```

Sign in at the admin with the seeded account, change the password, and create the other staff accounts from
the admin (Staff). Then fill the owner's placeholders (prices, menus, zones' delivery charges, contact numbers,
bKash/Nagad numbers) listed in `prisma/seed-data/README.md`.

If a SUPER_ADMIN locks themselves out of sign-in: `dc exec api node dist/scripts/unlock-login.js <email>`.

## Backups and restore

`scripts/backup.sh` writes `BACKUP_DIR/YYYY-MM-DD_HHMM/` with `database.dump` (`pg_dump --format=custom`),
`media/` (an `mc mirror` of the bucket) and `SHA256SUMS`, checks that the dump reads back, and deletes dated
folders older than `RETENTION_DAYS` (default 14). A failed run leaves only a `.partial` folder that the next run
removes.

Nightly at 02:30 Asia/Dhaka (`crontab -e` as the deploy user; server clock in UTC):

```cron
30 20 * * * cd /opt/mrittika && BACKUP_DIR=/var/backups/mrittika RETENTION_DAYS=14 scripts/backup.sh >> /var/log/mrittika-backup.log 2>&1
```

Copy the folder off the server too (the VPS provider's snapshot alone is not a backup), for example
`rclone sync /var/backups/mrittika remote:mrittika-backups` after the backup in the same cron line.

Restore (the API must be stopped when restoring over the live database):

```bash
dc stop api frontend
scripts/restore.sh /var/backups/mrittika/2026-10-27_2030      # asks for "yes"
dc up -d
```

To inspect a backup without touching live data, restore it into a new database and skip the media:
`RESTORE_DB=mrittika_restore_test CREATE_DB=1 SKIP_MEDIA=1 scripts/restore.sh <folder>`, then drop that
database. This was tested before the 1.0 release: a 22 MB dump (200 000 orders, 50 000 customers, 200 000
audit rows) restored in about 5 seconds with identical row counts and indexes, and a bucket mirror restored
into an emptied bucket.

## Updating

```bash
cd /opt/mrittika
# Copy changed compose/nginx/scripts files from the new tag if the release notes say so.
sed -i 's/^API_TAG=.*/API_TAG=1.1.0/; s/^FRONTEND_TAG=.*/FRONTEND_TAG=1.1.0/' .env
scripts/backup.sh                      # always back up before migrating
dc pull api frontend
dc up -d api frontend                  # the api entrypoint runs prisma migrate deploy, then starts
dc logs --tail=50 api
curl -fsS https://api.mrittikacateringservice.com/api/v1/health
```

Nginx config changes: `dc exec nginx nginx -t && dc exec nginx nginx -s reload`.

## Rollback

Migrations only move forward. To go back to the previous release:

1. If the new release ran no migration (the release notes say so): set `API_TAG`/`FRONTEND_TAG` back,
   `dc up -d api frontend`.
2. If it did: `dc stop api frontend`, restore the backup taken just before the update with
   `scripts/restore.sh`, set the tags back, `dc up -d`. Orders taken between the update and the rollback are
   lost, so check the admin order list first and re-enter them.

## Operations

- Logs: `dc logs -f api` (JSON, rotated at 5 × 20 MB per container). They can name request paths and masked
  phone numbers; keep them on the server.
- Health: `GET /api/v1/health` (database, Redis, memory) for uptime monitoring; `/api/v1/health/live` is the
  container check.
- Disk: `docker system df`; prune old images after a successful update with `docker image prune`.
