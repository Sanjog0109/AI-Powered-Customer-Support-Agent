import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/**
 * Verifies the Bearer JWT access token and attaches req.user.
 */
export function requireAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
  }

  try {
    const payload = jwt.verify(token, config.jwtAccessSecret, {
      algorithms: ['HS256']
    });
    if (!payload?.sub || !payload?.role) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token.'));
    }
    req.user = {
      id: payload.sub,
      role: payload.role,
      email: payload.email,
      name: payload.name
    };
    return next();
  } catch {
    return next(new AppError(401, 'UNAUTHORIZED', 'Your session has expired or is invalid.'));
  }
}

/**
 * Enforces that req.user.role belongs to the permitted roles list.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource.'));
    }
    return next();
  };
}
