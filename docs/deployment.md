# Deploying CampusHub

## Live deployment

| What                          | URL                                                     |
| ----------------------------- | ------------------------------------------------------- |
| **Live Application URL**      | <https://campushub-client-gg15.onrender.com>            |
| **Live API Health Check URL** | <https://campushub-api-om98.onrender.com/api/v1/health> |
| Live API base URL             | `https://campushub-api-om98.onrender.com/api/v1`        |

The live end-to-end confirmation (a reservation created through the public web interface) is recorded in [live-e2e-results.md](live-e2e-results.md); see [step 6](#6-live-end-to-end-confirmation).

Both services run on Render's free tier: after about 15 minutes without traffic the API stops, and the next request takes up to a minute while it starts again. Open the health check URL first to wake it.

Production layout:

```text
Browser ──► campushub-client (Render static site, Vite build)
   │
   └──(cross-origin fetch + bearer token)──► campushub-api (Render web service, Docker)
                                                    │
                                                    └──► MongoDB Atlas (free M0 cluster)
```

The frontend and API are on different origins, so the API only answers browsers from the origins listed in `CLIENT_ORIGIN` (see [CORS](#4-verify-cors-and-the-environment)). Everything Render needs is in [`render.yaml`](../render.yaml).

## 1. MongoDB Atlas

1. Create a free **M0** cluster at <https://cloud.mongodb.com>. Pick the AWS region closest to your Render region (Render's default, Oregon, matches `us-west-2`).
2. **Database Access** → add a database user for the API, for example `campushub-api`, with a long generated password of letters and digits. Give it only `readWrite` on the `campushub` database, not an admin role.
3. **Network Access** → add `0.0.0.0/0`. Render's free web services have no fixed outbound IP addresses, so they can't be allow-listed individually. This is why step 2's strong password and narrow permissions matter (Atlas always requires TLS).
4. **Connect → Drivers** → copy the `mongodb+srv://` string, insert the password, and add the database name:

   ```text
   mongodb+srv://campushub-api:<password>@<cluster-host>/campushub?retryWrites=true&w=majority
   ```

   This is your production `MONGODB_URI`. Keep it out of git and chat; it goes only into the Render Dashboard and, briefly, your own terminal for [seeding](#5-seed-the-production-database).

## 2. Render (API and frontend)

1. Push the repository, with `render.yaml` at its root, to GitHub.
2. In the Render Dashboard, choose **New → Blueprint**, connect the repository, and apply it. Render creates `campushub-api` (Docker) and `campushub-client` (static site), and asks for the `sync: false` values:

   | Variable            | Service          | Value (this deployment)                          |
   | ------------------- | ---------------- | ------------------------------------------------ |
   | `MONGODB_URI`       | campushub-api    | The Atlas string from step 1                     |
   | `CLIENT_ORIGIN`     | campushub-api    | `https://campushub-client-gg15.onrender.com`     |
   | `VITE_API_BASE_URL` | campushub-client | `https://campushub-api-om98.onrender.com/api/v1` |

3. Render gives each service `https://<name>.onrender.com`, adding a suffix such as `-om98` when that name is taken, so check the real URLs in the Dashboard. If a value is wrong, update `CLIENT_ORIGIN` (then redeploy the API) or `VITE_API_BASE_URL` (then **Manual Deploy → Clear build cache & deploy** the client, since Vite bakes it into the JavaScript at build time).
4. `autoDeployTrigger: checksPass` means later pushes deploy only after the CI workflow (lint and tests) passes.

## 3. Production environment audit

| Variable                                                         | Used by                 | Set where                               | Secret              | Purpose                                                                                      |
| ---------------------------------------------------------------- | ----------------------- | --------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                       | API                     | `render.yaml` (`production`)            | No                  | Production mode (also set in the Dockerfile)                                                 |
| `MONGODB_URI`                                                    | API                     | Render Dashboard (`sync: false`)        | **Yes**             | Atlas connection string                                                                      |
| `JWT_SECRET`                                                     | API                     | Render (`generateValue: true`)          | **Yes**             | Signing key for access tokens; must be ≥ 32 characters or the API refuses to start           |
| `CLIENT_ORIGIN`                                                  | API                     | Render Dashboard (`sync: false`)        | No                  | Comma-separated browser origins allowed by CORS; validated at startup (no `*`, no paths)     |
| `PORT`                                                           | API                     | Render, automatically                   | No                  | The port the API listens on; the app reads it                                                |
| `NODE_VERSION`                                                   | Client build            | `render.yaml` (`24`)                    | No                  | Node version for `npm run build`                                                             |
| `VITE_API_BASE_URL`                                              | Client build            | Render Dashboard (`sync: false`)        | No                  | The API's base URL. Every `VITE_` value is public, because it ends up in the browser bundle. |
| `SEED_STUDENT_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_TENANT_ID` | `npm run seed`          | Your terminal only, never Render or git | **Yes** (passwords) | Demo accounts created by [step 5](#5-seed-the-production-database)                           |
| `LIVE_PASSWORD`                                                  | `npm run test:e2e:live` | Your terminal only                      | **Yes**             | Password of the seeded account used by [step 6](#6-live-end-to-end-confirmation)             |

`MONGO_ROOT_USERNAME` and `MONGO_ROOT_PASSWORD` are only for local `docker-compose` and are not used in production.

**On startup** the API logs the origins CORS allows, for example `CORS allows: https://campushub-client-gg15.onrender.com`. It exits with a clear message if `JWT_SECRET` is missing or `CLIENT_ORIGIN` is malformed.

## 4. Verify CORS and the environment

```bash
curl -s https://campushub-api-om98.onrender.com/api/v1/health
```

The frontend's preflight is allowed: expect `204` with `access-control-allow-origin: https://campushub-client-gg15.onrender.com`.

```bash
curl -si -X OPTIONS https://campushub-api-om98.onrender.com/api/v1/resources -H "Origin: https://campushub-client-gg15.onrender.com" -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: authorization"
```

Any other site's preflight is refused: expect `403` and no `access-control-allow-origin` header.

```bash
curl -si -X OPTIONS https://campushub-api-om98.onrender.com/api/v1/resources -H "Origin: https://evil.example.com" -H "Access-Control-Request-Method: GET"
```

## 5. Seed the production database

The live site needs resources to book and an account to sign in with. `npm run seed` creates them idempotently: running it again updates them, and resets the passwords, instead of making duplicates. It creates three resources and `student-1` (plus `staff-1` if `SEED_STAFF_PASSWORD` is set) in tenant `tenant-a`.

Run it from the repository root in PowerShell. Values set in the shell take precedence over `.env`, and they last only for this terminal session:

```powershell
$env:MONGODB_URI = Read-Host "Atlas connection string (with /campushub)"
```

```powershell
$env:SEED_STUDENT_PASSWORD = Read-Host "Choose a password for student-1 (at least 12 characters)"
```

```powershell
npm run seed
```

Expect `Seeded database "campushub", tenant "tenant-a": 3 resources, users student-1.` Then sign in on the [live site](https://campushub-client-gg15.onrender.com) with tenant `tenant-a`, username `student-1` and that password.

## 6. Live end-to-end confirmation

`client/e2e/live/reservation.live.spec.ts` drives the public web interface with Playwright: it signs in, books an available resource in a free future slot, checks that **My bookings** shows it as `PENDING`, takes a screenshot, and then cancels the booking so repeated runs don't fill the calendar. Each run is recorded in [live-e2e-results.md](live-e2e-results.md), with the screenshot in `docs/live-e2e/`.

```powershell
$env:LIVE_PASSWORD = Read-Host "Password for student-1"
```

```powershell
npm --prefix client run test:e2e:live
```

Without `LIVE_PASSWORD` the test is skipped and the existing record is kept. Set `LIVE_BASE_URL`, `LIVE_TENANT_ID` or `LIVE_USERNAME` to test another deployment or account.

## Notes

- **Same-origin setups don't need CORS:** the local `docker-compose` stack serves the API through Nginx on the same origin, so `CLIENT_ORIGIN` stays unset there.
- **Accounts:** there is no self-service sign-up or password reset yet; accounts come from `npm run seed`, which can also reset a password.
