FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.js ./
RUN npm ci && npm run prisma:generate
COPY src ./src

FROM build AS migrate
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM build AS production
COPY frontend ./frontend
RUN npm run build
RUN npm prune --omit=dev --omit=optional --ignore-scripts

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=production /app /app
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
