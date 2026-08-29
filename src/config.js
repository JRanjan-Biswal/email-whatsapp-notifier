'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { generateToken } = require('./auth/token');

function loadConfig({ root = path.join(__dirname, '..'), dataDir } = {}) {
  dotenv.config({ path: path.join(root, '.env') });

  const resolvedDataDir = dataDir || path.join(root, 'data');
  fs.mkdirSync(resolvedDataDir, { recursive: true, mode: 0o700 });

  const tokenFile = path.join(resolvedDataDir, 'auth.token');
  let authToken = (process.env.AUTH_TOKEN || '').trim();
  let generated = false;

  if (authToken.length < 32 && fs.existsSync(tokenFile)) {
    authToken = fs.readFileSync(tokenFile, 'utf8').trim();
  }

  if (authToken.length < 32) {
    authToken = generateToken();
    fs.writeFileSync(tokenFile, `${authToken}\n`, { encoding: 'utf8', mode: 0o600 });
    generated = true;
  }

  const whatsappEnabled =
    process.env.WHATSAPP_ENABLED !== 'false' && process.env.SKIP_WHATSAPP !== 'true';

  return {
    root,
    dataDir: resolvedDataDir,
    tokenFile,
    port: Number(process.env.PORT) || 3000,
    host: process.env.HOST || '127.0.0.1',
    authToken,
    generated,
    brevoApiKey: process.env.BREVO_API_KEY || '',
    senderEmail: process.env.BREVO_SENDER_EMAIL || '',
    senderName: process.env.BREVO_SENDER_NAME || 'Notifier',
    whatsappEnabled,
    trustProxy: process.env.TRUST_PROXY === '1',
  };
}

module.exports = { loadConfig };
