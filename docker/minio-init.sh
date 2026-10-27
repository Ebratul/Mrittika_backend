#!/bin/sh
# One-shot setup run by the minio-init compose service with MinIO's root credentials: creates the media
# bucket and, when the API has credentials of its own, a MinIO user that can only touch that bucket.
# Safe to run on every start: each step leaves existing state as it is.
set -eu

: "${MINIO_ROOT_USER:?}" "${MINIO_ROOT_PASSWORD:?}" "${S3_ACCESS_KEY:?}" "${S3_SECRET_KEY:?}"
MINIO_URL="${MINIO_URL:-http://minio:9000}"
S3_BUCKET="${S3_BUCKET:-mrittika-media}"
POLICY_NAME="${S3_BUCKET}-rw"
# mc keeps its alias file under the home directory, which the image's user may not own.
export MC_CONFIG_DIR=/tmp/.mc

mc alias set root "$MINIO_URL" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mb --ignore-existing "root/$S3_BUCKET"

if [ "$S3_ACCESS_KEY" = "$MINIO_ROOT_USER" ]; then
  echo "minio-init: the API signs with the root user; set S3_ACCESS_KEY to a separate user in production"
  exit 0
fi

# The API checks and creates the bucket, sets its anonymous-read policy on startup, and writes and deletes
# image variants. Nothing else: no other bucket, no admin API.
policy_file=/tmp/media-policy.json
cat >"$policy_file" <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:CreateBucket",
        "s3:GetBucketLocation",
        "s3:GetBucketPolicy",
        "s3:ListBucket",
        "s3:PutBucketPolicy"
      ],
      "Resource": ["arn:aws:s3:::${S3_BUCKET}"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:DeleteObject", "s3:GetObject", "s3:PutObject"],
      "Resource": ["arn:aws:s3:::${S3_BUCKET}/*"]
    }
  ]
}
JSON

mc admin policy create root "$POLICY_NAME" "$policy_file" >/dev/null
# Adding an existing user updates its secret key, so rotating S3_SECRET_KEY only needs a restart.
mc admin user add root "$S3_ACCESS_KEY" "$S3_SECRET_KEY" >/dev/null
# The image has no grep; match the policy name in the JSON answer instead.
case "$(mc admin user info root "$S3_ACCESS_KEY" --json)" in
  *"${POLICY_NAME}"*) ;;
  *) mc admin policy attach root "$POLICY_NAME" --user "$S3_ACCESS_KEY" >/dev/null ;;
esac
echo "minio-init: bucket $S3_BUCKET ready; user $S3_ACCESS_KEY limited to it"
