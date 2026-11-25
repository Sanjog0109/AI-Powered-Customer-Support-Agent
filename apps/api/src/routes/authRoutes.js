import { Router } from 'express';
import { config } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, registerSchema } from '../validators/schemas.js';
import { ok } from '../utils/errors.js';
import {
  getCurrentUser,
  loginUser,
  logoutSession,
  registerCustomer,
  rotateRefreshSession
} from '../services/authService.js';

export const authRouter = Router();

const REFRESH_COOKIE_NAME = 'cc_refresh_token';

function setRefreshCookie(res, token, expiresAt) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: expiresAt,
    path: '/api/v1/auth'
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/api/v1/auth'
  });
}

authRouter.post('/register', authRateLimiter, validate({ body: registerSchema }), async (req, res, next) => {
  try {
    const result = await registerCustomer({
      ...req.validated.body,
      requestId: req.requestId
    });
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return ok(res, {
      user: result.user,
      accessToken: result.accessToken
    }, 201);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const result = await loginUser({
      ...req.validated.body,
      requestId: req.requestId
    });
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return ok(res, {
      user: result.user,
      accessToken: result.accessToken
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/refresh', authRateLimiter, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await rotateRefreshSession({
      rawRefreshToken: rawToken,
      requestId: req.requestId
    });
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return ok(res, {
      user: result.user,
      accessToken: result.accessToken
    });
  } catch (err) {
    clearRefreshCookie(res);
    return next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await logoutSession({
      rawRefreshToken: rawToken,
      userId: req.user?.id || null,
      requestId: req.requestId
    });
    clearRefreshCookie(res);
    return ok(res, { loggedOut: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await getCurrentUser(req.user.id);
    return ok(res, { user });
  } catch (err) {
    return next(err);
  }
});
