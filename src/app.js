'use strict';

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { AppError } = require('./errors');
const { parseNotifyRequest } = require('./validation/notify');
const { dispatchNotify } = require('./services/notify');
const { requireAuth } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');

function createApp({
  authToken,
  emailService,
  whatsappService,
  rateLimit: enableRateLimit = true,
  trustProxy = false,
  rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  rateLimitMax = Number(process.env.RATE_LIMIT_MAX) || 30,
} = {}) {
  if (!authToken || String(authToken).length < 16) {
    throw new AppError('AUTH_TOKEN is not configured', 'CONFIG_ERROR', 500);
  }

  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    express.json({
      limit: process.env.BODY_LIMIT || '100kb',
      strict: true,
    }),
  );

  if (enableRateLimit) {
    app.use(
      '/v1',
      rateLimit({
        windowMs: rateLimitWindowMs,
        max: rateLimitMax,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please wait and try again.',
          },
        },
      }),
    );
  }

  app.get('/health', (_req, res) => {
    const wa = whatsappService && typeof whatsappService.getStatus === 'function'
      ? whatsappService.getStatus()
      : { enabled: false, ready: false };
    res.json({
      ok: true,
      whatsapp: {
        enabled: Boolean(wa.enabled),
        ready: Boolean(wa.ready),
      },
    });
  });

  app.post('/v1/notify', requireAuth(authToken), async (req, res, next) => {
    try {
      const parsed = parseNotifyRequest(req.body);
      const outcome = await dispatchNotify(parsed, { emailService, whatsappService });
      res.status(outcome.status).json(outcome.body);
    } catch (err) {
      next(err);
    }
  });

  app.get('/v1/status', requireAuth(authToken), (_req, res) => {
    const wa = whatsappService && typeof whatsappService.getStatus === 'function'
      ? whatsappService.getStatus()
      : { enabled: false, ready: false };
    res.json({
      ok: true,
      whatsapp: {
        enabled: Boolean(wa.enabled),
        ready: Boolean(wa.ready),
        state: wa.state || 'UNKNOWN',
      },
    });
  });

  app.use('/v1', requireAuth(authToken), (_req, _res, next) => {
    next(new AppError('Not found', 'NOT_FOUND', 404));
  });

  app.use((_req, _res, next) => {
    next(new AppError('Not found', 'NOT_FOUND', 404));
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
