'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createEmailService } = require('../src/services/email');
const { AppError } = require('../src/errors');

function jsonResponse(status, body, extraHeaders = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const headers = { 'content-type': 'application/json', ...extraHeaders };
        return headers[name.toLowerCase()] || null;
      },
    },
    async json() {
      return body;
    },
    async text() {
      return JSON.stringify(body);
    },
  };
}

describe('email service (Brevo)', () => {
  it('POSTs caller html to Brevo without templateId', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(201, { messageId: '<msg-1>' });
    };

    const service = createEmailService({
      apiKey: 'xkeysib-test',
      senderEmail: 'noreply@example.com',
      senderName: 'Alerts',
      fetchImpl,
    });

    const result = await service.send({
      to: 'ada@example.com',
      toName: 'Ada',
      subject: 'Invoice',
      html: '<p>Pay 42</p>',
      text: 'Pay 42',
    });

    assert.equal(result.ok, true);
    assert.equal(result.messageId, '<msg-1>');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['api-key'], 'xkeysib-test');
    const payload = JSON.parse(calls[0].init.body);
    assert.equal(payload.htmlContent, '<p>Pay 42</p>');
    assert.equal(payload.textContent, 'Pay 42');
    assert.equal(payload.subject, 'Invoice');
    assert.deepEqual(payload.sender, { email: 'noreply@example.com', name: 'Alerts' });
    assert.equal(payload.templateId, undefined);
    assert.equal('templateId' in payload, false);
  });

  it('wraps plain text into html when the caller sends no html', async () => {
    let payload;
    const service = createEmailService({
      apiKey: 'k',
      senderEmail: 'noreply@example.com',
      fetchImpl: async (_url, init) => {
        payload = JSON.parse(init.body);
        return jsonResponse(201, { messageId: 'm' });
      },
    });

    await service.send({
      to: 'ada@example.com',
      subject: 'Hi',
      text: 'A <b>plain</b> note',
    });

    assert.ok(payload.htmlContent.includes('A &lt;b&gt;plain&lt;/b&gt; note'));
    assert.equal(payload.textContent, 'A <b>plain</b> note');
  });

  it('retries 5xx then succeeds', async () => {
    let n = 0;
    const service = createEmailService({
      apiKey: 'k',
      senderEmail: 'noreply@example.com',
      fetchImpl: async () => {
        n += 1;
        if (n === 1) return jsonResponse(503, { message: 'busy' });
        return jsonResponse(201, { messageId: 'm2' });
      },
      retry: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2 },
    });

    const result = await service.send({
      to: 'ada@example.com',
      subject: 'Hi',
      text: 'x',
    });
    assert.equal(result.messageId, 'm2');
    assert.equal(n, 2);
  });

  it('does not retry 400 and hides the api key from the error', async () => {
    const service = createEmailService({
      apiKey: 'super-secret-key',
      senderEmail: 'noreply@example.com',
      fetchImpl: async () => jsonResponse(400, { message: 'bad sender super-secret-key' }),
    });

    await assert.rejects(
      () => service.send({ to: 'ada@example.com', subject: 'Hi', text: 'x' }),
      (err) => {
        assert.ok(err instanceof AppError);
        assert.equal(err.statusCode, 400);
        assert.equal(err.retryable, false);
        assert.equal(String(err.message).includes('super-secret-key'), false);
        return true;
      },
    );
  });

  it('fails closed when sender email is missing', async () => {
    const service = createEmailService({
      apiKey: 'k',
      senderEmail: '',
      fetchImpl: async () => jsonResponse(201, { messageId: 'm' }),
    });
    await assert.rejects(
      () => service.send({ to: 'ada@example.com', subject: 'Hi', text: 'x' }),
      (err) => err instanceof AppError && err.code === 'CONFIG_ERROR',
    );
  });
});
