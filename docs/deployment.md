# Deploying CampusHub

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

   This is your production `MONGODB_URI`. Keep it out of git and chat; it goes only into the Render Dashboard.

## 2. Render (API and frontend)

1. Push the repository, with `render.yaml` at its root, to GitHub.
2. In the Render Dashboard, choose **New → Blueprint**, connect the repository, and apply it. Render creates `campushub-api` (Docker) and `campushub-client` (static site), and asks for the `sync: false` values:

   | Variable            | Service          | Value                                       |
   | ------------------- | ---------------- | ------------------------------------------- |
   | `MONGODB_URI`       | campushub-api    | The Atlas string from step 1                |
   | `CLIENT_ORIGIN`     | campushub-api    | `https://campushub-client.onrender.com`     |
   | `VITE_API_BASE_URL` | campushub-client | `https://campushub-api.onrender.com/api/v1` |

3. Render normally gives each service `https://<name>.onrender.com`, but it adds a suffix if that name is taken. Once both services exist, check their real URLs in the Dashboard. If they differ, update `CLIENT_ORIGIN` (then redeploy the API) and `VITE_API_BASE_URL` (then **rebuild** the client, since Vite bakes it into the JavaScript at build time).
4. `autoDeployTrigger: checksPass` means later pushes deploy only after the CI workflow (lint and tests) passes.

## 3. Production environment audit

| Variable            | Service      | Set by                         | Secret  | Purpose                                                                                      |
| ------------------- | ------------ | ------------------------------ | ------- | -------------------------------------------------------------------------------------------- |
| `NODE_ENV`          | API          | `render.yaml` (`production`)   | No      | Production mode (also set in the Dockerfile)                                                 |
| `MONGODB_URI`       | API          | Dashboard (`sync: false`)      | **Yes** | Atlas connection string                                                                      |
| `JWT_SECRET`        | API          | Render (`generateValue: true`) | **Yes** | Signing key for access tokens; must be ≥ 32 characters or the API refuses to start           |
| `CLIENT_ORIGIN`     | API          | Dashboard (`sync: false`)      | No      | Comma-separated browser origins allowed by CORS; validated at startup (no `*`, no paths)     |
| `PORT`              | API          | Render, automatically          | No      | The port the API listens on; the app reads it                                                |
| `NODE_VERSION`      | Client build | `render.yaml` (`24`)           | No      | Node version for `npm run build`                                                             |
| `VITE_API_BASE_URL` | Client build | Dashboard (`sync: false`)      | No      | The API's base URL. Every `VITE_` value is public, because it ends up in the browser bundle. |

**Must not be set in production:** `VITE_DEV_AUTH`. It makes the client fetch tokens from the E2E server's test-only token route, which doesn't exist in production. `MONGO_ROOT_USERNAME` and `MONGO_ROOT_PASSWORD` are only for local `docker-compose`.

**On startup** the API logs the origins CORS allows, for example `CORS allows: https://campushub-client.onrender.com`. It exits with a clear message if `JWT_SECRET` is missing or `CLIENT_ORIGIN` is malformed.

## 4. Verify CORS and the environment

Replace the URLs if Render gave your services different names.

```bash
curl -s https://campushub-api.onrender.com/api/v1/health
```

The frontend's preflight is allowed: expect `204` with `access-control-allow-origin: https://campushub-client.onrender.com`.

```bash
curl -si -X OPTIONS https://campushub-api.onrender.com/api/v1/resources -H "Origin: https://campushub-client.onrender.com" -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: authorization"
```

Any other site's preflight is refused: expect `403` and no `access-control-allow-origin` header.

```bash
curl -si -X OPTIONS https://campushub-api.onrender.com/api/v1/resources -H "Origin: https://evil.example.com" -H "Access-Control-Request-Method: GET"
```

In the browser, open the frontend with DevTools → Network: calls to the API should show a `204` preflight and then the real request, with no CORS errors in the console. Until a real login exists, data requests return `401`, because nothing in production issues tokens. That is expected and shows authentication is enforced.

To test an authenticated call by hand, copy `JWT_SECRET` from the API's Environment page into your shell as `JWT_SECRET`, then run this from the repository root to sign a 10-minute student token:

```bash
node --input-type=module -e "import { SignJWT } from 'jose'; console.log(await new SignJWT({ tenantId: 'tenant-a', role: 'student' }).setProtectedHeader({ alg: 'HS256' }).setSubject('student-1').setIssuer('campushub').setAudience('campushub-api').setExpirationTime('10m').sign(new TextEncoder().encode(process.env.JWT_SECRET)))"
```

## Notes

- **Free tier sleep:** free Render web services stop after about 15 minutes without traffic, and the next request takes up to a minute while the API starts again.
- **Same-origin setups don't need CORS:** the local `docker-compose` stack serves the API through Nginx on the same origin, so `CLIENT_ORIGIN` stays unset there.
