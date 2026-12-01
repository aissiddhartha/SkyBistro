
# SkyBistro

Cloud-enabled restaurant management and food ordering application.

Developed for SOFT807 Cloud Applications Development,
Auckland Institute of Studies (AIS).

Originally developed for Assessment 1 and enhanced for
Assessment 3 with application-level encryption, security,
horizontal scaling, automated testing and multi-cloud
deployment preparation.

## 1. Application Features

### Customer Features

- Browse and filter restaurant menu items.
- Register and securely log in.
- Add food items to the shopping cart.
- Place food orders.
- View personal order history.
- Book restaurant tables.
- Prevent overlapping table reservations.
- View reservation status and staff notes.
- Cancel eligible orders and reservations.

### Administrator Features

- View restaurant dashboard statistics.
- Create, update and delete menu items.
- Manage item availability.
- Update customer order status.
- Accept or reject table reservations.
- Add reservation notes.
- Access authorized decrypted reservation information.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js and Express.js |
| Database | PostgreSQL |
| Authentication | JSON Web Tokens (JWT) |
| Password security | bcrypt |
| Data encryption | AES-256-GCM |
| Containerization | Docker |
| Version control | Git and GitHub |
| Primary cloud | Microsoft Azure |
| Secondary cloud | Amazon Web Services (AWS) |

## 3. Application Architecture

```text
Customer Browser
        |
        v
HTTPS / Cloud Load Balancer
        |
        v
Stateless Node.js Application Instances
        |
        v
PostgreSQL Database
```

Application instances share a database and use JWT
authentication without requiring server-side session storage.

This architecture supports horizontal scaling and
multi-cloud deployment.

## 4. Security Implementation

### Authentication and Authorization

- Password hashing using bcrypt.
- JWT-based authentication.
- Role-based access control.
- Administrator-only management endpoints.
- Customer-level data isolation.
- Server-side order price calculation.

### Application-Level Encryption

Reservation email addresses are encrypted before being
stored in PostgreSQL using AES-256-GCM.

The encryption implementation uses:

- A 256-bit encryption key.
- Randomly generated 96-bit initialization vectors.
- A 128-bit authentication tag.
- Versioned ciphertext storage.
- Integrity verification during decryption.

Authorized API requests decrypt reservation email
addresses when returning permitted information.

The database initialization script supports migration
of existing plaintext reservation email addresses.

The encryption key must remain consistent across
application instances connected to the same database.

Never replace an existing encryption key without a
controlled data migration procedure.

### Additional Security Controls

- Parameterized SQL queries.
- Input validation.
- Helmet HTTP security headers.
- API rate limiting.
- Content Security Policy.
- Environment-based secret configuration.
- TLS certificate verification for cloud databases.
- Non-root Docker container execution.
- Token-protected CPU load testing.
- Exclusion of environment files from Git and Docker.

## 5. Local Development

### Prerequisites

- Node.js 22 recommended.
- npm.
- Git.
- Docker.
- PostgreSQL 16.

### Clone the Repository

```bash
git clone https://github.com/aissiddhartha/SkyBistro.git
cd SkyBistro
npm ci
```

### Start PostgreSQL

```bash
docker run -d \
  --name skybistro-db \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=skybistro \
  -p 127.0.0.1:5433:5432 \
  -v skybistro-data:/var/lib/postgresql/data \
  postgres:16
```

These database credentials are for local development only.

### Configure Environment Variables

```bash
cp .env.example .env
```

Generate random secrets using:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Generate separate values for each secret.

Configure the following in `.env`:

- JWT_SECRET
- ENCRYPTION_KEY
- ADMIN_PASSWORD
- DEMO_PASSWORD
- LOAD_TEST_TOKEN (if CPU testing is required)

Never commit the actual `.env` file.

### Initialize the Database

```bash
npm run db:init
```

This creates database tables, inserts sample menu items,
creates or updates configured user accounts, and migrates
existing plaintext reservation emails.

The administrator username is `admin`.

The demo customer username is `demo`.

Passwords are configured through environment variables.

### Start the Application

```bash
npm start
```

Local application URL:

http://localhost:3001

## 6. Environment Variables

| Variable | Purpose |
|---|---|
| PORT | Application listening port |
| NODE_ENV | Development or production environment |
| DATABASE_URL | PostgreSQL connection string |
| DB_SSL | Enable verified TLS database connections |
| DB_CA_CERT_PATH | Optional database CA certificate |
| DB_POOL_MAX | Maximum connections per instance |
| JWT_SECRET | JWT signing secret |
| ADMIN_PASSWORD | Administrator initialization password |
| DEMO_PASSWORD | Demo customer initialization password |
| ENCRYPTION_KEY | 64-character hexadecimal AES key |
| TRUST_PROXY | Reverse-proxy configuration |
| ENABLE_LOAD_TEST | Enable protected CPU testing |
| LOAD_TEST_TOKEN | CPU load-testing authentication token |
| CORS_ORIGIN | Optional allowed cross-origin configuration |

