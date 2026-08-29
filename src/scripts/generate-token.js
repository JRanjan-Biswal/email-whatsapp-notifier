'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { generateToken } = require('../auth/token');

const root = path.join(__dirname, '..', '..');
const dataDir = path.join(root, 'data');
const tokenFile = path.join(dataDir, 'auth.token');

fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const token = generateToken();
fs.writeFileSync(tokenFile, `${token}\n`, { encoding: 'utf8', mode: 0o600 });

process.stdout.write(
  `AUTH_TOKEN generated and written to ${tokenFile}\nAuthorization: Bearer ${token}\n`,
);
