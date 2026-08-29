'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  generateToken,
  tokensMatch,
  extractBearer,
  hashToken,
} = require('../src/auth/token');

describe('auth token', () => {
  it('generateToken returns a high-entropy base64url secret', () => {
    const token = generateToken();
    assert.match(token, /^[A-Za-z0-9_-]+$/);
    assert.ok(token.length >= 43);
    assert.notEqual(generateToken(), generateToken());
  });

  it('tokensMatch accepts the exact token', () => {
    const token = generateToken();
    assert.equal(tokensMatch(token, token), true);
  });

  it('tokensMatch rejects a different token of the same length', () => {
    const a = generateToken();
    const b = generateToken();
    assert.equal(tokensMatch(a, b), false);
  });

  it('tokensMatch rejects empty, null, and non-string values without throwing', () => {
    const token = generateToken();
    assert.equal(tokensMatch(token, ''), false);
    assert.equal(tokensMatch(token, null), false);
    assert.equal(tokensMatch(token, undefined), false);
    assert.equal(tokensMatch('', ''), false);
    assert.equal(tokensMatch(token, 123), false);
  });

  it('extractBearer reads a Bearer header and rejects other schemes', () => {
    const token = generateToken();
    assert.equal(extractBearer(`Bearer ${token}`), token);
    assert.equal(extractBearer(`bearer ${token}`), token);
    assert.equal(extractBearer(`Basic ${token}`), null);
    assert.equal(extractBearer(token), null);
    assert.equal(extractBearer(''), null);
    assert.equal(extractBearer(undefined), null);
  });

  it('hashToken is deterministic and does not return the raw token', () => {
    const token = generateToken();
    const hashed = hashToken(token);
    assert.equal(hashed, hashToken(token));
    assert.notEqual(hashed, token);
    assert.equal(hashed.length, 64);
  });
});
