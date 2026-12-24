# from the root of the repository: docker build -f apps/api/Dockerfile .
FROM node:24-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# nothing here needs its install script to work, so none of them get to run.
FROM manifests AS build
RUN npm ci --ignore-scripts --no-audit --no-fund --workspace @workra/api
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build --workspace @workra/api

FROM manifests AS modules
RUN npm ci --ignore-scripts --no-audit --no-fund --workspace @workra/api --omit=dev

FROM node:24-slim
ENV NODE_ENV=production STORAGE_LOCAL_DIR=/data/uploads
WORKDIR /app
COPY --from=modules /app ./
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/assets apps/api/assets
# a volume mounted here starts out with this owner.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
WORKDIR /app/apps/api
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --start-interval=1s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 4000}/api/v1/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/server.js"]
