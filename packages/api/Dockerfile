# Build de contexto: raiz do monorepo (workspaces do bun), não packages/api.
# Servidor contínuo no Render — upload de documento e chamada externa (Resend, Supabase
# Storage) não cabem numa função serverless.
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bun.lock nx.json tsconfig.json ./
COPY packages/api/package.json packages/api/package.json
COPY packages/site/package.json packages/site/package.json
RUN bun install --frozen-lockfile

COPY packages/api packages/api

FROM oven/bun:1-slim AS runtime
WORKDIR /app

COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json package.json
COPY --from=build /app/packages/api packages/api

WORKDIR /app/packages/api
ENV NODE_ENV=production
EXPOSE 3333

CMD ["bun", "run", "src/index.ts"]
