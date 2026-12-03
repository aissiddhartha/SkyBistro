
# SkyBistro

Cloud-enabled restaurant management and food ordering application.

Developed for SOFT807 Cloud Applications Development,
Auckland Institute of Studies (AIS).

Originally developed for Assessment 1 and enhanced for
Assessment 3 with application-level encryption, improved
security, scalability, automated testing and successful
multi-cloud deployment on Microsoft Azure and Amazon
Web Services (AWS).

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
Cloud Application Endpoint
        |
        v
Cloud Hosting / Load Balancing
        |
        v
Stateless Node.js Application Instances
        |
        v
TLS-Protected PostgreSQL Database
```

Azure provides HTTPS-enabled application hosting through
Azure App Service. The AWS assessment deployment uses an
Application Load Balancer with an HTTP endpoint.

Database connections use verified TLS on both platforms.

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

Microsoft Azure is the primary cloud platform selected
for Assessment 3. SkyBistro was successfully deployed
in the New Zealand North region.

### Implemented Azure Services

| Service | Implementation |
|---|---|
| Azure App Service | Node.js application hosting |
| Azure Database for PostgreSQL | Managed PostgreSQL database |
| Azure Virtual Machine | Windows Server security demonstration |
| Azure Managed Disks | Storage encryption at rest |
| Azure Virtual Network | Network infrastructure |
| Network Security Groups | Restricted network access |
| Azure Key Vault | Secure application secret management |
| Azure Blob Storage | Private and encrypted object storage |
| Azure Monitor | Resource and performance monitoring |
| Microsoft Defender Antivirus | Windows VM antimalware protection |

### Application Deployment

Application URL:

https://skybistro-app-1796173410.azurewebsites.net

The application is hosted using Azure App Service
with a managed PostgreSQL database.

The deployment includes:

- HTTPS-enabled application access.
- Verified TLS database connections.
- Application-level AES-256-GCM encryption.
- Managed identity integration with Azure Key Vault.
- Application health and database connectivity endpoints.
- Resource monitoring through Azure Monitor.

### Deployment Helper

The repository includes an Azure deployment helper
for packaging, deployment and application verification.

```bash
az login
bash deploy/azure.sh preflight

export RG=rg-skybistro
export PLAN=plan-skybistro
export APP=skybistro-app-1796173410

