FROM node:24.23.0-alpine3.24
WORKDIR /app
ENV CI=1 EXPO_NO_TELEMETRY=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit
COPY app ./app
COPY src ./src
COPY app.json tsconfig.json ./
RUN chown -R node:node /app
USER node
EXPOSE 8081
CMD ["./node_modules/.bin/expo", "start", "--web", "--port", "8081"]
