# Stage 1: build the web app (vite) and bundle the server (esbuild) into one file. Needs devDependencies.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY tsconfig.json ./
COPY shared ./shared
COPY server ./server
COPY web ./web
RUN npm run build

# Stage 2: runtime. No node_modules: every npm dependency is inside dist-server/index.mjs (node:sqlite is built into
# node). The server finds its files relative to the bundle (ROOT_DIR = parent of dist-server/ = /app).
# To shrink further, node:24-alpine should work too (node:sqlite is part of the node binary), but is untested here.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/web/dist ./web/dist
# The sandbox worker is served as-is by server/sandbox-route.ts (with the SANDBOX budgets prepended).
COPY web/src/sandbox/sandbox-worker.js ./web/src/sandbox/sandbox-worker.js
COPY content ./content

EXPOSE 3000
CMD ["node", "dist-server/index.mjs"]
