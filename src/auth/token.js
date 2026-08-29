'use strict';

const crypto = require('node:crypto');

function generateToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashToken(token) {
  const value = typeof token === 'string' ? token : '';
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function tokensMatch(expected, provided) {
  if (typeof expected !== 'string' || expected.length === 0) return false;
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = Buffer.from(hashToken(expected), 'hex');
  const b = Buffer.from(hashToken(provided), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractBearer(header) {
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

module.exports = {
  generateToken,
  hashToken,
  tokensMatch,
  extractBearer,
};
