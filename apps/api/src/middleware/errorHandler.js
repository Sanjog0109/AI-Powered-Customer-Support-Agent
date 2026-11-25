import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/**
 * Global error handler emitting the uniform API error envelope without leaking stack traces or secrets.
 */
export function errorHandler(err, req, res, _next) {
  const requestId = req.requestId || 'unknown';

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details || []
      },
      meta: { requestId }
    });
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message
    }));
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted information.',
        details
      },
      meta: { requestId }
    });
  }

  if (err?.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'A record with this unique identifier already exists.',
        details: []
      },
      meta: { requestId }
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        details: []
      },
      meta: { requestId }
    });
  }

  logger.error({
    requestId,
    route: req.originalUrl,
    method: req.method,
    errorName: err?.name || 'Error',
    errorCode: err?.code || 'INTERNAL_ERROR'
  }, 'Unhandled API error');

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred. Please try again.',
      details: []
    },
    meta: { requestId }
  });
}

export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
      details: []
    },
    meta: { requestId: req.requestId || 'unknown' }
  });
}
