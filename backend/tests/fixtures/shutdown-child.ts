// Child process of tests/integration/shutdown.test.ts: starts the server the
// way src/server.ts does (startServer + installShutdownHandlers) on the test
// database. Windows cannot deliver SIGTERM/SIGINT to a child process, so the
// parent sends the signal name over IPC and the child emits it on `process`:
// the installed handlers run exactly as for a real signal.
import { installShutdownHandlers, startServer } from '../../src/app/lifecycle.js';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createLogger } from '../../src/infrastructure/logger.js';
import { createTestPrisma, testDatabaseUrl } from '../helpers/testDb.js';

const config = parseConfig(process.env);
const logger = createLogger(config);
const prisma = createTestPrisma(testDatabaseUrl());

const running = await startServer({ config, logger, prisma, host: '127.0.0.1' });
installShutdownHandlers(running, logger);

// Lets the parent know a request reached the server (headers parsed, body pending).
running.server.on('request', () => process.send?.('request'));

process.on('message', (message) => {
  if (message === 'SIGTERM' || message === 'SIGINT') process.emit(message, message);
});
