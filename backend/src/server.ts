import { existsSync } from 'node:fs';
import { installShutdownHandlers, startServer } from './app/lifecycle.js';
import { ConfigError, parseConfig, type Config } from './infrastructure/config.js';
import { createLogger } from './infrastructure/logger.js';
import { getPrisma } from './infrastructure/prisma.js';

function loadConfigOrExit(): Config {
  if (existsSync('.env')) process.loadEnvFile('.env');
  try {
    return parseConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
}

const config = loadConfigOrExit();
const logger = createLogger(config);
const prisma = getPrisma(config);

// startServer builds the app (ASSISTANT_MODE=provider without a registered
// adapter is a ConfigError, like an invalid env), the HTTP server and Socket.IO,
// then listens. SIGTERM/SIGINT close Socket.IO, the HTTP server, then Prisma.
startServer({ config, logger, prisma }).then(
  (running) => {
    running.server.on('error', (err) => {
      logger.fatal({ err }, 'server failed to start');
      process.exit(1);
    });
    installShutdownHandlers(running, logger);
  },
  (err: unknown) => {
    if (err instanceof ConfigError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    logger.fatal({ err }, 'server failed to start');
    process.exit(1);
  },
);
