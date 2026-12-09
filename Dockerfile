# CivicSense 容器镜像
# 适用于任何支持 Docker 的托管（腾讯云云托管 / Sealos / 阿里云 FC / Koyeb / Hugging Face Spaces 等）
#
# 说明：
#   - 容器内磁盘是临时的，默认开启只读演示模式（CIVICSENSE_READ_ONLY=1）
#   - 需要真正持久化时接 Supabase：DATA_BACKEND=supabase + SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV DOCKER_BUILD=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV CIVICSENSE_READ_ONLY=1

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

RUN mkdir -p /app/.data /app/.uploads && chown -R nextjs:nodejs /app/.data /app/.uploads

USER nextjs
EXPOSE 3000

CMD ["node", "server.js"]
