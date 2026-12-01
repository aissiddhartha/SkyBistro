
#!/usr/bin/env bash

# SkyBistro Azure deployment helper.
# Run from the repository root.
#
# Commands:
#   bash deploy/azure.sh preflight
#   bash deploy/azure.sh package
#   bash deploy/azure.sh deploy-code
#   bash deploy/azure.sh status
#   bash deploy/azure.sh scale-out
#   bash deploy/azure.sh scale-in
#   bash deploy/azure.sh health
#
# Resource provisioning and secret configuration are
# performed separately to support verification and evidence.
# This script never automatically deletes cloud resources.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

RG="${RG:-rg-skybistro}"
LOCATION="${LOCATION:-newzealandnorth}"
PLAN="${PLAN:-plan-skybistro}"
PACKAGE="${PACKAGE:-../skybistro-azure.zip}"

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Missing required command: $1"
    exit 1
  }
}

require_app() {
  if [[ -z "${APP:-}" ]]; then
    echo "Set APP to your Azure Web App name."
    exit 1
  fi
}

preflight() {
  need az
  need git
  need node
  need npm
  need curl

  echo "=== Azure subscription ==="

  az account show \
    --query "{subscription:name,state:state}" \
    -o table

  echo "=== Local runtime ==="

  node --version
  npm --version

  echo "=== Selected region ==="

  az account list-locations \
    --query "[?name=='${LOCATION}'].{name:name,displayName:displayName}" \
    -o table

  echo "=== Resource providers ==="

  for provider in \
    Microsoft.Web \
    Microsoft.DBforPostgreSQL \
    Microsoft.KeyVault \
    Microsoft.Storage \
    Microsoft.Compute \
    Microsoft.Network \
    Microsoft.Insights
  do
    az provider show \
      --namespace "$provider" \
      --query "{provider:namespace,state:registrationState}" \
      -o table
  done

  echo "Preflight completed."
  echo "Regional SKU availability must be checked separately."
}

package_code() {
  need git

  if [[ -n "$(git status --porcelain)" ]]; then
    echo "Working tree is not clean."
    echo "Commit the final application changes first."
    exit 1
  fi

  echo "Packaging committed application source..."

  git archive \
    --format=zip \
    --output="$PACKAGE" \
    HEAD

  echo "Package created: $PACKAGE"

  echo "Git revision:"
  git rev-parse --short HEAD
}

deploy_code() {
  need az
  require_app

  package_code

  echo "Deploying application to Azure..."

  az webapp deploy \
    --resource-group "$RG" \
    --name "$APP" \
    --src-path "$PACKAGE" \
    --type zip \
    --clean true \
    --restart true \
    -o none

  echo "Deployment command completed."
  echo "Run the health check to verify application startup."
}

show_status() {
  need az
  require_app

  echo "=== App Service ==="

  az webapp show \
    --resource-group "$RG" \
    --name "$APP" \
    --query "{name:name,state:state,httpsOnly:httpsOnly,host:defaultHostName}" \
    -o table

  echo "=== App Service Plan ==="

  az appservice plan show \
    --resource-group "$RG" \
    --name "$PLAN" \
    --query "{name:name,sku:sku.name,instances:sku.capacity}" \
    -o table
}

scale_out() {
  need az

  az appservice plan update \
    --resource-group "$RG" \
    --name "$PLAN" \
    --number-of-workers 2 \
    --query "{sku:sku.name,instances:sku.capacity}" \
    -o table

  echo "Requested two instances."
  echo "Verify instance readiness before performance testing."
}

scale_in() {
  need az

  az appservice plan update \
    --resource-group "$RG" \
    --name "$PLAN" \
    --number-of-workers 1 \
    --query "{sku:sku.name,instances:sku.capacity}" \
    -o table

  echo "Requested one instance."
}

health_check() {
  need az
  need curl
  require_app

  HOST="$(az webapp show \
    --resource-group "$RG" \
    --name "$APP" \
    --query defaultHostName \
    -o tsv)"

  echo "=== Application health ==="

  curl --fail --silent --show-error \
    --max-time 30 \
    "https://${HOST}/api/health"

  echo

  echo "=== Instance identification ==="

  curl --fail --silent --show-error \
    --max-time 30 \
    "https://${HOST}/api/instance"

  echo
}

case "${1:-}" in
  preflight)
    preflight
    ;;
  package)
    package_code
    ;;
  deploy-code)
    deploy_code
    ;;
  status)
    show_status
    ;;
  scale-out)
    scale_out
    ;;
  scale-in)
    scale_in
    ;;
  health)
    health_check
    ;;
  *)
    echo "Usage: bash deploy/azure.sh COMMAND"
    echo
    echo "Commands:"
    echo "  preflight"
    echo "  package"
    echo "  deploy-code"
    echo "  status"
    echo "  scale-out"
    echo "  scale-in"
    echo "  health"
    exit 1
    ;;
esac
