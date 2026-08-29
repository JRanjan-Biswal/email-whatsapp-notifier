# TDD evidence — email-whatsapp-notifier

Source plan: journeys were derived during this TDD run (no `*.plan.md`).

## User journeys

1. As an API client, I want to send email, WhatsApp, or both with a caller-supplied message so the Node app never stores templates.
2. As an operator, I want every `/v1` call to require a high-entropy bearer token so anonymous clients cannot send mail or WhatsApp.
3. As an operator, I want mixed-channel partial failure to be visible so I can retry only the failed side.

## RED / GREEN

- RED: `node --test --test-reporter spec test/*.js` — 45 tests executed, 1 pass (`UnauthorizedError is 401` class existed), remaining failed with `Error: not implemented` from stubs (intended missing implementation).
- GREEN: `npm test` — 47 tests, 0 fail, ~116ms.
- Coverage: `npm run test:coverage` — statements 91.62%, branches 79.16%, functions 89.58%, lines 91.62% on `src/` (excluding boot/Baileys socket wiring).

## Test specification

| # | What is guaranteed | Test file | Type | Result | Evidence |
|---|--------------------|-----------|------|--------|----------|
| 1 | Token is high-entropy base64url; compare is SHA-256 + timingSafeEqual | `test/auth.test.js` | unit | PASS | `npm test` |
| 2 | Missing/wrong bearer → 401 `UNAUTHORIZED`, same shape | `test/api.test.js` | integration | PASS | `npm test` |
| 3 | Email payload is posted to Brevo with caller HTML and no `templateId` | `test/email.test.js` | unit | PASS | `npm test` |
| 4 | `templateId` in the request is rejected | `test/validation.test.js` | unit | PASS | `npm test` |
| 5 | WhatsApp send is refused when the client is not ready | `test/whatsapp.test.js` | unit | PASS | `npm test` |
| 6 | Concurrent WhatsApp sends are serialized | `test/whatsapp.test.js` | unit | PASS | `npm test` |
| 7 | `channel=both` mixed failure returns 207 | `test/api.test.js` | integration | PASS | `npm test` |
| 8 | Unexpected errors return 500 without stack/secrets | `test/api.test.js` | integration | PASS | `npm test` |
| 9 | Brevo 5xx is retried; 4xx is not; API key is redacted | `test/email.test.js` | unit | PASS | `npm test` |

## Coverage gaps (intentional)

- `src/index.js`, `src/whatsappClient.js`, `src/config.js`, `src/scripts/` — process boot / Puppeteer / filesystem; excluded from the coverage gate.
- Rate-limiter middleware path is off in tests (`rateLimit: false`) so it does not hit live HTTP.