bash deploy/azure.sh package
bash deploy/azure.sh deploy-code
bash deploy/azure.sh status
bash deploy/azure.sh health
```

Azure resources must be provisioned before using the
deployment helper. The working tree must be clean
before packaging.

The helper does not automatically create or delete
cloud infrastructure.

### Azure Scalability

Horizontal scaling was attempted by requesting two
App Service instances. However, the available Azure
subscription quota restricted the deployment to one
instance.

Vertical scaling was selected as the alternative
Azure scalability approach.

The repository retains horizontal scaling commands
for environments with sufficient subscription quota.

```bash
bash deploy/azure.sh scale-out
bash deploy/azure.sh scale-in
```

These commands are supported deployment capabilities,
not evidence of successful Azure horizontal scaling
during this assessment.

### Azure Secret Management

Azure App Service uses managed identity and native
Azure Key Vault references for:

- Database connection string.
- JWT signing secret.
- Application encryption key.

Application secrets are not hardcoded in the source
code or committed to the repository.

### Azure Security and Monitoring

Additional security demonstrations include a Windows
Server virtual machine, managed disk encryption,
restricted network access, Microsoft Defender
Antivirus and Windows Firewall.

Azure Blob Storage demonstrates private object storage,
encryption at rest, authenticated access and soft delete.

Azure Monitor provides application and infrastructure
performance metrics.

The Windows VM and Blob Storage implementations are
standalone assessment demonstrations rather than
direct dependencies of the hosted application.


## 12. Amazon Web Services Deployment

Amazon Web Services (AWS) is the secondary cloud
platform selected for Assessment 3.

SkyBistro was successfully deployed in the Asia Pacific
(Sydney) region, ap-southeast-2.

### Implemented AWS Services

| Service | Implementation |
|---|---|
| AWS Elastic Beanstalk | Node.js application hosting |
| Amazon EC2 | Application compute and Windows security demonstration |
| Amazon RDS for PostgreSQL | Managed relational database |
| Amazon EBS | Virtual machine storage and encryption |
| Amazon VPC | Network infrastructure |
| AWS Security Groups | Restricted network access |
| Application Load Balancer | Application traffic distribution |
| EC2 Auto Scaling | Horizontal scaling demonstration |
| AWS Secrets Manager | Secure application secret management |
| Amazon S3 | Private encrypted object storage |
| Amazon CloudWatch | Infrastructure and application-related metrics |
| Microsoft Defender Antivirus | Windows VM antimalware protection |

### Application Deployment

Application URL:

http://skybistro-aws-dev.eba-cqhxnv3m.ap-southeast-2.elasticbeanstalk.com

Elastic Beanstalk environment:

SkyBistro-aws-dev

The application uses the same source code, database
schema and application-level encryption implementation
as the Azure deployment.

Amazon RDS provides a private PostgreSQL database
with restricted security group access.

Database connections use verified TLS with the AWS
RDS certificate authority bundle included in the
repository.

### AWS Database TLS Configuration

The AWS deployment uses:

```text
DB_SSL=true
DB_CA_CERT_PATH=certs/rds-global-bundle.pem
```

The database connection string is supplied through
secure environment configuration.

TLS certificate verification remains enabled.

### AWS Secret Management

AWS Secrets Manager stores the following application
secrets:

- Database connection string.
- JWT signing secret.
- Application encryption key.

Elastic Beanstalk retrieves these values through
native secret references and an IAM instance role
with permissions scoped to the required secrets.

Actual secret values must not be committed to Git.

### AWS Horizontal Scaling

Horizontal scaling was demonstrated by increasing
the Elastic Beanstalk environment from one EC2
application instance to two instances.

The Application Load Balancer distributed requests
across the application instances.

Application instance identifiers and performance
testing were used to demonstrate multi-instance
operation.

The environment was subsequently returned to one
instance to reduce ongoing cloud costs.

This was a manual horizontal scaling demonstration
using Auto Scaling group capacity configuration,
rather than a demonstration of automatic scaling
triggered by workload thresholds.

### AWS Storage Security

Amazon S3 was configured with:

- Block Public Access.
- SSE-S3 AES-256 server-side encryption.
- Object versioning.
- Authenticated object upload.
- Restricted anonymous object access.

Synthetic demonstration data was used.

The S3 bucket is a standalone storage security
demonstration and is not directly integrated into
the SkyBistro application.

### AWS Virtual Machine Security

A separate Windows Server EC2 instance was used
to demonstrate infrastructure security, including:

- Restricted Remote Desktop access.
- EBS encryption.
- Microsoft Defender Antivirus.
- Real-time antimalware protection.
- Scheduled antivirus scanning.
- Windows Firewall.
- Password policy hardening.

This demonstration was performed in a separate
team member's AWS account.

The Windows VM does not host or directly protect
the Elastic Beanstalk application.

### AWS Monitoring

Amazon CloudWatch was used to observe native
metrics for:

- EC2 CPU and network utilization.
- RDS CPU, connections, memory and storage.
- Application Load Balancer request count.
- Application Load Balancer target response time.

The assessment uses native monitoring metrics
without requiring additional custom dashboards
or paid detailed monitoring.

### AWS Deployment Limitations

The public AWS assessment endpoint uses HTTP.
Verified TLS is enabled for database connections,
but this does not provide HTTPS protection for
browser-to-application communication.

Only synthetic assessment data should be used.

A production deployment would require HTTPS,
appropriate certificate management and further
security and operational hardening.

### Multi-Cloud Configuration

Azure and AWS use independent databases and
deployment-specific encryption keys.

Instances within the same deployment must use
consistent JWT secrets and encryption keys.

The implementation demonstrates deployment
portability across both platforms rather than
automatic cross-cloud failover or replication.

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
├── certs/
│   └── rds-global-bundle.pem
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
- Authorized reservation email decryption.
- Verified TLS database connections.
- Multi-instance application identification.
- Local round-robin load balancing.
- Enhanced performance testing.
- Expanded automated smoke testing.
- Hardened production Docker configuration.
- Successful Microsoft Azure deployment.
- Successful Amazon Web Services deployment.
- Azure Key Vault integration.
- AWS Secrets Manager integration.
- Azure vertical scaling approach.
- AWS horizontal scaling demonstration.
- Azure and AWS virtual machine security.
- Private and encrypted cloud object storage.
- Azure Monitor and Amazon CloudWatch monitoring.
- Cloud cost management.
- SQL submission scripts.

Cloud-specific implementation evidence, scalability
results, security evaluation, pricing comparison and
identified limitations are documented in the final
Assessment 3 report.

## 17. Academic Purpose

This project is developed for academic assessment
and demonstration purposes.

Production deployment would require further security
assessment, operational monitoring, backup planning,
disaster recovery and compliance review.
