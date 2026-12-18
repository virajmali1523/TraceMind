#!/usr/bin/env bash
set -euo pipefail

echo "Bootstrapping TraceMind database..."
pnpm --filter @tracemind/api db:generate
pnpm --filter @tracemind/api db:migrate:deploy
pnpm --filter @tracemind/api db:seed
echo "Database bootstrap complete."
