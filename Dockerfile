# syntax=docker/dockerfile:1.7
# One image: the API (Node 24 runs TypeScript directly) serves the built web app.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

FROM deps AS web-build
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @fetch/web

FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --no-audit --no-fund -w @fetch/api -w @fetch/shared --include-workspace-root=false

FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 WEB_DIST=/app/apps/web/dist UPLOAD_DIR=/data/uploads TRUST_PROXY=true
WORKDIR /app
COPY --from=prod-deps /app/node_modules node_modules
COPY packages/shared packages/shared
COPY apps/api/package.json apps/api/
COPY apps/api/src apps/api/src
COPY --from=web-build /app/apps/web/dist apps/web/dist
RUN mkdir -p /data/uploads /data/private && chown -R node:node /data
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/server.ts"]
