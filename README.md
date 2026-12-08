# CampusHub

CampusHub is a multi-tenant system for booking campus resources such as study rooms, lab equipment and 3D printers. Each university (tenant) sees only its own resources, users and bookings. Students sign in, browse available resources, book a time slot and cancel their bookings; staff can also confirm bookings and see any student's bookings in their tenant.

This repository contains the whole application: an Express and MongoDB API, a React web client, shared TypeScript types, tests, Docker files and the Render deployment manifest. This README is the starting point for new developers.

## Demo video

A 5-minute walkthrough on YouTube: <https://www.youtube.com/watch?v=p7QifeF76wY>

[![CampusHub demo video](https://img.youtube.com/vi/p7QifeF76wY/hqdefault.jpg)](https://www.youtube.com/watch?v=p7QifeF76wY)

It covers:

- **Live app (about 2 minutes):** creating a reservation, the double-booking error and the user's active bookings.
- **Agent steering (about 2 minutes):** the `CLAUDE.md` rules and how the agent was steered through a specific challenge.
- **CI/CD and tests (about 1 minute):** passing GitHub Actions runs and the local test suites.

## Live production

| What                     | URL                                                     |
| ------------------------ | ------------------------------------------------------- |
| **Frontend application** | <https://campushub-client-gg15.onrender.com>            |
| **API health check**     | <https://campushub-api-om98.onrender.com/api/v1/health> |
| API base URL             | `https://campushub-api-om98.onrender.com/api/v1`        |

Both services run on Render's free tier. After about 15 minutes without traffic the API stops, and the next request takes up to a minute while it starts. Open the health check first; it returns `{"status":"ok", ...}` when the API is ready. Deployment details are in [docs/deployment.md](docs/deployment.md), and the most recent live end-to-end run is recorded in [docs/live-e2e-results.md](docs/live-e2e-results.md).

## Contents

- [Demo video](#demo-video)
- [Live production](#live-production)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Option A: run with Docker Compose](#option-a-run-with-docker-compose)
- [Option B: run with Node.js](#option-b-run-with-nodejs)
- [Environment variables](#environment-variables)
- [Testing and quality checks](#testing-and-quality-checks)
- [API overview](#api-overview)
- [Deployment and CI](#deployment-and-ci)
- [Further documentation](#further-documentation)

## Architecture

### System

```mermaid
flowchart LR
    user([Browser])

    subgraph client["React client (client/)"]
        ui["Components and hooks"]
        api["Typed API layer<br/>src/api/campushubApi.ts"]
        ui --> api
    end

    subgraph server["Express API (src/)"]
        mw["Middleware<br/>CORS · JSON · sanitize · auth · rate limit"]
        layers["routes → controllers → services"]
        models["Mongoose models"]
        err["Central error handler"]
        mw --> layers --> models
        layers -. errors .-> err
    end

    db[("MongoDB<br/>Atlas in production")]

    user --> ui
    api -- "HTTPS JSON /api/v1<br/>Bearer token" --> mw
    models --> db
```

| Environment     | Frontend                                                   | API                         | Database                    |
| --------------- | ---------------------------------------------------------- | --------------------------- | --------------------------- |
| Production      | Render static site (Vite build, CDN)                       | Render web service (Docker) | MongoDB Atlas               |
| Docker Compose  | Nginx container on port 3000, proxies `/api/` to the API   | Node container on port 5000 | `mongo:latest` container    |
| Node.js (local) | Vite dev server on port 5173, proxies `/api/v1` to the API | `npm run dev` on port 3000  | Your local MongoDB or Atlas |

In production the client and API have different origins, so the API accepts browser requests only from the origins listed in `CLIENT_ORIGIN`. Locally, both Nginx and Vite proxy the API under the same origin, so `CLIENT_ORIGIN` is not needed.

### Backend layers

The API keeps a strict one-way dependency between four layers (the rules are in [CLAUDE.md](CLAUDE.md)):

```text
src/routes        Route declarations and middleware mapping only
   ↓
src/controllers   HTTP boundary: validate typed input, call a service, choose the status code
   ↓
src/services      Business rules and data access; no Express objects
   ↓
src/models        Mongoose schemas and TypeScript document types
```

Shared code lives in `src/middleware` (CORS, sanitizing, authentication, rate limiting, error handling), `src/config` (environment variables, database connection) and `src/utils`.

### Key design decisions

- **Tenant isolation.** The tenant comes from the signed access token, never from the request body, and every database query includes it. A user can't read or change another tenant's data.
- **Authentication.** `POST /api/v1/auth/login` checks a scrypt password hash and returns a one-hour HS256 JWT (signed with `jose`) carrying `sub`, `tenantId` and `role` (`student` or `staff`). Sign-in attempts are limited to 10 per account per 15 minutes.
- **Booking integrity.** Overlapping bookings for the same resource are rejected (409). A short per-resource lock makes simultaneous requests safe, and status changes follow a state machine: `PENDING → CONFIRMED`, `PENDING or CONFIRMED → CANCELLED`, and a cancelled booking is final.
- **Input safety.** Request bodies with MongoDB operators (`$`-prefixed or dotted keys), prototype keys or excessive nesting are rejected before they reach a controller. See [docs/security-audit.md](docs/security-audit.md).
- **Errors.** Services throw typed errors, and one error handler turns them into consistent JSON responses with no stack traces or internal details.

## Repository layout

```text
.
├── src/                  Express API (TypeScript)
│   ├── app.ts            Production entry point: checks config, connects to MongoDB, starts the server
│   ├── createApp.ts      Builds the Express app (used by app.ts and the tests)
│   ├── routes/ controllers/ services/ models/
│   ├── middleware/ config/ utils/ types/
│   ├── scripts/seed.ts   Seeds demo resources and accounts (npm run seed)
│   └── test/             Jest setup and the in-memory server used by Playwright
├── client/               React + Vite web client, with its own package.json
│   ├── src/api/          The only module that calls the API
│   └── e2e/              Playwright tests and Gherkin scenarios
├── shared/               @campushub/shared-types, used by the API and the client
├── docs/                 OpenAPI contract, deployment, security and audit documents
├── scripts/auto-heal.mts CI helper that proposes fixes for failing tests
├── Dockerfile            Multi-stage API image (Node 24 Alpine)
├── client/Dockerfile     Multi-stage client image (Vite build served by unprivileged Nginx)
├── docker-compose.yml    Full local stack: MongoDB, API and client
├── render.yaml           Render Blueprint for production
└── .env-example          Template for your local .env file
```

## Prerequisites

| Tool                          | Version                            | Needed for      |
| ----------------------------- | ---------------------------------- | --------------- |
| Git                           | any recent                         | Both options    |
| Docker Desktop (with Compose) | recent; tested with Engine 29      | Option A        |
| Node.js                       | 24.21 or later                     | Option B, tests |
| npm                           | 11.19 or later                     | Option B, tests |
| MongoDB                       | a local server or an Atlas cluster | Option B        |

Clone the repository and create your local environment file. `.env` is git-ignored; never commit it.

```bash
git clone <repository-url> campushub
cd campushub
cp .env-example .env
```

On Windows PowerShell, use `Copy-Item .env-example .env` instead of `cp`.

Then set a random `JWT_SECRET` of at least 32 characters in `.env`. This command prints one:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Option A: run with Docker Compose

Runs the whole stack (MongoDB, API and client) in containers. You don't need Node.js or MongoDB installed.

1. **Set the Compose values in `.env`:** `JWT_SECRET`, `MONGO_ROOT_USERNAME` and `MONGO_ROOT_PASSWORD`. Use only letters and digits for the MongoDB username and password, because they are inserted into the API's connection string. Compose stops with a clear message if any of them is missing. (`PORT` and `MONGODB_URI` in `.env` are for Option B; Compose sets its own.)

2. **Build and start:**

   ```bash
   docker compose up --build -d
   ```

   The first build takes a few minutes. Compose starts MongoDB first, then the API once the database is healthy, then the client once the API is healthy.

3. **Check that everything is running:**

   ```bash
   docker compose ps
   ```

   All three services should show `healthy` or `running`. The API health check is at <http://localhost:5000/api/v1/health>.

4. **Create demo data and a sign-in account.** A new database is empty. The seed script is included in the API image and uses the container's own database connection. Choose a password of at least 12 characters:

   ```bash
   SEED_STUDENT_PASSWORD='choose-a-password' docker compose exec -e SEED_STUDENT_PASSWORD backend node dist/scripts/seed.js
   ```

   In PowerShell, set the variable first so the password is not saved in your command history:

   ```powershell
   $env:SEED_STUDENT_PASSWORD = Read-Host "Password for student-1 (at least 12 characters)"
   docker compose exec -e SEED_STUDENT_PASSWORD backend node dist/scripts/seed.js
   ```

   To also create a staff account, set `SEED_STAFF_PASSWORD` the same way and add `-e SEED_STAFF_PASSWORD`. Running the seed again updates the data instead of duplicating it.

5. **Open the app** at <http://localhost:3000> and sign in with tenant `tenant-a`, username `student-1` and the password you chose.

| Service    | URL on your machine                   | Notes                                                          |
| ---------- | ------------------------------------- | -------------------------------------------------------------- |
| `frontend` | <http://localhost:3000>               | Nginx serves the React build and forwards `/api/` to `backend` |
| `backend`  | <http://localhost:5000/api/v1/health> | Express API                                                    |
| `db`       | `mongodb://localhost:27017`           | Published on `127.0.0.1` only, for mongosh or Compass          |

Useful commands:

```bash
docker compose logs -f backend   # follow the API logs
docker compose down              # stop and remove the containers; data is kept
docker compose down -v           # also delete the database volume (all local data)
```

## Option B: run with Node.js

Runs the API and the client directly on your machine, with hot reload for the client. Use this for day-to-day development.

1. **Install dependencies** for the API and the client:

   ```bash
   npm ci
   npm ci --prefix client
   ```

2. **Point `MONGODB_URI` in `.env` at a MongoDB database.** The `.env-example` default, `mongodb://localhost:27017/campushub`, works with a local MongoDB server. For Atlas, use its `mongodb+srv://` connection string and include the database name `/campushub` before the `?`. Keep `JWT_SECRET` set as described in [Prerequisites](#prerequisites).

   If you have Docker but no local MongoDB, you can start just the database from the Compose file with `docker compose up -d db`. Then use `mongodb://<MONGO_ROOT_USERNAME>:<MONGO_ROOT_PASSWORD>@localhost:27017/campushub?authSource=admin` as `MONGODB_URI`.

3. **Seed demo data and a sign-in account** (at least 12 characters):

   ```bash
   SEED_STUDENT_PASSWORD='choose-a-password' npm run seed
   ```

   ```powershell
   $env:SEED_STUDENT_PASSWORD = Read-Host "Password for student-1 (at least 12 characters)"
   npm run seed
   ```

   Expect `Seeded database "campushub", tenant "tenant-a": 3 resources, users student-1.`

4. **Start the API** (port 3000, reading `.env`):

   ```bash
   npm run dev
   ```

   Check <http://localhost:3000/api/v1/health>.

5. **Start the client** in a second terminal (port 5173). Vite forwards `/api/v1` requests to the API on port 3000:

   ```bash
   npm --prefix client run dev
   ```

   Open <http://localhost:5173> and sign in with tenant `tenant-a`, username `student-1` and your seed password.

To run the API the way production does, build it and start the compiled output:

```bash
npm run build
npm start
```

## Environment variables

Values are read from the environment. For local runs, `npm run dev`, `npm start` and `npm run seed` also load `.env` from the repository root if it exists; values already set in your shell take precedence. In production, they are set in the Render Dashboard (see [render.yaml](render.yaml)). Never commit real values.

### API (`.env` at the repository root)

| Variable        | Required                                | Default | Description                                                                                                                                                                                                                                                        |
| --------------- | --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`   | Yes                                     | —       | MongoDB connection string, including the database name (for example `mongodb://localhost:27017/campushub`). Compose sets its own value.                                                                                                                            |
| `JWT_SECRET`    | Yes                                     | —       | Secret used to sign access tokens. At least 32 characters; the API refuses to start otherwise. Changing it signs every user out.                                                                                                                                   |
| `PORT`          | No                                      | `3000`  | Port the API listens on. Compose uses `5000`; Render sets it automatically.                                                                                                                                                                                        |
| `CLIENT_ORIGIN` | Only if the client is on another origin | none    | Comma-separated list of browser origins allowed to call the API, such as `https://campushub-client-gg15.onrender.com`. Each must be a bare origin: scheme and host only, with no path or trailing slash. Not needed locally, because Vite and Nginx proxy the API. |
| `NODE_ENV`      | No                                      | —       | Set to `production` in the Docker image and on Render.                                                                                                                                                                                                             |

### Docker Compose only (`.env`)

| Variable              | Required         | Description                                                                                                                                 |
| --------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGO_ROOT_USERNAME` | Yes, for Compose | MongoDB root user, created the first time the `mongo-data` volume is initialized. Letters and digits only.                                  |
| `MONGO_ROOT_PASSWORD` | Yes, for Compose | Password for that user. Letters and digits only. Changing it later has no effect until you delete the volume with `docker compose down -v`. |

The client container also reads `API_UPSTREAM` (set to `http://backend:5000` in `docker-compose.yml`), the address Nginx forwards `/api/` requests to.

### Seeding (`npm run seed`)

| Variable                | Required | Default    | Description                                           |
| ----------------------- | -------- | ---------- | ----------------------------------------------------- |
| `SEED_STUDENT_PASSWORD` | Yes      | —          | Password for `student-1`. At least 12 characters.     |
| `SEED_STAFF_PASSWORD`   | No       | —          | If set, also creates `staff-1` with this password.    |
| `SEED_TENANT_ID`        | No       | `tenant-a` | Tenant that receives the demo resources and accounts. |

The seed script writes to the database in `MONGODB_URI`. Check which database that is before running it, especially when it points at production.

### Client (`client/`)

| Variable            | Required | Default   | Description                                                                                                                                                                       |
| ------------------- | -------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL` | No       | `/api/v1` | API base URL, built into the client at build time. Leave it unset locally and in Compose. In production it is the full API URL, `https://campushub-api-om98.onrender.com/api/v1`. |

### Tests

| Variable                          | Used by                                 | Description                                                                                               |
| --------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `E2E_USER_PASSWORD`               | `npm run test:e2e`                      | Optional. Password for the accounts in the in-memory E2E database; a test-only default is used otherwise. |
| `LIVE_PASSWORD`                   | `npm --prefix client run test:e2e:live` | Password of the account to test against the live site. Without it, the live test is skipped.              |
| `LIVE_BASE_URL`                   | live E2E                                | Site to test. Defaults to the production frontend.                                                        |
| `LIVE_TENANT_ID`, `LIVE_USERNAME` | live E2E                                | Account to sign in with. Default to `tenant-a` and `student-1`.                                           |

## Testing and quality checks

| Command                                 | What it does                                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                              | Runs everything below in sequence: Jest with coverage, then Playwright                                                                             |
| `npm run test:unit`                     | Jest unit and integration tests (Supertest) against an in-memory MongoDB. Add `-- --coverage` to enforce the 80% coverage threshold                |
| `npm run test:e2e`                      | Playwright end-to-end tests in Chromium. Starts its own API on an in-memory database and the Vite client, so it never touches your `.env` database |
| `npm --prefix client run test:e2e:live` | Signs in and books a resource on the live site (needs `LIVE_PASSWORD`)                                                                             |
| `npm run lint`                          | ESLint with type-aware TypeScript rules and `eslint-plugin-security`                                                                               |
| `npm run typecheck`                     | TypeScript checks for the API, the tests and the CI scripts                                                                                        |
| `npm run format:check`                  | Prettier check for the whole repository (`npm run format` fixes it)                                                                                |
| `npm run build`                         | Compiles the API to `dist/`                                                                                                                        |

Before the first Playwright run, install Chromium once:

```bash
npx --prefix client playwright install chromium
```

The first Jest or Playwright run also downloads a MongoDB binary for the in-memory database, which can take a minute.

## API overview

All endpoints are under `/api/v1`. The full contract, with request and response schemas, is in [docs/openapi.yaml](docs/openapi.yaml).

| Method  | Path                         | Access                        | Purpose                                                               |
| ------- | ---------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| `GET`   | `/health`                    | Public                        | Health check                                                          |
| `POST`  | `/auth/login`                | Public (rate-limited)         | Exchange `tenantId`, `username` and `password` for an access token    |
| `GET`   | `/resources`                 | Signed in                     | List the tenant's resources; filter with `?type=` and `?isAvailable=` |
| `POST`  | `/reservations`              | Signed in                     | Book a resource for the signed-in user                                |
| `GET`   | `/reservations/user/:userId` | That user, or staff           | List a user's bookings                                                |
| `PATCH` | `/reservations/:id/cancel`   | The booking's owner, or staff | Cancel a booking                                                      |
| `PATCH` | `/reservations/:id/status`   | Staff                         | Confirm or cancel a booking                                           |

Example against a local API on port 3000:

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"tenantId":"tenant-a","username":"student-1","password":"<your seed password>"}'
# The response contains token, expiresAt and user. Send the token on later requests:
curl -s http://localhost:3000/api/v1/resources -H 'Authorization: Bearer <token>'
```

## Deployment and CI

- **Continuous integration** ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs lint, Jest with the coverage threshold, and Playwright on every push and pull request to `main`. If the Jest step fails, an `auto-fix` job asks Copilot CLI for a patch to the application code, checks it, and opens a pull request for review. It needs a `COPILOT_PAT` repository secret.
- **Production** is deployed to Render from [render.yaml](render.yaml): the API as a Docker web service and the client as a static site, each redeployed after CI passes on `main`. The database is MongoDB Atlas. Step-by-step setup, the production environment audit and how to seed production are in [docs/deployment.md](docs/deployment.md).

## Further documentation

| Document                                                             | Contents                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------- |
| [docs/openapi.yaml](docs/openapi.yaml)                               | API contract                                                    |
| [docs/deployment.md](docs/deployment.md)                             | Atlas and Render setup, CORS, seeding production, live E2E test |
| [docs/security-audit.md](docs/security-audit.md)                     | Threat model, findings and fixes                                |
| [docs/security-scan-results.md](docs/security-scan-results.md)       | Dependency and static-analysis scan results                     |
| [docs/live-e2e-results.md](docs/live-e2e-results.md)                 | Most recent end-to-end run against production                   |
| [docs/prompt-trajectory-report.md](docs/prompt-trajectory-report.md) | How AI agents were steered to build the project                 |
| [CLAUDE.md](CLAUDE.md)                                               | Architecture and coding rules for contributors and AI agents    |
