# syntax=docker/dockerfile:1
# Contexto de build é a raiz do monorepo: os workspaces Bun exigem o package.json de todas as apps.
FROM oven/bun:1.3.14-alpine AS manifests
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api-transportada/package.json apps/api-transportada/package.json
COPY apps/cron-transportada/package.json apps/cron-transportada/package.json
COPY apps/frontend-transportada/package.json apps/frontend-transportada/package.json
COPY apps/frontend-client/package.json apps/frontend-client/package.json
COPY apps/frontend-driver/package.json apps/frontend-driver/package.json
COPY apps/frontend-landing/package.json apps/frontend-landing/package.json
COPY apps/worker-transportada/package.json apps/worker-transportada/package.json

FROM manifests AS build
RUN bun install --frozen-lockfile
COPY apps/frontend-client apps/frontend-client
# VITE_* é inlinado no bundle: precisa existir no build, não no runtime. Nada secreto entra aqui.
ARG VITE_API_URL
ARG VITE_APP_ENV
ARG VITE_CLIENT_APP_URL
ARG VITE_IDENTIFIER_FIRST_LOGIN
ARG VITE_KEYCLOAK_CLIENT_ID
ARG VITE_KEYCLOAK_REALM
ARG VITE_KEYCLOAK_URL
# Origem do mapa próprio (serviço `map-tiles`, spec 348): a CSP nasce no build com ela em
# `connect-src`. Sem o ARG o MapLibre seria bloqueado e o portal ficaria na grade, sem erro nenhum.
ARG VITE_MAP_TILES_URL
# Origem do bucket: a CSP nasce no build com ela (foto da 164, anexo e áudio da 183). Sem o ARG a
# variável do serviço nunca chegava ao `vite build`, e a CSP saía sem o bucket.
ARG VITE_STORAGE_URL
RUN bun run --cwd apps/frontend-client build

FROM oven/bun:1.3.14-alpine AS runtime
WORKDIR /app/apps/frontend-client
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 transportada \
  && adduser --system --uid 1001 --ingroup transportada transportada

COPY --from=build /app/apps/frontend-client/dist dist
COPY apps/frontend-client/server.ts server.ts

USER transportada
CMD ["bun", "./server.ts"]