Do not include sslmode, sslcert, sslkey or sslrootcert
parameters in DATABASE_URL when DB_SSL is enabled.

Cloud deployments must use unique, securely generated secrets.

## 7. Database

The application uses five PostgreSQL tables:

- users
- menu_items
- orders
- order_items
- reservations

Database files:

- `db/schema.sql` - Database definition and migrations.
- `db/seed.sql` - Sample restaurant menu data.

Assessment submission files:

- `submission/SQL-Script-DDL.txt`
- `submission/SQL-Script-DML.txt`

User passwords are configured through the database
initialization script rather than hardcoded in SQL.

## 8. Automated Testing

Start the application before running the tests.

### Dependency Security Audit

```bash
npm audit
```

### API Smoke Testing

```bash
node scripts/smoke-test.js http://localhost:3001
```

The smoke test covers:

- Application health and database connectivity.
- Customer registration and authentication.
- Menu retrieval.
- Order creation and validation.
- Reservation creation and conflict prevention.
- Customer data isolation.
- Role-based access control.
- Administrator menu management.
- Order and reservation status updates.
- Authorized reservation email decryption.

Smoke testing creates demonstration records.
Use a test database or assessment demonstration environment.

### Performance Testing

```bash
node scripts/loadtest.js http://localhost:3001 200 10 menu
```

Arguments:

1. Application URL.
2. Total number of requests.
3. Concurrent requests.
4. Test mode: health, menu or cpu.
5. CPU duration in milliseconds (CPU mode only).

Performance results include:

- Successful and failed requests.
- Success rate.
- Requests per second.
- Average response time.
- P50, P95 and P99 response times.
- Application instance identifiers.
- Request distribution across instances.

## 9. Local Horizontal Scaling

Open four terminals.

Terminal 1:

```bash
PORT=3001 npm start
```

Terminal 2:

```bash
PORT=3002 npm start
```

Terminal 3:

```bash
node scripts/local-balancer.js
```

Terminal 4:

```bash
node scripts/loadtest.js http://localhost:3005 200 10 menu
```

The local load balancer distributes requests between
two application instances using round-robin routing.

Both instances must use the same database,
JWT secret and encryption key.

This demonstrates local multi-instance compatibility.
Cloud scaling must be verified separately.

## 10. Docker Deployment

Build the production image:

```bash
docker build -t skybistro:production .
```

Create a dedicated Docker network if it does not exist:

```bash
docker network create skybistro-network
docker network connect skybistro-network skybistro-db
```

Start the application container:

```bash
docker run -d \
  --name skybistro-app \
  --network skybistro-network \
  --env-file .env \
  -e NODE_ENV=production \
  -e PORT=3000 \
  -e DATABASE_URL=postgresql://postgres:postgres@skybistro-db:5432/skybistro \
  -e DB_SSL=false \
  -e TRUST_PROXY=false \
  -e ENABLE_LOAD_TEST=false \
  -p 127.0.0.1:3006:3000 \
  skybistro:production
```

Verify the application:

```bash
curl http://localhost:3006/api/health
docker ps
```

Application URL:

http://localhost:3006

The production image uses Node.js 22, reproducible
dependency installation and non-root execution.

## 11. Microsoft Azure Deployment

Azure is the primary cloud platform selected for Assessment 3.

### Planned Azure Services

| Service | Purpose |
|---|---|
| Azure App Service | Application hosting and scaling |
| Azure Database for PostgreSQL | Managed relational database |
| Azure Virtual Machine | IaaS implementation |
| Azure Managed Disks | Virtual machine storage |
| Azure Virtual Network | Network infrastructure |
| Network Security Groups | Network access control |
| Azure Key Vault | Secure secret management |
| Azure Blob Storage | Private object storage |
| Azure Monitor | Resource and performance monitoring |
| Microsoft Defender Antivirus | VM antimalware protection |

### Deployment Preparation

```bash
az login
bash deploy/azure.sh preflight
```

The default deployment region is New Zealand North,
subject to subscription permissions and service availability.

Azure resources must be provisioned and configured
before deploying the application.

The deployment helper does not automatically create
or delete cloud infrastructure.

### Application Deployment

After provisioning App Service, PostgreSQL,
managed identity and Key Vault references,
initialize the cloud database using npm run db:init
with the cloud database connection and cloud secrets.

Then deploy the committed application source:

