# Everything runs on the build machine: the runtime stage only copies files, so
# building for another architecture needs no emulation.
FROM --platform=$BUILDPLATFORM node:22-slim AS manifests
WORKDIR /app
# --ignore-scripts below: npm would otherwise compile better-sqlite3, which ships
# ready-made binaries for every platform.
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS web
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build -w @knitlog/web

FROM manifests AS dependencies
RUN npm ci --ignore-scripts --omit=dev -w @knitlog/api --no-audit --no-fund
# Keep only the binary for the target, and not the SQLite source.
ARG TARGETARCH
RUN cd node_modules/better-sqlite3 \
  && find prebuilds -type f ! -name "linux-$(echo "$TARGETARCH" | sed s/amd64/x64/).node" -delete \
  && rm -r deps src \
  && ls prebuilds/*.node \
  && mkdir /data

FROM node:22-slim
LABEL org.opencontainers.image.source=https://github.com/ldellisola/knitlog
ENV NODE_ENV=production KNITLOG_DATA=/data
WORKDIR /app
COPY --from=dependencies /app/node_modules node_modules
COPY package.json ./
COPY schema schema
# Node does not run TypeScript inside node_modules, where @knitlog/core is only a
# link: the package itself has to be here.
COPY packages/core packages/core
COPY apps/api apps/api
COPY --from=web /app/apps/web/dist apps/web/dist
COPY --from=dependencies --chown=node:node /data /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --start-period=30s --start-interval=1s --timeout=5s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/api/src/main.ts"]
