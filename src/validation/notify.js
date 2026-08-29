'use strict';

const { ValidationError } = require('../errors');

const CHANNELS = new Set(['email', 'whatsapp', 'both']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_MESSAGE = 4096;
const MAX_HTML = 100_000;
const MAX_SUBJECT = 200;

function fail(message, field) {
  throw new ValidationError(message, [{ field, message }]);
}

function asObject(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    fail('JSON body must be an object', 'body');
  }
  return body;
}

function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (digits.startsWith('0')) return null;
  return digits;
}

function isEmail(value) {
  return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value);
}

function rejectTemplateId(data) {
  if (
    data.templateId != null ||
    (data.email && typeof data.email === 'object' && data.email.templateId != null) ||
    (data.whatsapp && typeof data.whatsapp === 'object' && data.whatsapp.templateId != null)
  ) {
    fail(
      'Templates are not stored in this service; send html, text, or message in the request',
      'templateId',
    );
  }
}

function parseSharedMessage(data) {
  if (data.message == null) return undefined;
  if (typeof data.message !== 'string' || data.message.trim() === '') {
    fail('message must be a non-empty string', 'message');
  }
  if (data.message.length > MAX_MESSAGE) {
    fail(`message must be at most ${MAX_MESSAGE} characters`, 'message');
  }
  return data.message;
}

function parseEmail(data, sharedMessage) {
  if (!data.email || typeof data.email !== 'object' || Array.isArray(data.email)) {
    fail('email object is required', 'email');
  }

  const to = data.email.to;
  if (!isEmail(to)) fail('email.to must be a valid email address', 'to');

  const subject = data.email.subject;
  if (typeof subject !== 'string' || subject.trim() === '') {
    fail('email.subject is required', 'subject');
  }
  if (subject.length > MAX_SUBJECT) fail('email.subject is too long', 'subject');

  const html = data.email.html;
  if (html != null && typeof html !== 'string') fail('email.html must be a string', 'html');
  if (html && html.length > MAX_HTML) fail('email.html is too large', 'html');

  const text = data.email.text != null ? data.email.text : sharedMessage;
  if (text != null && typeof text !== 'string') fail('email.text must be a string', 'text');
  if (text && text.length > MAX_MESSAGE) fail('email.text is too long', 'text');

  if (!html && !text) {
    fail('email requires html, text, or a top-level message', 'message');
  }

  return {
    to: to.trim(),
    toName: typeof data.email.name === 'string' ? data.email.name : undefined,
    subject: subject.trim(),
    html: html || undefined,
    text: text || undefined,
  };
}

function parseWhatsapp(data, sharedMessage) {
  if (!data.whatsapp || typeof data.whatsapp !== 'object' || Array.isArray(data.whatsapp)) {
    fail('whatsapp object is required', 'whatsapp');
  }

  const to = normalizePhone(data.whatsapp.to);
  if (!to) fail('whatsapp.to must be an international phone number', 'to');

  const message = data.whatsapp.message != null ? data.whatsapp.message : sharedMessage;
  if (typeof message !== 'string' || message.trim() === '') {
    fail('whatsapp requires message or a top-level message', 'message');
  }
  if (message.length > MAX_MESSAGE) {
    fail(`message must be at most ${MAX_MESSAGE} characters`, 'message');
  }

  return { to, message };
}

function parseNotifyRequest(body) {
  const data = asObject(body);
  rejectTemplateId(data);

  if (!CHANNELS.has(data.channel)) {
    fail('channel must be email, whatsapp, or both', 'channel');
  }

  const wantEmail = data.channel === 'email' || data.channel === 'both';
  const wantWhatsapp = data.channel === 'whatsapp' || data.channel === 'both';
  const sharedMessage = parseSharedMessage(data);

  return {
    channel: data.channel,
    wantEmail,
    wantWhatsapp,
    email: wantEmail ? parseEmail(data, sharedMessage) : undefined,
    whatsapp: wantWhatsapp ? parseWhatsapp(data, sharedMessage) : undefined,
  };
}

module.exports = {
  parseNotifyRequest,
  normalizePhone,
};
