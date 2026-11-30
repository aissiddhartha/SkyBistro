#!/usr/bin/env bash
# SkyBistro on the second cloud platform: Google Cloud Run (serverless containers).
# Run from the project root in Google Cloud Shell (bash, gcloud already logged in) or any shell with gcloud.
#
#   ./deploy/cloudrun.sh deploy        build the container and deploy it (auto scaling 0-5 instances)
#   ./deploy/cloudrun.sh status        show instances limits, CPU/memory and URL
#   ./deploy/cloudrun.sh manual-scale  MANUAL horizontal scaling: fixed at 3 instances (min = max = 3)
#   ./deploy/cloudrun.sh auto-scale    AUTO scaling again: 0 to 5 instances, 20 requests per instance
#   ./deploy/cloudrun.sh scale-up      VERTICAL scaling: 2 vCPU / 1 GiB per instance
#   ./deploy/cloudrun.sh scale-down    back to 1 vCPU / 512 MiB
#   ./deploy/cloudrun.sh cleanup       delete the Cloud Run service
#
# Needed once before `deploy`:
#   export PROJECT=<your-gcp-project-id>
#   export DATABASE_URL='postgres://user:pass@host/dbname'   (your cloud PostgreSQL, e.g. Neon; do not add sslmode here)
# The database must already have the tables: run  DATABASE_URL=... DB_SSL=true npm run db:init  once.
set -euo pipefail

REGION="${REGION:-australia-southeast1}"
SERVICE="skybistro"
: "${PROJECT:?Set PROJECT (your GCP project id)}"
gcloud config set project "$PROJECT" >/dev/null

case "${1:-deploy}" in
deploy)
  : "${DATABASE_URL:?Set DATABASE_URL}"
  gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
  # Env vars go in a temp YAML file so special characters in the URL (commas etc.) are safe.
  ENVFILE="$(mktemp)"; trap 'rm -f "$ENVFILE"' EXIT
  cat > "$ENVFILE" <<YAML
NODE_ENV: "production"
DB_SSL: "true"
DB_POOL_MAX: "5"
ENABLE_LOAD_TEST: "true"
JWT_SECRET: "$(openssl rand -hex 32)"
DATABASE_URL: "$DATABASE_URL"
YAML
  gcloud run deploy "$SERVICE" --source . --region "$REGION" --allow-unauthenticated --quiet \
    --min-instances 0 --max-instances 5 --concurrency 20 --cpu 1 --memory 512Mi \
    --env-vars-file "$ENVFILE"
  echo "URL: $(gcloud run services describe "$SERVICE" --region "$REGION" --format 'value(status.url)')"
  ;;
status)
  gcloud run services describe "$SERVICE" --region "$REGION" \
    --format 'yaml(status.url, spec.template.metadata.annotations, spec.template.spec.containerConcurrency, spec.template.spec.containers[0].resources)'
  ;;
manual-scale)
  gcloud run services update "$SERVICE" --region "$REGION" --min-instances 3 --max-instances 3 --quiet
  ;;
auto-scale)
  gcloud run services update "$SERVICE" --region "$REGION" --min-instances 0 --max-instances 5 --concurrency 20 --quiet
  echo "Drive load with:  node scripts/loadtest.js <service-url> 3000 40 300"
  ;;
scale-up)
  gcloud run services update "$SERVICE" --region "$REGION" --cpu 2 --memory 1Gi --quiet ;;
scale-down)
  gcloud run services update "$SERVICE" --region "$REGION" --cpu 1 --memory 512Mi --quiet ;;
cleanup)
  gcloud run services delete "$SERVICE" --region "$REGION" --quiet ;;
*) sed -n '2,14p' "$0" ;;
esac