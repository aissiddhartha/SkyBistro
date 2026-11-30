# SkyBistro

Restaurant web app for SOFT807 Assessment 1, Task 2: customers browse the menu, order food and book tables;
staff manage the menu, orders and reservations. Node.js + Express, PostgreSQL, plain HTML/CSS/JS.

## What is in the box

| Area | Details |
|---|---|
| Customer features | Menu with category filter, cart, registration and login, order placing (login required, order kept while logging in), table booking (tables 1-10, from/until time, no double-booking), personal dashboard with staff notes, cancel pending orders/bookings |
| Staff portal | Overview stats, menu CRUD (incl. sold-out toggle), order status workflow, accept/reject reservations with notes |
| Database | PostgreSQL, 5 tables with constraints and indexes: `db/schema.sql`; sample data (menu, `admin` and `demo` accounts): `db/seed.sql` |
| Security | bcrypt password hashing, JWT login, role checks on every staff route, prices calculated on the server, input validation, parameterised SQL, rate limiting, Helmet headers/CSP, XSS-safe rendering |
| Cloud readiness | Environment-variable config, `/api/health`, graceful shutdown, stateless (no local files) so it can scale to many instances, `Dockerfile` |
| Scaling demo | With `ENABLE_LOAD_TEST=true`: `/api/instance` shows which instance answered, `/api/load` burns CPU on demand, `scripts/loadtest.js` drives it |
| Deployment | `deploy/azure.sh` (App Service + PostgreSQL, manual/auto/vertical scaling) and `deploy/cloudrun.sh` (Google Cloud Run, manual/auto/vertical scaling) |

## Run locally

```bash
npm install
cp .env.example .env          # edit DATABASE_URL (and JWT_SECRET)
npm run db:init               # runs db/schema.sql + db/seed.sql (creates tables, menu, users admin and demo)
npm start                     # http://localhost:3000
npm run smoke                 # API test (auth, orders, bookings, staff routes) against the running app
```

Default logins after `db:init`: staff `admin` / `Admin@12345`, customer `demo` / `Demo@12345`
(set `ADMIN_PASSWORD` / `DEMO_PASSWORD` before `db:init` to use other passwords).

You can also run only the SQL: `psql "$DATABASE_URL" -f db/schema.sql -f db/seed.sql`.

## Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. **Do not add `sslmode=` to it**; use `DB_SSL` instead |
| `DB_SSL` | `true` for cloud databases (Azure, Cloud SQL, Neon) |
| `DB_POOL_MAX` | Connections per instance (default 10). Total = instances x this, keep it under the DB limit |
| `JWT_SECRET` | Required when `NODE_ENV=production` |
| `ENABLE_LOAD_TEST` | `true` exposes `GET /api/load` and `GET /api/instance` for the scaling demo. Turn off afterwards |
| `PORT`, `CORS_ORIGIN` | Port (set by the platform) and optional allowed origins |

## API summary

| Method and path | Access |
|---|---|
| `POST /api/register`, `POST /api/login`, `GET /api/me` | public / token |
| `GET /api/menu` | public |
| `POST/PUT/DELETE /api/menu[/:id]` | staff |
| `POST /api/orders` | logged-in customer; server prices the order |
| `GET /api/orders` | token: staff see all, customers see their own |
| `PATCH /api/orders/:id` (status) / `PATCH /api/orders/:id/cancel` | staff / owner |
| `GET /api/reservations/booked?date=` | public (booked slots only, no personal data) |
| `POST /api/reservations`, `GET /api/reservations` | public / token |
| `PATCH /api/reservations/:id` (status+notes) / `.../cancel` | staff / owner |
| `GET /api/admin/stats` | staff |
| `GET /api/health` | public |

## Deploy to Azure (primary platform)

Needs the Azure CLI (`az login`) plus `zip`, `openssl`, `curl`, `node`. Azure Cloud Shell (bash) has all of them.
Pick a region your student subscription allows with `LOCATION=... ./deploy/azure.sh deploy` if the default fails.

```bash
./deploy/azure.sh deploy      # ~10 min: PostgreSQL + App Service (S1) + app + SQL setup. Prints URL and logins
node scripts/smoke-test.js https://<your-app>.azurewebsites.net
```

Scaling commands for the demo and screenshots:

```bash
./deploy/azure.sh scale-out   # manual horizontal scaling 1 -> 3 instances
./deploy/azure.sh scale-in
./deploy/azure.sh autoscale   # CPU rule: >50% for 1 min adds an instance (max 3); <25% for 5 min removes one
node scripts/loadtest.js https://<your-app>.azurewebsites.net 3000 40 300     # drive CPU
./deploy/azure.sh scale-up    # vertical scaling S1 -> P1V3
./deploy/azure.sh scale-down
./deploy/azure.sh cleanup     # delete everything straight after recording
```

Why this scales cleanly: sessions are JWTs (no server memory), nothing is written to local disk, and ARR affinity is
switched off so the load balancer spreads requests; `/api/instance` then shows several different instance names.

## Deploy to the second cloud platform (Google Cloud Run)

Run in Google Cloud Shell (or any shell with `gcloud`). Needs a project with billing enabled and a cloud PostgreSQL
(for example the free Neon database) that has been prepared once with `DATABASE_URL=... DB_SSL=true npm run db:init`.

```bash
export PROJECT=<gcp-project-id>
export DATABASE_URL='postgres://user:pass@host/dbname'
./deploy/cloudrun.sh deploy          # builds the Dockerfile, deploys, auto scaling 0-5 instances
./deploy/cloudrun.sh manual-scale    # fixed at 3 instances
./deploy/cloudrun.sh auto-scale      # back to 0-5 instances
./deploy/cloudrun.sh scale-up        # vertical: 2 vCPU / 1 GiB
./deploy/cloudrun.sh cleanup         # delete the service
```

Any other Docker host also works using the included `Dockerfile`.

## Project layout

```
server.js            app setup, security middleware, health and scaling-demo endpoints
src/routes.js        all API routes      src/validate.js  input checks
src/auth.js          JWT + role checks   src/db.js        PostgreSQL pool
db/                  schema.sql, seed.sql
scripts/             init-db, smoke-test, loadtest
public/              index.html, style.css, app.js (no inline scripts)
deploy/              azure.sh, cloudrun.sh      Dockerfile
docs/                DEMO_AND_RUBRIC.md
```