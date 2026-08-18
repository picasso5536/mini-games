# KONG//PARTY — 클라이언트 빌드(Vite) + 권위 서버 한 컨테이너

# ---------- 1단계: 클라이언트 빌드 ----------
FROM node:20-alpine AS build
WORKDIR /build
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY vite.config.js index.html ./
COPY shared ./shared
COPY src ./src
RUN npm run build          # → /build/dist/index.html (단일 파일)

# ---------- 2단계: 실행 ----------
FROM node:20-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm install --omit=dev

COPY shared ./shared
COPY server ./server
COPY --from=build /build/dist ./dist

ENV PORT=8787
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:8787/health || exit 1
CMD ["node", "server/server.js"]
