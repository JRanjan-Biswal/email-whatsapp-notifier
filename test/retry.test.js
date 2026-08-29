'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { withRetry } = require('../src/retry');
const { AppError } = require('../src/errors');

describe('withRetry', () => {
  it('returns the first successful result', async () => {
    const result = await withRetry(async () => 7, { maxAttempts: 3, baseDelayMs: 1 });
    assert.equal(result, 7);
  });

  it('retries retriable failures then succeeds', async () => {
    let n = 0;
    const result = await withRetry(
      async () => {
        n += 1;
        if (n < 3) throw new AppError('temp', 'UPSTREAM', 503, { retryable: true });
        return 'ok';
      },
      {
        maxAttempts: 3,
        baseDelayMs: 1,
        retryIf: (err) => err instanceof AppError && err.retryable,
      },
    );
    assert.equal(result, 'ok');
    assert.equal(n, 3);
  });

  it('does not retry client errors', async () => {
    let n = 0;
    await assert.rejects(
      () =>
        withRetry(
          async () => {
            n += 1;
            throw new AppError('bad', 'VALIDATION_ERROR', 422);
          },
          {
            maxAttempts: 3,
            baseDelayMs: 1,
            retryIf: (err) => err instanceof AppError && err.retryable,
          },
        ),
      (err) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
    assert.equal(n, 1);
  });
});
