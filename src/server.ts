import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { checkDatabaseConnection, pool } from './db/client';
import { ensureInitialAdmin } from './db/initAdmin';
import { verifyEmailTransport } from './modules/notifications/email.service';
import { scheduleReminderJob } from './modules/appointments/reminderJob';

async function start(): Promise<void> {
  await checkDatabaseConnection();
  logger.info('Database connection verified');

  await ensureInitialAdmin();

  await verifyEmailTransport();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  scheduleReminderJob();

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await pool.end();
      logger.info('Server shut down cleanly');
      process.exit(0);
    });

    // Force-exit if graceful shutdown hangs for too long.
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});