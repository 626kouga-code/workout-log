# 本番のコンテナイメージ（docs/12_aws-architecture.md）。AWS では ARM（Graviton）で動かす。
# 起動時にマイグレーションと初期データの投入を流してから、Next.js を起動する（scripts/start.mjs）。

# --- 0. 共通の土台 ---
# Prisma のマイグレーション（schema engine）は OpenSSL を使う。npm ci のときに OpenSSL の版に合う
# エンジンが入るので、すべての段階で同じ土台を使う（実行時にエンジンを取り直そうとして失敗しないように）
FROM node:24-slim AS base
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# --- 1. ビルド：開発用を含む依存を入れて next build する ---
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# postinstall の prisma generate で、Prisma のクライアント（src/generated）を作る
RUN npm ci
COPY . .
# ビルド中に DB へはつながないが、DB のモジュールを読むときに DATABASE_URL が要る（CI の build と同じ）。
# ビルドのときだけ使う仮の値で、イメージには残らない
RUN DATABASE_URL="mysql://build:build@localhost:3306/build" npm run build

# --- 2. 本番の依存だけを入れる ---
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npm cache clean --force

# --- 3. 実行用のイメージ ---
FROM base
ENV NODE_ENV=production \
    PORT=3000 \
    # AWS の RDS は TLS で接続する。CA 証明書（下で入れる）のパス
    DB_SSL_CA=/app/certs/rds-global-bundle.pem
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
# 初期データの投入（prisma/seed.ts）が src のファイルと生成した Prisma のクライアントを読む
COPY --from=build /app/src ./src
COPY package.json next.config.ts prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
COPY scripts/start.mjs scripts/database-url.mjs ./scripts/

# RDS の CA 証明書（全リージョン分）。サーバーの証明書を確かめるのに使う
ADD --chmod=444 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/certs/rds-global-bundle.pem
# --chmod は自動で作ったフォルダにも付くので、node ユーザーが中に入れるよう直す
RUN chmod 755 /app/certs

USER node
EXPOSE 3000
CMD ["node", "scripts/start.mjs"]
