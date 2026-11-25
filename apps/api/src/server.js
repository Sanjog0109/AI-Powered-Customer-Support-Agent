import { createApp } from './app.js';
import { config } from './config/env.js';
import { disconnectPrisma, prisma } from './config/prisma.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info(
    {
      port: config.port,
      nodeEnv: config.nodeEnv,
      aiProvider: config.aiProvider,
      aiModel: config.aiProvider === 'mock' ? 'mock-deterministic-v1' : config.geminiModel
    },
    'CommerceCare API listening'
  );
});

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down CommerceCare API');
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Warm connection check log without crashing startup
prisma.$queryRaw`SELECT 1`.catch((err) => {
  logger.warn({ errCode: err?.code || 'DB_CONNECT_WARN' }, 'Database not yet reachable on startup');
});
