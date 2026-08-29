'use strict';

const SECRETS = ['authorization', 'api-key', 'api_key', 'token', 'password', 'secret'];

function redactValue(key, value) {
  if (value == null) return value;
  const lowered = String(key).toLowerCase();
  if (SECRETS.some((s) => lowered.includes(s))) return '[redacted]';
  return value;
}

function log(level, message, meta = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(meta)) {
    safe[key] = redactValue(key, value);
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    ...safe,
  });
  if (level === 'error') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

module.exports = {
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta),
};
