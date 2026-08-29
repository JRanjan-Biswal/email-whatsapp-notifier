'use strict';

const fs = require('node:fs');
const path = require('node:path');
const qrcode = require('qrcode-terminal');
const QRCode = require('qrcode');
const pino = require('pino');
const logger = require('./logger');

async function loadBaileys() {
  const mod = await import('@whiskeysockets/baileys');
  const makeWASocket = mod.default || mod.makeWASocket;
  return {
    makeWASocket,
    useMultiFileAuthState: mod.useMultiFileAuthState,
    DisconnectReason: mod.DisconnectReason,
    Browsers: mod.Browsers,
  };
}

function startBaileys(config, service) {
  let sock = null;
  let shuttingDown = false;
  let started = false;

  async function connect() {
    const { makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = await loadBaileys();
    const authDir = path.join(config.dataDir, 'baileys_auth');
    const { state, saveCreds } = await useMultiFileAuthState(authDir);

    sock = makeWASocket({
      auth: state,
      logger: pino({ level: 'silent' }),
      browser: Browsers && Browsers.ubuntu ? Browsers.ubuntu('Notifier') : undefined,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    service.attachClient(sock);
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update || {};

      if (qr) {
        const txtPath = path.join(config.dataDir, 'whatsapp-qr.txt');
        const pngPath = path.join(config.dataDir, 'whatsapp-qr.png');
        qrcode.generate(qr, { small: true }, (art) => {
          fs.writeFileSync(txtPath, `${art}\n`, { encoding: 'utf8' });
        });
        QRCode.toFile(pngPath, qr, { type: 'png', width: 480, margin: 2, errorCorrectionLevel: 'M' }).catch((err) => {
          logger.warn('whatsapp qr png failed', { message: err && err.message });
        });
        logger.info('whatsapp qr ready — do not use pm2 logs; run: cat data/whatsapp-qr.txt');
      }

      if (connection === 'open') {
        service.setReady(true);
        logger.info('whatsapp ready');
        for (const name of ['whatsapp-qr.txt', 'whatsapp-qr.png']) {
          try {
            fs.unlinkSync(path.join(config.dataDir, name));
          } catch {
            // ignore
          }
        }
        return;
      }

      if (connection === 'close') {
        service.setReady(false);
        service.attachClient(null);
        const status =
          lastDisconnect &&
          lastDisconnect.error &&
          lastDisconnect.error.output &&
          lastDisconnect.error.output.statusCode;
        const loggedOut = DisconnectReason && status === DisconnectReason.loggedOut;
        logger.warn('whatsapp disconnected', { status: String(status || ''), loggedOut: Boolean(loggedOut) });
        if (!shuttingDown && !loggedOut) {
          connect().catch((err) => {
            logger.error('whatsapp reconnect failed', { message: err && err.message });
          });
        }
      }
    });

    return sock;
  }

  return {
    async start() {
      if (started) return;
      started = true;
      await connect();
    },
    async end() {
      shuttingDown = true;
      service.setReady(false);
      if (sock) {
        try {
          sock.end(undefined);
        } catch {
          // ignore
        }
        sock = null;
      }
    },
  };
}

module.exports = { startBaileys };
