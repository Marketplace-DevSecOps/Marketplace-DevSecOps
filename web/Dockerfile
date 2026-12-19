FROM node:24.23.0-alpine3.24 AS build
WORKDIR /app
ENV npm_config_fetch_retries=5 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    npm_config_fetch_timeout=600000
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
ARG VITE_API_BASE_URL=http://localhost:3000/api/v1
ARG VITE_DEMO_MODE=false
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} VITE_DEMO_MODE=${VITE_DEMO_MODE}
RUN npm run build

FROM node:24.23.0-alpine3.24 AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080 STATIC_ROOT=/srv
COPY --from=build /app/dist /srv
COPY server.mjs ./server.mjs
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
