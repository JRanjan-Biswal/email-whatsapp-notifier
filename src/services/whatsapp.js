'use strict';

const { AppError } = require('../errors');

function createQueue() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    const run = tail.then(() => task(), () => task());
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

function toJid(to) {
  if (typeof to !== 'string' || to.length === 0) return '';
  if (to.includes('@')) return to;
  return `${to}@s.whatsapp.net`;
}

function createWhatsappService({
  client = null,
  ready = false,
  enabled = true,
  sendTimeoutMs = 30_000,
} = {}) {
  let boundClient = client;
  let isReady = Boolean(ready);
  const enqueue = createQueue();

  function attachClient(nextClient) {
    boundClient = nextClient;
  }

  function setReady(value) {
    isReady = Boolean(value);
  }

  function getStatus() {
    return {
      enabled: Boolean(enabled),
      ready: Boolean(enabled && isReady),
      state: !enabled ? 'DISABLED' : isReady ? 'CONNECTED' : 'DISCONNECTED',
    };
  }

  async function sendNow({ to, message }) {
    const client = boundClient;
    if (!enabled || !client) {
      throw new AppError('WhatsApp is not ready', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
    }
    if (!isReady) {
      throw new AppError('WhatsApp is not ready', 'WHATSAPP_UNAVAILABLE', 503, { retryable: true });
    }

    const jid = toJid(to);
    let dest = jid;

    if (typeof client.onWhatsApp === 'function') {
      let check;
      try {
        check = await client.onWhatsApp(jid);
      } catch {
        throw new AppError('Failed to look up WhatsApp number', 'WHATSAPP_UPSTREAM', 502, { retryable: true });
      }
      const hit = Array.isArray(check) ? check[0] : check;
      if (!hit || hit.exists === false) {
        throw new AppError('Number is not registered on WhatsApp', 'WHATSAPP_NOT_REGISTERED', 422);
      }
      if (hit.jid) dest = hit.jid;
    }

    let sent;
    try {
      sent = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new AppError('WhatsApp send timed out', 'WHATSAPP_TIMEOUT', 504, { retryable: true }));
        }, sendTimeoutMs);
        Promise.resolve(client.sendMessage(dest, { text: message })).then(
          (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          },
        );
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Failed to send WhatsApp message', 'WHATSAPP_UPSTREAM', 502, { retryable: true });
    }

    const messageId = (sent && sent.key && sent.key.id) || undefined;
    return { ok: true, messageId, chatId: dest };
  }

  function send(payload) {
    return enqueue(() => sendNow(payload));
  }

  return { send, getStatus, setReady, attachClient };
}

module.exports = { createWhatsappService, toJid };
