# syntax=docker/dockerfile:1
# Build from the repository root, because the client depends on ../shared:
#   docker build -f client/Dockerfile -t campushub-client .

ARG NODE_IMAGE=node:24-alpine

# ---- Stage 1: build the static site with Vite ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app

COPY shared ./shared
COPY client/package.json client/package-lock.json ./client/
WORKDIR /app/client
RUN npm ci --ignore-scripts

COPY client/ ./
# VITE_DEV_AUTH is deliberately unset: the test-only token issuer must never be used in a real build.
RUN npm run build

# ---- Stage 2: serve dist/ with Nginx as a non-root user ----
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

# Where Nginx forwards /api/ requests; override at run time, e.g. -e API_UPSTREAM=http://backend:3000
ENV API_UPSTREAM=http://campushub-backend:3000

COPY client/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/client/dist /usr/share/nginx/html

EXPOSE 8080
