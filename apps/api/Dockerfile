FROM node:22-slim AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/tsconfig.json ./packages/shared-types/
COPY packages/shared-config/package.json packages/shared-config/tsconfig.json ./packages/shared-config/
COPY packages/validation/package.json packages/validation/tsconfig.json ./packages/validation/
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/

RUN pnpm install --frozen-lockfile --filter @tracemind/api...

COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @tracemind/shared-types build || pnpm --filter @tracemind/shared-types exec tsc -p tsconfig.json
RUN pnpm --filter @tracemind/api db:generate
RUN pnpm --filter @tracemind/api build

FROM node:22-slim AS runner

ENV NODE_ENV=production
WORKDIR /app

RUN groupadd --gid 10001 tracemind && \
    useradd --uid 10001 --gid 10001 --create-home --shell /bin/false tracemind && \
    mkdir -p /app/apps/api/uploads && \
    chown -R tracemind:tracemind /app

COPY --from=builder --chown=tracemind:tracemind /app/node_modules ./node_modules
COPY --from=builder --chown=tracemind:tracemind /app/packages ./packages
COPY --from=builder --chown=tracemind:tracemind /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=tracemind:tracemind /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=tracemind:tracemind /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=tracemind:tracemind /app/apps/api/package.json ./apps/api/package.json

USER tracemind

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

WORKDIR /app/apps/api
CMD ["node", "dist/main.js"]
