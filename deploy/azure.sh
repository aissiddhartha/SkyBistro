#!/usr/bin/env bash
# SkyBistro on Azure: App Service (PaaS) + Azure Database for PostgreSQL Flexible Server.
# Run from the project root in Azure Cloud Shell (bash) or any shell with `az login` done.
#
#   ./deploy/azure.sh deploy       create everything and deploy the app   (~10 min)
#   ./deploy/azure.sh redeploy     push new code only
#   ./deploy/azure.sh status       show plan size, instance count, URL
#   ./deploy/azure.sh scale-out    MANUAL horizontal scaling: 1 -> 3 instances
#   ./deploy/azure.sh scale-in     back to 1 instance
#   ./deploy/azure.sh autoscale    create CPU-based AUTO scaling rules (1-3 instances)
#   ./deploy/azure.sh scale-up     VERTICAL scaling: S1 -> S2 (bigger machine)
#   ./deploy/azure.sh scale-down   back to S1
#   ./deploy/azure.sh cleanup      DELETE the resource group (do this right after recording!)
#
# Autoscale needs the Standard (S1) tier or higher; Basic only supports manual scaling.
set -euo pipefail

RG="${RG:-rg-skybistro}"
LOCATION="${LOCATION:-australiaeast}"        # use a region your subscription allows
PLAN="plan-skybistro"
DB_NAME="skybistro"
DB_ADMIN="skyadmin"
STATE_FILE="$(dirname "$0")/.azure-state"

need() { command -v "$1" >/dev/null || { echo "Missing required command: $1"; exit 1; }; }
need az

load_state() { [ -f "$STATE_FILE" ] && source "$STATE_FILE" || { echo "No state file. Run: $0 deploy"; exit 1; }; }

deploy_code() {
  echo ">> Packaging and deploying code"
  local zip="/tmp/skybistro-$$.zip"
  rm -f "$zip"
  zip -qr "$zip" . -x "node_modules/*" ".env" ".git/*" "deploy/.azure-state" "docs/*"
  az webapp deploy -g "$RG" -n "$APP" --src-path "$zip" --type zip --clean true
  rm -f "$zip"
}

