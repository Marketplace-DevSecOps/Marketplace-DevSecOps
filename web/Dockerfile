FROM node:24.23.0-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
ARG VITE_API_BASE_URL=http://localhost:3000/api/v1
ARG VITE_DEMO_MODE=false
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} VITE_DEMO_MODE=${VITE_DEMO_MODE}
RUN npm run build

FROM caddy:2.10.2-alpine AS runtime
ENV XDG_DATA_HOME=/tmp XDG_CONFIG_HOME=/tmp
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 8080
USER 10001:10001
