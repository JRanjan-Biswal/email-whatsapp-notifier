# Email + WhatsApp Notifier

Small Node.js HTTP API that sends **email** (Brevo), **WhatsApp** (Baileys), or **both**.

The caller always supplies the message/HTML. This app does **not** store or render templates (`templateId` is rejected).

Every `/v1/*` route requires a bearer token. Requests without it, or with the wrong token, are rejected.

WhatsApp uses [Baileys](https://github.com/WhiskeySockets/Baileys) (WebSocket protocol). **Chrome is not required.**

## Setup

```bash
cd email-whatsapp-notifier
npm install
```

Edit `.env`:

| Variable | Purpose |
| --- | --- |
| `AUTH_TOKEN` | Optional. If omitted, a token is generated on first boot and saved to `data/auth.token` (mode `600`). |
| `BREVO_API_KEY` | Brevo transactional API key |
| `BREVO_SENDER_EMAIL` | Verified sender in Brevo (required to send email) |
| `BREVO_SENDER_NAME` | Sender display name |
| `HOST` / `PORT` | Default `127.0.0.1:3000` (loopback only) |
| `WHATSAPP_ENABLED` | `false` to run email-only |

```bash
npm start
```

On first WhatsApp login a QR code is printed in the terminal. Scan it in WhatsApp → **Linked devices**. The session is persisted under `data/baileys_auth/` (small JSON keys, not a browser profile).

If you need to mint a new API token:

```bash
npm run generate-token
```

## Auth

```
Authorization: Bearer <AUTH_TOKEN>
```

Missing or incorrect tokens both return:

```json
{ "error": { "code": "UNAUTHORIZED", "message": "Authentication required" } }
```

Comparison is SHA-256 + `timingSafeEqual` (no early length leak on the raw token).

## Send

`POST /v1/notify`

### Email only

```bash
curl -sS http://127.0.0.1:3000/v1/notify \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "email",
    "email": {
      "to": "ada@example.com",
      "subject": "Invoice",
      "html": "<p>Your invoice is attached in this HTML.</p>"
    }
  }'
```

Plain text is also fine (`message` or `email.text`). If HTML is omitted, the text is escaped and wrapped so Brevo still receives `htmlContent`.

### WhatsApp only

Phone numbers must include the country code (e.g. India `9198…`). Spaces, `+`, and dashes are stripped.

```bash
curl -sS http://127.0.0.1:3000/v1/notify \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "whatsapp",
    "message": "OTP 123456",
    "whatsapp": { "to": "+91 98765 43210" }
  }'
```

### Both

```bash
curl -sS http://127.0.0.1:3000/v1/notify \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "both",
    "email": {
      "to": "ada@example.com",
      "subject": "Hello",
      "html": "<p>Hello</p>"
    },
    "whatsapp": { "to": "919876543210", "message": "Hello" }
  }'
```

Responses:

- `200` — every requested channel succeeded (`ok: true`)
- `207` — mixed success (check `results`)
- `422` — validation
- `401` — bad/missing token
- `503` — WhatsApp session not ready

`GET /health` is public (no token) and only reports whether WhatsApp is connected.

`GET /v1/status` requires the token.

## Safety notes

- Bind stays on loopback unless you set `HOST=0.0.0.0`.
- Rate limit: 30 requests / minute / IP on `/v1`.
- JSON body cap: `100kb`.
- Secrets are not written to logs. Rotate the Brevo key if it was pasted into chat or committed.
- Baileys is an unofficial WhatsApp client. Keep the process running; re-scan QR if the session files are deleted or WhatsApp unlinks the device.
- Set `BREVO_SENDER_EMAIL` to a sender you have verified in Brevo or email sends fail closed.

## Tests

```bash
npm test
npm run test:coverage
```
