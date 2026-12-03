#!/bin/bash
set -euo pipefail

cd /var/app/current

echo "Initializing SkyBistro database..."
npm run db:init
echo "SkyBistro database initialization completed."
