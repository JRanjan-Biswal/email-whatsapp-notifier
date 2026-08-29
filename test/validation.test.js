'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseNotifyRequest } = require('../src/validation/notify');
const { ValidationError } = require('../src/errors');

function expectInvalid(body, fieldHint) {
  assert.throws(
    () => parseNotifyRequest(body),
    (err) => {
      assert.ok(err instanceof ValidationError);
      if (fieldHint) {
        const blob = JSON.stringify(err.details || []) + err.message;
        assert.ok(blob.includes(fieldHint), `expected hint ${fieldHint} in ${blob}`);
      }
      return true;
    },
  );
}

describe('parseNotifyRequest', () => {
  it('accepts a caller-supplied email payload with html (no stored template)', () => {
    const parsed = parseNotifyRequest({
      channel: 'email',
      email: {
        to: 'ada@example.com',
        subject: 'Invoice',
        html: '<p>Pay now</p>',
      },
    });
    assert.equal(parsed.channel, 'email');
    assert.equal(parsed.wantEmail, true);
    assert.equal(parsed.wantWhatsapp, false);
    assert.equal(parsed.email.to, 'ada@example.com');
    assert.equal(parsed.email.subject, 'Invoice');
    assert.equal(parsed.email.html, '<p>Pay now</p>');
    assert.equal(parsed.email.templateId, undefined);
  });

  it('accepts email with shared message as text when html is omitted', () => {
    const parsed = parseNotifyRequest({
      channel: 'email',
      message: 'Hello from API',
      email: { to: 'ada@example.com', subject: 'Hi' },
    });
    assert.equal(parsed.email.text, 'Hello from API');
  });

  it('accepts a whatsapp payload using the shared message', () => {
    const parsed = parseNotifyRequest({
      channel: 'whatsapp',
      message: 'OTP 123456',
      whatsapp: { to: '+91 98765 43210' },
    });
    assert.equal(parsed.wantWhatsapp, true);
    assert.equal(parsed.whatsapp.to, '919876543210');
    assert.equal(parsed.whatsapp.message, 'OTP 123456');
  });

  it('accepts both channels with independent bodies', () => {
    const parsed = parseNotifyRequest({
      channel: 'both',
      email: {
        to: 'ada@example.com',
        subject: 'Hello',
        html: '<b>Hi</b>',
      },
      whatsapp: { to: '919876543210', message: 'Hi on WA' },
    });
    assert.equal(parsed.wantEmail, true);
    assert.equal(parsed.wantWhatsapp, true);
    assert.equal(parsed.whatsapp.message, 'Hi on WA');
  });

  it('rejects missing or unknown channel', () => {
    expectInvalid({}, 'channel');
    expectInvalid({ channel: 'sms' }, 'channel');
  });

  it('rejects email channel without recipient, subject, or body', () => {
    expectInvalid({ channel: 'email' }, 'email');
    expectInvalid({ channel: 'email', email: { subject: 'x', html: '<p>a</p>' } }, 'to');
    expectInvalid({ channel: 'email', email: { to: 'ada@example.com', html: '<p>a</p>' } }, 'subject');
    expectInvalid({ channel: 'email', email: { to: 'ada@example.com', subject: 'x' } }, 'message');
  });

  it('rejects invalid email addresses', () => {
    expectInvalid({
      channel: 'email',
      email: { to: 'not-an-email', subject: 'x', html: '<p>a</p>' },
    }, 'to');
  });

  it('rejects whatsapp channel without phone or message', () => {
    expectInvalid({ channel: 'whatsapp' }, 'whatsapp');
    expectInvalid({ channel: 'whatsapp', whatsapp: { to: '919876543210' } }, 'message');
    expectInvalid({ channel: 'whatsapp', message: 'hi', whatsapp: { to: '12' } }, 'to');
  });

  it('rejects both when either channel is incomplete', () => {
    expectInvalid({
      channel: 'both',
      email: { to: 'ada@example.com', subject: 'x', html: '<p>a</p>' },
    }, 'whatsapp');
  });

  it('rejects templateId so this app never sends a stored Brevo/WA template', () => {
    expectInvalid({
      channel: 'email',
      email: {
        to: 'ada@example.com',
        subject: 'x',
        html: '<p>a</p>',
        templateId: 99,
      },
    }, 'templateId');
  });

  it('rejects oversized messages', () => {
    expectInvalid({
      channel: 'whatsapp',
      message: 'x'.repeat(5000),
      whatsapp: { to: '919876543210' },
    }, 'message');
  });

  it('rejects non-object bodies', () => {
    expectInvalid(null, 'body');
    expectInvalid('email', 'body');
  });
});
