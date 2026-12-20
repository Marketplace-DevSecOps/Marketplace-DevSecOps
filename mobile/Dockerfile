FROM node:24.23.0-alpine3.24
WORKDIR /app
ENV CI=1 EXPO_NO_TELEMETRY=1
ENV npm_config_fetch_retries=5 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    npm_config_fetch_timeout=600000
COPY package.json package-lock.json ./
RUN apk upgrade --no-cache && \
    npm ci --omit=dev --ignore-scripts --no-audit && \
    rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm \
           /usr/local/bin/npm-cli.js \
           /usr/local/bin/npx \
           /usr/local/bin/corepack \
           /usr/local/bin/corepack.js
COPY --chown=node:node app ./app
COPY --chown=node:node src ./src
COPY --chown=node:node app.json tsconfig.json ./
RUN chown node:node /app
USER node
EXPOSE 8081
CMD ["./node_modules/.bin/expo", "start", "--web", "--port", "8081"]
