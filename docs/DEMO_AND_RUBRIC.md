# Demo script and requirement checklist (SOFT807 A1, Task 2)

Built from the requirements summary for the brief: web app on Azure plus a second cloud platform, cloud database with
SQL script, manual and automatic scaling, report, and a 25-30 minute demo recording. **Check each row against the
official marking rubric and tick it off yourself.**

| Requirement | Where it is met | Evidence to show |
|---|---|---|
| Real client application (restaurant) | Menu, ordering, reservations, staff portal | Walk through customer and staff flows |
| Any tech stack allowed | Node.js/Express + PostgreSQL | State the stack and why |
| Deployed on Azure | `deploy/azure.sh deploy` (App Service) | Portal overview + live URL |
| Second cloud platform | Render or Cloud Run | Second URL working, same features |
| Cloud database | Azure Database for PostgreSQL Flexible Server | Portal blade, connection from app |
| SQL script | `db/schema.sql`, `db/seed.sql` | Open files, run them or show `db:init` output |
| Manual scaling | `scale-out` (1 to 3 instances) | Portal "Scale out" page, Scaling Lab shows 3 instance IDs |
| Auto scaling | `autoscale` + `loadtest.js` | Autoscale rule, run history, instance count rising |
| Vertical scaling | `scale-up` / `scale-down` | Portal "Scale up" page, S1 to P1V3 |
| Security and quality | Hashing, roles, validation, health check | Mention in demo; show failed unauthorised call |
| Reports and APA references | Written separately | Cite Microsoft docs, scaling and PostgreSQL sources |
| AI use attribution | Required by the assessment rules | Add an acknowledgement in the report for any AI-assisted work |

## Suggested 25-30 minute recording

1. (2 min) Brief, stack and architecture diagram: browser, App Service instances, PostgreSQL, second platform.
2. (4 min) Customer flow: browse, filter, order, book table, register, dashboard.
3. (4 min) Staff flow: menu CRUD, move order status, accept reservation with a note, show customer sees the note.
4. (3 min) Database: Azure portal, run `schema.sql`, show tables and rows (psql or Azure Data Studio / pgAdmin).
5. (3 min) Azure deployment tour: resource group, plan, web app settings, health check.
6. (4 min) Manual scaling: scale out to 3, Scaling Lab "Send 30 requests", several instance IDs. Scale in.
7. (5 min) Auto scaling: show rule, start `loadtest.js`, watch instance count rise in run history/metrics.
8. (2 min) Vertical scaling: S1 to P1V3 in the portal, explain trade-offs vs horizontal.
9. (3 min) Second cloud: same app on Render or Cloud Run, compare scaling model and cost.
10. (1 min) Clean up: `./deploy/azure.sh cleanup`.

Tips: rehearse once with `ENABLE_LOAD_TEST=true`; autoscale needs about 5-10 minutes to react, so start the load test
before the section and talk through the rules while it runs. Delete the resource group right after recording to save credits.