```bash
export RG=rg-skybistro
export PLAN=plan-skybistro
export APP=your-azure-web-app-name

bash deploy/azure.sh package
bash deploy/azure.sh deploy-code
bash deploy/azure.sh status
bash deploy/azure.sh health
```

The working tree must be clean before packaging.

### Azure Horizontal Scaling

```bash
bash deploy/azure.sh scale-out
```

This requests two App Service plan instances.

Verify instance readiness before performance testing:

```bash
node scripts/loadtest.js https://YOUR-APP-HOSTNAME 200 10 menu
```

Return to one instance after collecting evidence:

```bash
bash deploy/azure.sh scale-in
```

### Azure Secret Management

The planned configuration uses App Service managed
identity and native Azure Key Vault references for:

- Database connection string.
- JWT signing secret.
- Application encryption key.

No additional Key Vault client library is required.

## 12. Amazon Web Services Deployment

AWS is the secondary cloud platform selected for Assessment 3.

### Planned AWS Services

| Service | Purpose |
|---|---|
| AWS Elastic Beanstalk | Application hosting and scaling |
| Amazon EC2 | Virtual machine infrastructure |
| Amazon RDS for PostgreSQL | Managed database |
| Amazon EBS | Virtual machine storage |
| Amazon VPC | Network infrastructure |
| AWS Security Groups | Network access control |
| AWS Secrets Manager | Secret management |
| Amazon CloudWatch | Monitoring |
| Microsoft Defender Antivirus | Windows VM antimalware protection |

AWS uses the same application source code,
database schema and encryption implementation.

AWS-specific deployment documentation is maintained
separately by the AWS team member.

Azure and AWS may use separate databases and
independent encryption keys.

Instances serving the same deployment must use
consistent JWT secrets and database encryption keys.

## 13. API Endpoints

| Method and Endpoint | Access |
|---|---|
| POST /api/register | Public |
| POST /api/login | Public |
| GET /api/me | Authenticated |
| GET /api/menu | Public |
| POST /api/menu | Administrator |
| PUT /api/menu/:id | Administrator |
| DELETE /api/menu/:id | Administrator |
| POST /api/orders | Authenticated |
| GET /api/orders | Authenticated |
| PATCH /api/orders/:id | Administrator |
| PATCH /api/orders/:id/cancel | Authorized owner |
| GET /api/reservations/booked | Public |
| POST /api/reservations | Public |
| GET /api/reservations | Authenticated |
| PATCH /api/reservations/:id | Administrator |
| PATCH /api/reservations/:id/cancel | Authorized owner |
| GET /api/admin/stats | Administrator |
| GET /api/health | Public |
| GET /api/instance | Public |
| POST /api/load | Optional, token protected |

The public booked-reservations endpoint returns booking
slots without exposing customer personal information.

## 14. Project Structure

```text
SkyBistro/
├── db/
│   ├── schema.sql
│   └── seed.sql
├── deploy/
│   ├── azure.sh
│   └── cloudrun.sh
├── docs/
├── public/
│   ├── app.js
│   ├── index.html
│   └── style.css
├── scripts/
│   ├── init-db.js
│   ├── loadtest.js
│   ├── local-balancer.js
│   └── smoke-test.js
├── src/
│   ├── auth.js
│   ├── db.js
│   ├── encryption.js
│   ├── routes.js
│   └── validate.js
├── submission/
│   ├── SQL-Script-DDL.txt
│   └── SQL-Script-DML.txt
├── .dockerignore
├── .env.example
├── .gitattributes
├── .gitignore
├── Dockerfile
├── package.json
├── package-lock.json
├── README.md
└── server.js
```

The Cloud Run deployment script is retained as a
legacy Assessment 1 artifact and is not the selected
Assessment 3 secondary cloud deployment method.

## 15. Cloud Cost Management

- Use the smallest suitable supported service tiers.
- Configure budget alerts.
- Scale out only during required demonstrations.
- Scale back after collecting performance evidence.
- Deallocate unused virtual machines where appropriate.
- Review database, disk and storage charges.
- Confirm marking requirements before deleting resources.

Budget alerts do not automatically prevent cloud charges.

## 16. Assessment 3 Enhancements

- AES-256-GCM application-level encryption.
- Migration of plaintext reservation emails.
- TLS database certificate verification.
- Multi-instance application identification.
- Local round-robin load balancing.
- Enhanced performance testing.
- Expanded automated smoke testing.
- Hardened production Docker configuration.
- Secure environment-variable management.
- Azure deployment preparation.
- AWS deployment preparation.
- SQL submission scripts.

Cloud-specific implementation evidence and evaluation
results will be documented in the final assessment report.

## 17. Academic Purpose

This project is developed for academic assessment
and demonstration purposes.

Production deployment would require further security
assessment, operational monitoring, backup planning,
disaster recovery and compliance review.
