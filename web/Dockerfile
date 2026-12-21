FROM node:26.15.1-alpine3.24 AS build
WORKDIR /app
ENV npm_config_fetch_retries=5 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    npm_config_fetch_timeout=600000
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
COPY public ./public
ARG VITE_API_BASE_URL=http://localhost:3000/api/v1
ARG VITE_DEMO_MODE=false
ARG VITE_ALLOW_LOCAL_HTTP=false
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} VITE_DEMO_MODE=${VITE_DEMO_MODE} VITE_ALLOW_LOCAL_HTTP=${VITE_ALLOW_LOCAL_HTTP}
RUN npm run build

FROM node:26.15.1-alpine3.24 AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080 STATIC_ROOT=/srv
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm \
           /usr/local/bin/npm-cli.js \
           /usr/local/bin/npx \
           /usr/local/bin/corepack \
           /usr/local/bin/corepack.js
COPY --from=build /app/dist /srv
COPY server.mjs ./server.mjs
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
