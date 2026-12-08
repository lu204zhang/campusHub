# syntax=docker/dockerfile:1

# Node 24 matches package.json "engines"; Node 20 is end-of-life and lacks the ESM support jose needs.
ARG NODE_IMAGE=node:24-alpine

# ---- Stage 1: compile TypeScript to dist/ ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app

# The file: dependency @campushub/shared-types must exist before npm ci.
COPY package.json package-lock.json ./
COPY shared ./shared
# --ignore-scripts skips dev-only install hooks (e.g. mongodb-memory-server's binary download).
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Stage 2: minimal production image ----
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared ./shared
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/dist ./dist

# Configuration comes from the environment at run time: JWT_SECRET, MONGODB_URI, PORT. Never bake secrets in.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/v1/health" > /dev/null || exit 1
CMD ["node", "dist/app.js"]
