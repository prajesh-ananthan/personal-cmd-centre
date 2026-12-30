# ---- Stage 1: Build shared, server, and client ----
FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY server/package.json server/tsconfig.json ./server/
COPY client/package.json client/tsconfig.json ./client/

RUN npm ci

# Copy source files
COPY shared/src ./shared/src
COPY server/src ./server/src
COPY client/index.html client/vite.config.ts ./client/
COPY client/public ./client/public
COPY client/src ./client/src

# Build all workspaces
RUN npm run build

# ---- Stage 2: Minimal production runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

# Install only production dependencies for shared + server
RUN npm ci --omit=dev --workspace=shared --workspace=server && npm cache clean --force

# Copy compiled artifacts
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

# Run as non-root user
USER node

EXPOSE 8080
ENV PORT=8080

CMD ["node", "server/dist/index.js"]
