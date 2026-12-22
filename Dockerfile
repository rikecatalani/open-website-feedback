# The self-hosted comment service. README, "Run it on your own server".
FROM node:24-slim AS build
WORKDIR /repo
RUN npm install --global pnpm@11.25.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:server

FROM node:24-slim
WORKDIR /app
COPY --from=build /repo/apps/api/dist ./
# Comments live here: keep it on a volume.
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production RC_DATA_DIR=/data PORT=8080
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
