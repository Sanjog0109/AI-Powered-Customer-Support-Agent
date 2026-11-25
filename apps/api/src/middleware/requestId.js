import crypto from 'node:crypto';

/**
 * Attaches a unique request ID to each request and response header.
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const requestId = typeof incoming === 'string' && incoming.trim().length > 0 && incoming.length <= 64
    ? incoming.trim()
    : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
