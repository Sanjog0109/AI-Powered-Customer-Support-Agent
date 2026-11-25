import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

function makeLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max: config.isTest ? 1000 : max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
          details: []
        },
        meta: { requestId: req.requestId || 'unknown' }
      });
    }
  });
}

export const authRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.'
});

export const messageRateLimiter = makeLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many messages sent in a short time. Please pause briefly.'
});

export const refundRateLimiter = makeLimiter({
  windowMs: 5 * 60 * 1000,
  max: 25,
  message: 'Too many refund requests submitted in a short window. Please wait a moment.'
});
