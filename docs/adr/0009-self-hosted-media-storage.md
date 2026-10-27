# 0009. Self-hosted media storage

- Status: Accepted
- Date: 2026-10-27

## Context

The site shows product photos, hero banners and gallery albums. The first plan used Cloudinary with signed
direct uploads. The owner decided against a third-party image host: photos must live on infrastructure the
business runs, next to the database, and be backed up with it. The API runs in Docker on one server, so the
storage must also run there, and a later move to a managed S3 bucket should not change any code.

## Decision

- **Storage behind one interface.** `StorageProvider` (`src/modules/media/storage.provider.ts`) has `put`,
  `delete`, `publicUrl`, `ensureReady` and `isConfigured`. `STORAGE_DRIVER` picks the implementation:
  - `minio` (default): MinIO in docker-compose, S3 API with path-style URLs. On startup the API creates the
    bucket if it is missing and sets a policy that lets anyone read objects (`s3:GetObject`), never list or
    write them.
  - `s3`: any S3-compatible bucket (AWS, Cloudflare R2, Backblaze). The bucket and its public read access are
    set up outside the API.
  - `local`: files under `MEDIA_LOCAL_DIR`, served by the API at `/media`. Only for development without Docker.
- **Uploads go through the API.** Admin routes take `multipart/form-data` with one `file` field, at most 5 MB.
  The API checks the type from the file's first bytes (JPEG, PNG or WebP; the file name and `Content-Type` are
  ignored), applies the EXIF orientation, strips all metadata (GPS, camera) and writes WebP variants 400, 800
  and 1600 px wide (`withoutEnlargement`, quality 80, at most 40 megapixels decoded). If any write fails, the
  variants already written are deleted.
- **The database stores keys, not URLs.** Image rows keep `storageKey` (`<folder>/<ownerId>/<uuid>`) plus the
  width and height of the largest variant. Objects are `<storageKey>/<width>.webp`. Responses build
  `url` (800 px) and `variants[]` from `MEDIA_PUBLIC_BASE_URL`, so a CDN or domain change needs no migration.
  Deleting an image deletes all its variants.
- **Objects never change.** Every upload gets a new key, so objects are sent with
  `Cache-Control: public, max-age=31536000, immutable`.
- **Configuration**: `STORAGE_DRIVER`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`,
  `MEDIA_PUBLIC_BASE_URL`, `MEDIA_LOCAL_DIR`. Without them upload routes answer 503 `MEDIA_NOT_CONFIGURED` in
  development; production refuses to boot.
- **Image**: MinIO stopped publishing community images on Docker Hub, and the Bitnami image is frozen at a 2025
  release. docker-compose uses Chainguard's MinIO build, pinned by digest (release 2026-10-23); it ships `mc`,
  which the healthcheck uses. The e2e suite runs the same image through Testcontainers.
- **Dependencies**: `@aws-sdk/client-s3` 3.1150.0 (S3 API for MinIO and S3) and `sharp` 0.35.5 (decoding,
  resizing, WebP). `cloudinary` is not installed.

## Consequences

- Photos stay on the business's own server and in its backups. Phase 15 must back up the `miniodata` volume
  together with the database, or restored rows will point at missing files.
- The API does the image processing: a 5 MB upload costs about a second of CPU. Admin uploads are rare, so this
  is fine on one server; bulk imports should go through a script, not the HTTP route.
- The bucket is public-read for everything in it. Nothing private (invoices, receipts) may be stored in this
  bucket; Phase 6+ documents get their own private bucket or are generated on request.
- Public pages fetch images straight from MinIO (or the CDN in front of it) at `MEDIA_PUBLIC_BASE_URL`. The
  frontend uses a next/image loader that picks the nearest variant width (Phase 8).
- Moving to a managed bucket is a config change plus copying the objects (`mc mirror`); keys stay the same.
