'use strict';

const http = require('node:http');
const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { createEmailService } = require('./services/email');
const { createWhatsappService } = require('./services/whatsapp');
const { startBaileys } = require('./baileysClient');
const logger = require('./logger');

async function main() {
  const config = loadConfig();

  if (config.generated) {
    process.stdout.write(
      `\nGenerated AUTH_TOKEN (shown once). Send it as: Authorization: Bearer <token>\n${config.authToken}\nSaved to ${config.tokenFile} (mode 600).\n\n`,
    );
  }

  const emailService = createEmailService({
    apiKey: config.brevoApiKey,
    senderEmail: config.senderEmail,
    senderName: config.senderName,
  });

  const whatsappService = createWhatsappService({
    ready: false,
    enabled: config.whatsappEnabled,
  });

  let baileys = null;
  if (config.whatsappEnabled) {
    baileys = startBaileys(config, whatsappService);
  }

  const app = createApp({
    authToken: config.authToken,
    emailService,
    whatsappService,
    trustProxy: config.trustProxy,
  });

  const server = http.createServer(app);
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  await new Promise((resolve, reject) => {
    server.listen(config.port, config.host, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });

  logger.info('api listening', { host: config.host, port: config.port });

  if (baileys) {
    baileys.start().catch((err) => {
      logger.error('whatsapp failed to initialize', { message: err && err.message });
    });
  } else {
    logger.warn('whatsapp disabled');
  }

  async function shutdown(signal) {
    logger.info('shutting down', { signal });
    await new Promise((resolve) => server.close(resolve));
    if (baileys) {
      try {
        await baileys.end();
      } catch {
        // ignore
      }
    }
    process.exit(0);
  }

  process.on('SIGINT', () => {
    shutdown('SIGINT').catch(() => process.exit(1));
  });
  process.on('SIGTERM', () => {
    shutdown('SIGTERM').catch(() => process.exit(1));
  });
  process.on('unhandledRejection', (err) => {
    logger.error('unhandledRejection', { message: err && err.message });
  });
  process.on('uncaughtException', (err) => {
    logger.error('uncaughtException', { message: err && err.message });
  });
}

main().catch((err) => {
  logger.error('fatal', { message: err && err.message });
  process.exit(1);
});
