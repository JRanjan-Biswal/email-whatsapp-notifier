'use strict';

const { AppError, ValidationError, toErrorBody } = require('../errors');
const logger = require('../logger');

function errorHandler(err, _req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }

  let error = err;

  if (err instanceof SyntaxError && 'body' in err) {
    error = new ValidationError('Invalid JSON body', [{ field: 'body', message: 'malformed JSON' }]);
  } else if (err && err.type === 'entity.too.large') {
    error = new AppError('Payload too large', 'PAYLOAD_TOO_LARGE', 413);
  }

  const status = error instanceof AppError ? error.statusCode : 500;

  if (!(error instanceof AppError) || status >= 500) {
    logger.error('request failed', {
      code: error.code || 'INTERNAL_ERROR',
      reason: error instanceof AppError ? error.message : 'hidden',
    });
  }

  res.status(status).json(toErrorBody(error));
}

module.exports = { errorHandler };
