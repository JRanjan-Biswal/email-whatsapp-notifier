'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/app');
const { AppError } = require('../src/errors');

const TOKEN = 'test-auth-token-0123456789abcdef01234567';

function listen(app) {
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

async function request(base, path, { method = 'GET', token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token !== undefined) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

function mockEmail(impl) {
  return {
    send: impl || (async (payload) => ({ ok: true, messageId: 'email-1', payload })),
  };
}

function mockWhatsapp(impl, status = { ready: true, enabled: true, state: 'CONNECTED' }) {
  return {
    send: impl || (async (payload) => ({ ok: true, messageId: 'wa-1', payload })),
    getStatus: () => status,
  };
}

describe('HTTP API', () => {
  let harness;

  before(async () => {
    const app = createApp({
      authToken: TOKEN,
      emailService: mockEmail(),
      whatsappService: mockWhatsapp(),
      rateLimit: false,
    });
    harness = await listen(app);
  });

  after(async () => {
    await harness.close();
  });

  it('GET /health is public and does not leak secrets', async () => {
    const res = await request(harness.url, '/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(JSON.stringify(res.json).includes(TOKEN), false);
  });

  it('rejects notify without a bearer token', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      body: { channel: 'email', email: { to: 'a@b.com', subject: 's', html: '<p>x</p>' } },
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.error.code, 'UNAUTHORIZED');
  });

  it('rejects notify with the wrong token using the same error shape', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      token: 'totally-wrong-token-0123456789abcdef0123',
      body: { channel: 'email', email: { to: 'a@b.com', subject: 's', html: '<p>x</p>' } },
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.error.code, 'UNAUTHORIZED');
    assert.equal(res.json.error.message.includes('wrong'), false);
  });

  it('sends email when authorized', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      token: TOKEN,
      body: {
        channel: 'email',
        email: { to: 'ada@example.com', subject: 'Hi', html: '<p>Hello</p>' },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.results.email.ok, true);
    assert.equal(res.json.results.whatsapp, undefined);
  });

  it('sends whatsapp when authorized', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      token: TOKEN,
      body: {
        channel: 'whatsapp',
        message: 'Hello WA',
        whatsapp: { to: '919876543210' },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.results.whatsapp.ok, true);
  });

  it('sends both channels', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      token: TOKEN,
      body: {
        channel: 'both',
        email: { to: 'ada@example.com', subject: 'Hi', html: '<p>Hello</p>' },
        whatsapp: { to: '919876543210', message: 'Hello WA' },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.results.email.ok, true);
    assert.equal(res.json.results.whatsapp.ok, true);
  });

  it('validates payloads with 422 and does not send', async () => {
    const res = await request(harness.url, '/v1/notify', {
      method: 'POST',
      token: TOKEN,
      body: { channel: 'email', email: { to: 'nope', subject: 's', html: '<p>x</p>' } },
    });
    assert.equal(res.status, 422);
    assert.equal(res.json.error.code, 'VALIDATION_ERROR');
  });

  it('rejects unknown routes', async () => {
    const res = await request(harness.url, '/v1/secret', { token: TOKEN });
    assert.equal(res.status, 404);
    assert.equal(res.json.error.code, 'NOT_FOUND');
  });

  it('GET /v1/status requires auth and reports whatsapp state', async () => {
    const denied = await request(harness.url, '/v1/status');
    assert.equal(denied.status, 401);
    const res = await request(harness.url, '/v1/status', { token: TOKEN });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.whatsapp.ready, true);
  });
});

describe('HTTP API partial failure', () => {
  it('returns 207 when one channel fails and the other succeeds', async () => {
    const app = createApp({
      authToken: TOKEN,
      emailService: mockEmail(async () => ({ ok: true, messageId: 'e1' })),
      whatsappService: mockWhatsapp(async () => {
        throw new AppError('WhatsApp is not ready', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
      }),
      rateLimit: false,
    });
    const h = await listen(app);
    try {
      const res = await request(h.url, '/v1/notify', {
        method: 'POST',
        token: TOKEN,
        body: {
          channel: 'both',
          email: { to: 'ada@example.com', subject: 'Hi', html: '<p>Hello</p>' },
          whatsapp: { to: '919876543210', message: 'Hello WA' },
        },
      });
      assert.equal(res.status, 207);
      assert.equal(res.json.ok, false);
      assert.equal(res.json.results.email.ok, true);
      assert.equal(res.json.results.whatsapp.ok, false);
      assert.equal(res.json.results.whatsapp.error.code, 'WHATSAPP_UNAVAILABLE');
    } finally {
      await h.close();
    }
  });

  it('does not leak stacks on unexpected errors', async () => {
    const app = createApp({
      authToken: TOKEN,
      emailService: mockEmail(async () => {
        throw new Error('boom secret-stack');
      }),
      whatsappService: mockWhatsapp(),
      rateLimit: false,
    });
    const h = await listen(app);
    try {
      const res = await request(h.url, '/v1/notify', {
        method: 'POST',
        token: TOKEN,
        body: {
          channel: 'email',
          email: { to: 'ada@example.com', subject: 'Hi', html: '<p>Hello</p>' },
        },
      });
      assert.equal(res.status, 500);
      assert.equal(res.json.error.code, 'INTERNAL_ERROR');
      assert.equal(res.text.includes('boom secret-stack'), false);
    } finally {
      await h.close();
    }
  });

  it('returns an upstream failure when every requested channel fails', async () => {
    const app = createApp({
      authToken: TOKEN,
      emailService: mockEmail(async () => {
        throw new AppError('Email provider rejected the request', 'EMAIL_UPSTREAM', 400);
      }),
      whatsappService: mockWhatsapp(async () => {
        throw new AppError('WhatsApp is not ready', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
      }),
      rateLimit: false,
    });
    const h = await listen(app);
    try {
      const res = await request(h.url, '/v1/notify', {
        method: 'POST',
        token: TOKEN,
        body: {
          channel: 'both',
          email: { to: 'ada@example.com', subject: 'Hi', html: '<p>Hello</p>' },
          whatsapp: { to: '919876543210', message: 'Hello WA' },
        },
      });
      assert.equal(res.status, 503);
      assert.equal(res.json.ok, false);
      assert.equal(res.json.results.email.ok, false);
      assert.equal(res.json.results.whatsapp.ok, false);
    } finally {
      await h.close();
    }
  });
});
