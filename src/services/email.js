'use strict';

const { AppError } = require('../errors');
const { withRetry } = require('../retry');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function textToHtml(text) {
  return `<!DOCTYPE html><html><body><pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(text)}</pre></body></html>`;
}

function redact(text, secret) {
  if (text == null) return '';
  const raw = String(text);
  if (!secret) return raw;
  return raw.split(secret).join('[redacted]');
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function createEmailService({
  apiKey,
  senderEmail,
  senderName,
  fetchImpl = fetch,
  timeoutMs = 15_000,
  retry,
} = {}) {
  const retryOptions = {
    maxAttempts: 3,
    baseDelayMs: 400,
    maxDelayMs: 4_000,
    retryIf: (err) => err instanceof AppError && err.retryable,
    ...retry,
  };

  async function sendOnce(payload) {
    if (!apiKey) {
      throw new AppError('BREVO_API_KEY is not configured', 'CONFIG_ERROR', 500);
    }
    if (!senderEmail) {
      throw new AppError('BREVO_SENDER_EMAIL is not configured', 'CONFIG_ERROR', 500);
    }

    const htmlContent = payload.html || textToHtml(payload.text || '');
    const body = {
      sender: senderName
        ? { email: senderEmail, name: senderName }
        : { email: senderEmail },
      to: [{ email: payload.to, ...(payload.toName ? { name: payload.toName } : {}) }],
      subject: payload.subject,
      htmlContent,
    };
    if (payload.text) body.textContent = payload.text;

    let response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      response = await fetchImpl(BREVO_URL, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      const retryable = err.name === 'TimeoutError' || err.name === 'AbortError' || err.code === 'UND_ERR_CONNECT_TIMEOUT';
      throw new AppError(
        retryable ? 'Email provider timed out' : 'Email provider unreachable',
        retryable ? 'EMAIL_TIMEOUT' : 'EMAIL_UPSTREAM',
        retryable ? 504 : 502,
        { retryable: true },
      );
    } finally {
      clearTimeout(timer);
    }

    let parsed = {};
    try {
      parsed = await response.json();
    } catch {
      parsed = {};
    }

    if (!response.ok) {
      const message = redact(parsed.message || parsed.error || `Email provider returned ${response.status}`, apiKey);
      throw new AppError(message || 'Email provider rejected the request', 'EMAIL_UPSTREAM', response.status, {
        retryable: isRetryableStatus(response.status),
      });
    }

    return {
      ok: true,
      messageId: parsed.messageId || (Array.isArray(parsed.messageIds) ? parsed.messageIds[0] : undefined),
    };
  }

  async function send(payload) {
    return withRetry(() => sendOnce(payload), retryOptions);
  }

  return { send };
}

module.exports = { createEmailService, textToHtml, escapeHtml };
