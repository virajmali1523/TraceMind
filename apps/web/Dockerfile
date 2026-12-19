FROM node:22-slim AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
ARG NEXT_PUBLIC_WS_URL=http://localhost:4000
ARG NEXT_PUBLIC_APP_NAME=TraceMind
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL}
ENV NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
ENV NEXT_STANDALONE=true

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/tsconfig.json ./packages/shared-types/
COPY packages/shared-config/package.json packages/shared-config/tsconfig.json ./packages/shared-config/
COPY packages/validation/package.json packages/validation/tsconfig.json ./packages/validation/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/next.config.ts ./apps/web/

RUN pnpm install --frozen-lockfile --filter @tracemind/web...

COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm --filter @tracemind/web build

FROM node:22-slim AS runner

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
WORKDIR /app

RUN groupadd --gid 10001 tracemind && \
    useradd --uid 10001 --gid 10001 --create-home --shell /bin/false tracemind

COPY --from=builder --chown=tracemind:tracemind /app/apps/web/.next/standalone ./
COPY --from=builder --chown=tracemind:tracemind /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=tracemind:tracemind /app/apps/web/public ./apps/web/public

USER tracemind

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/web/server.js"]
