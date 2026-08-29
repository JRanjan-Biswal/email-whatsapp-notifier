'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { AppError, ValidationError, UnauthorizedError, toErrorBody } = require('../src/errors');

describe('errors', () => {
  it('maps AppError to the public envelope without leaking details by default', () => {
    const err = new AppError('nope', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
    const body = toErrorBody(err);
    assert.deepEqual(body, {
      error: { code: 'WHATSAPP_UNAVAILABLE', message: 'nope' },
    });
  });

  it('includes validation details', () => {
    const err = new ValidationError('invalid', [{ field: 'channel', message: 'required' }]);
    const body = toErrorBody(err);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.details[0].field, 'channel');
  });

  it('hides unexpected errors behind INTERNAL_ERROR', () => {
    const body = toErrorBody(new Error('fs exploded /etc/passwd'));
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    assert.equal(body.error.message.includes('passwd'), false);
  });

  it('UnauthorizedError is 401', () => {
    const err = new UnauthorizedError();
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, 'UNAUTHORIZED');
  });
});
