# Build from the monorepo root so the context includes shared:
#   docker build -f backend/Dockerfile -t qless-api .
# Fly: fly deploy . --config backend/fly.toml --dockerfile backend/Dockerfile --remote-only

# ---------- build ----------
FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@10.23.0 --activate
WORKDIR /repo

# Manifests first so the dependency layer is cached until a lockfile/manifest changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
RUN pnpm install --frozen-lockfile --filter backend...

# Sources, then bundle with tsup (@qless/shared is bundled into dist/).
COPY shared shared
COPY backend backend
RUN pnpm --filter backend build

# Prod-only deployable tree. pnpm 10 needs --legacy unless inject-workspace-packages is set.
# Its file selection may skip gitignored paths (dist/), so dist and drizzle are copied explicitly
# and merged in; cp -a onto existing dirs is idempotent.
RUN pnpm --filter backend deploy --prod --legacy /out \
 && mkdir -p /out/dist /out/drizzle \
 && cp -a backend/dist/. /out/dist/ \
 && cp -a backend/drizzle/. /out/drizzle/

# ---------- runtime ----------
FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build --chown=node:node /out /app
# migrate.js (release_command) reads ./supabase/sql/rls.sql relative to WORKDIR.
COPY --chown=node:node backend/supabase/sql /app/supabase/sql

USER node
EXPOSE 8787
CMD ["node", "dist/index.js"]
