import pino from 'pino';
import { config } from '../config/env.js';

/**
 * Structured logger with automatic redaction of credentials, tokens, and cookies.
 */
export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'passwordHash',
      'token',
      'refreshToken',
      'accessToken',
      'geminiApiKey',
      'GEMINI_API_KEY',
      '*.password',
      '*.token',
      '*.authorization',
      '*.cookie'
    ],
    censor: '[REDACTED]'
  }
});