case "${1:-}" in
deploy)
  need zip; need openssl; need curl; need npm
  SUFFIX="$(openssl rand -hex 3)"
  APP="skybistro-$SUFFIX"
  PG="skybistro-pg-$SUFFIX"
  PG_PASS="$(openssl rand -hex 12)Aa1"
  JWT_SECRET="$(openssl rand -hex 32)"
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -hex 6)Aa1!}"

  echo ">> Registering resource providers (one-off, can take a minute)"
  az provider register --namespace Microsoft.Web --wait
  az provider register --namespace Microsoft.DBforPostgreSQL --wait
  az provider register --namespace Microsoft.Insights --wait

  echo ">> Resource group $RG in $LOCATION"
  az group create -n "$RG" -l "$LOCATION" -o none

  echo ">> PostgreSQL Flexible Server $PG (Burstable B1ms) - takes ~5 minutes"
  az postgres flexible-server create -g "$RG" -n "$PG" -l "$LOCATION" \
    --admin-user "$DB_ADMIN" --admin-password "$PG_PASS" \
    --sku-name Standard_B1ms --tier Burstable --storage-size 32 --version 16 \
    --public-access 0.0.0.0 --yes -o none     # 0.0.0.0 = allow Azure services
  az postgres flexible-server db create -g "$RG" -s "$PG" -n "$DB_NAME" -o none

  MYIP="$(curl -s https://api.ipify.org)"
  echo ">> Allowing your IP ($MYIP) so we can run the SQL setup from here"
  az postgres flexible-server firewall-rule create -g "$RG" -s "$PG" -n my-ip \
    --start-ip-address "$MYIP" --end-ip-address "$MYIP" -o none

  DB_HOST="$PG.postgres.database.azure.com"
  DATABASE_URL="postgres://$DB_ADMIN:$PG_PASS@$DB_HOST:5432/$DB_NAME"   # no sslmode here: DB_SSL=true handles TLS

  echo ">> Creating tables and sample data (db/schema.sql + db/seed.sql)"
  [ -d node_modules ] || npm install --omit=dev --no-audit --no-fund
  DATABASE_URL="$DATABASE_URL" DB_SSL=true ADMIN_PASSWORD="$ADMIN_PASSWORD" node scripts/init-db.js

  echo ">> App Service plan (Linux, S1) and web app (Node 22)"
  az appservice plan create -g "$RG" -n "$PLAN" --is-linux --sku S1 -o none
  az webapp create -g "$RG" -p "$PLAN" -n "$APP" --runtime "NODE|22-lts" -o none
  az webapp update -g "$RG" -n "$APP" --https-only true --client-affinity-enabled false -o none
  az webapp config appsettings set -g "$RG" -n "$APP" -o none --settings \
    NODE_ENV=production DATABASE_URL="$DATABASE_URL" DB_SSL=true DB_POOL_MAX=10 \
    JWT_SECRET="$JWT_SECRET" ENABLE_LOAD_TEST=true SCM_DO_BUILD_DURING_DEPLOYMENT=true
  az webapp config set -g "$RG" -n "$APP" --generic-configurations '{"healthCheckPath": "/api/health"}' -o none || \
    echo "(health check path not set; set it in Portal > App > Health check)"

  printf 'RG=%q\nAPP=%q\nPG=%q\nDB_HOST=%q\nADMIN_PASSWORD=%q\n' "$RG" "$APP" "$PG" "$DB_HOST" "$ADMIN_PASSWORD" > "$STATE_FILE"
  deploy_code

  echo
  echo "=============================================================="
  echo " Deployed:  https://$APP.azurewebsites.net"
  echo " Staff login:  admin / $ADMIN_PASSWORD     Demo customer: demo / Demo@12345"
  echo " Check it:  ADMIN_PASSWORD='$ADMIN_PASSWORD' node scripts/smoke-test.js https://$APP.azurewebsites.net"
  echo " IMPORTANT: run '$0 cleanup' when you finish to stop charges."
  echo "=============================================================="
  ;;
redeploy) load_state; deploy_code ;;
status)
  load_state
  az appservice plan show -g "$RG" -n "$PLAN" --query "{sku:sku.name, instances:sku.capacity, status:status}" -o table
  echo "URL: https://$APP.azurewebsites.net"
  ;;
scale-out)
  load_state; az appservice plan update -g "$RG" -n "$PLAN" --number-of-workers 3 -o table ;;
scale-in)
  load_state; az appservice plan update -g "$RG" -n "$PLAN" --number-of-workers 1 -o table ;;
autoscale)
  load_state
  az monitor autoscale create -g "$RG" --resource "$PLAN" --resource-type Microsoft.Web/serverfarms \
    --name autoscale-skybistro --min-count 1 --max-count 3 --count 1 -o none
  # Demo-friendly thresholds so scaling happens within a few minutes. Use 70%/30% for real traffic.
  az monitor autoscale rule create -g "$RG" --autoscale-name autoscale-skybistro \
    --condition "CpuPercentage > 50 avg 1m" --scale out 1 --cooldown 2 -o none
  az monitor autoscale rule create -g "$RG" --autoscale-name autoscale-skybistro \
    --condition "CpuPercentage < 25 avg 5m" --scale in 1 --cooldown 5 -o none
  echo "Autoscale on (1-3 instances). Drive load with:"
  echo "  node scripts/loadtest.js https://$APP.azurewebsites.net 300 20"
  echo "Watch: Portal > App Service plan > Scale out (App Service plan) > Run history"
  ;;
scale-up)
  load_state; az appservice plan update -g "$RG" -n "$PLAN" --sku S2 -o table ;;
scale-down)
  load_state; az appservice plan update -g "$RG" -n "$PLAN" --sku S1 -o table ;;
cleanup)
  load_state
  read -r -p "Delete resource group $RG and EVERYTHING in it? (yes/no) " ans
  [ "$ans" = "yes" ] && az group delete -n "$RG" --yes --no-wait && rm -f "$STATE_FILE" && echo "Deletion started."
  ;;
*) sed -n '2,16p' "$0" ;;
esac