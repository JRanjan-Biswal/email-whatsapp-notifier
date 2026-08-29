'use strict';

const { UnauthorizedError } = require('../errors');
const { extractBearer, tokensMatch } = require('../auth/token');

function requireAuth(authToken) {
  return function authMiddleware(req, _res, next) {
    const provided = extractBearer(req.headers.authorization);
    if (!tokensMatch(authToken, provided)) {
      next(new UnauthorizedError());
      return;
    }
    next();
  };
}

module.exports = { requireAuth };
