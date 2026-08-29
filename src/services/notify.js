'use strict';

const { AppError, toErrorBody } = require('../errors');

function publicError(err) {
  const body = toErrorBody(err);
  return body.error;
}

function statusForFailures(results) {
  const failures = Object.values(results).filter((item) => !item.ok);
  const codes = failures.map((item) => {
    const code = item.error && item.error.code;
    if (code === 'VALIDATION_ERROR' || code === 'WHATSAPP_NOT_REGISTERED') return 422;
    if (code === 'WHATSAPP_UNAVAILABLE') return 503;
    if (code === 'CONFIG_ERROR') return 500;
    if (code === 'UNAUTHORIZED') return 401;
    return 502;
  });
  return codes.includes(503) ? 503 : Math.max(...codes, 502);
}

async function dispatchNotify(parsed, { emailService, whatsappService }) {
  const results = {};
  const jobs = [];

  if (parsed.wantEmail) {
    jobs.push(
      Promise.resolve()
        .then(() => {
          if (!emailService) {
            throw new AppError('Email is not configured', 'CONFIG_ERROR', 500);
          }
          return emailService.send(parsed.email);
        })
        .then((result) => {
          results.email = { ok: true, messageId: result && result.messageId };
        })
        .catch((err) => {
          if (!(err instanceof AppError)) throw err;
          results.email = { ok: false, error: publicError(err) };
        }),
    );
  }

  if (parsed.wantWhatsapp) {
    jobs.push(
      Promise.resolve()
        .then(() => {
          if (!whatsappService) {
            throw new AppError('WhatsApp is not ready', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
          }
          return whatsappService.send(parsed.whatsapp);
        })
        .then((result) => {
          results.whatsapp = { ok: true, messageId: result && result.messageId };
        })
        .catch((err) => {
          if (!(err instanceof AppError)) throw err;
          results.whatsapp = { ok: false, error: publicError(err) };
        }),
    );
  }

  await Promise.all(jobs);

  const values = Object.values(results);
  const allOk = values.length > 0 && values.every((item) => item.ok);
  const noneOk = values.length > 0 && values.every((item) => !item.ok);
  const status = allOk ? 200 : noneOk ? statusForFailures(results) : 207;

  return {
    status,
    body: {
      ok: allOk,
      results,
    },
  };
}

module.exports = { dispatchNotify };
