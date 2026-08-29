'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createWhatsappService } = require('../src/services/whatsapp');
const { AppError } = require('../src/errors');

function mockSocket({
  exists = true,
  sendResult = { key: { id: 'BAE5TEST' } },
} = {}) {
  const calls = { onWhatsApp: [], sendMessage: [] };
  return {
    calls,
    onWhatsApp: async (jid) => {
      calls.onWhatsApp.push(jid);
      if (!exists) return [{ exists: false, jid }];
      return [{ exists: true, jid }];
    },
    sendMessage: async (jid, content) => {
      calls.sendMessage.push({ jid, content });
      return sendResult;
    },
  };
}

describe('whatsapp service (Baileys)', () => {
  it('refuses to send when the socket is not ready', async () => {
    const sock = mockSocket();
    const service = createWhatsappService({ client: sock, ready: false });
    await assert.rejects(
      () => service.send({ to: '919876543210', message: 'hi' }),
      (err) => err instanceof AppError && err.code === 'WHATSAPP_UNAVAILABLE' && err.statusCode === 503,
    );
    assert.equal(sock.calls.sendMessage.length, 0);
  });

  it('sends caller text to number@s.whatsapp.net', async () => {
    const sock = mockSocket();
    const service = createWhatsappService({ client: sock, ready: true });
    const result = await service.send({ to: '919876543210', message: 'OTP 99' });
    assert.equal(result.ok, true);
    assert.equal(result.messageId, 'BAE5TEST');
    assert.equal(sock.calls.onWhatsApp[0], '919876543210@s.whatsapp.net');
    assert.equal(sock.calls.sendMessage[0].jid, '919876543210@s.whatsapp.net');
    assert.deepEqual(sock.calls.sendMessage[0].content, { text: 'OTP 99' });
  });

  it('fails when the number is not on WhatsApp', async () => {
    const sock = mockSocket({ exists: false });
    const service = createWhatsappService({ client: sock, ready: true });
    await assert.rejects(
      () => service.send({ to: '919876543210', message: 'hi' }),
      (err) => err instanceof AppError && err.code === 'WHATSAPP_NOT_REGISTERED',
    );
    assert.equal(sock.calls.sendMessage.length, 0);
  });

  it('serializes concurrent sends through one queue', async () => {
    const order = [];
    let releaseFirst;
    const firstGate = new Promise((resolve) => {
      releaseFirst = resolve;
    });

    const sock = {
      onWhatsApp: async (jid) => [{ exists: true, jid }],
      sendMessage: async (jid) => {
        order.push(`start:${jid}`);
        if (jid.startsWith('111')) await firstGate;
        order.push(`end:${jid}`);
        return { key: { id: jid } };
      },
    };

    const service = createWhatsappService({ client: sock, ready: true });
    const p1 = service.send({ to: '111', message: 'a' });
    const started = Date.now();
    while (!order.includes('start:111@s.whatsapp.net')) {
      if (Date.now() - started > 1000) throw new Error('first send never started');
      await new Promise((r) => setImmediate(r));
    }
    const p2 = service.send({ to: '222', message: 'b' });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(
      order.filter((item) => item.startsWith('start:')),
      ['start:111@s.whatsapp.net'],
    );
    releaseFirst();
    await Promise.all([p1, p2]);
    assert.deepEqual(order, [
      'start:111@s.whatsapp.net',
      'end:111@s.whatsapp.net',
      'start:222@s.whatsapp.net',
      'end:222@s.whatsapp.net',
    ]);
  });

  it('reports status without exposing session secrets', async () => {
    const service = createWhatsappService({
      client: mockSocket(),
      ready: true,
    });
    const status = service.getStatus();
    assert.equal(status.ready, true);
    assert.equal(status.enabled, true);
    assert.equal(JSON.stringify(status).includes('BAE5TEST'), false);
  });
});
