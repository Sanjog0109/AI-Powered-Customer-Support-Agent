import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { config } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { recordAuditEvent } from './auditService.js';

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      name: user.name
    },
    config.jwtAccessSecret,
    {
      algorithm: 'HS256',
      expiresIn: config.accessTokenTtl
    }
  );
}

function computeRefreshExpiry() {
  const expiresAt = new Date();
  expiresAt.setUTCDate(expiresAt.getUTCDate() + config.refreshTokenTtlDays);
  return expiresAt;
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt
  };
}

/**
 * Registers a new CUSTOMER account. Role cannot be chosen by client input.
 */
export async function registerCustomer({ name, email, password, requestId }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = computeRefreshExpiry();

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'CUSTOMER',
        isActive: true
      }
    });

    await tx.refreshSession.create({
      data: {
        userId: created.id,
        tokenHash,
        expiresAt
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: created.id,
      action: 'CUSTOMER_REGISTERED',
      entityType: 'User',
      entityId: created.id,
      requestId,
      metadata: { role: 'CUSTOMER' }
    });

    return created;
  }, TX_OPTIONS);

  return {
    user: sanitizeUser(user),
    accessToken: signAccessToken(user),
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt
  };
}

/**
 * Authenticates a customer, support, or admin user and issues JWT + refresh session.
 */
export async function loginUser({ email, password, requestId }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

  if (!user || !user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = computeRefreshExpiry();

  await prisma.$transaction(async (tx) => {
    await tx.refreshSession.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: user.id,
      action: 'USER_LOGGED_IN',
      entityType: 'User',
      entityId: user.id,
      requestId,
      metadata: { role: user.role }
    });
  }, TX_OPTIONS);

  return {
    user: sanitizeUser(user),
    accessToken: signAccessToken(user),
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt
  };
}

/**
 * Rotates a refresh token. Detects token reuse and revokes active user sessions on replay.
 */
export async function rotateRefreshSession({ rawRefreshToken, requestId }) {
  if (!rawRefreshToken) {
    throw new AppError(401, 'REFRESH_REQUIRED', 'Refresh session is missing.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshSession.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (!existing) {
    throw new AppError(401, 'INVALID_REFRESH', 'Invalid refresh session.');
  }

  if (existing.revokedAt) {
    // Reuse of a rotated/revoked token indicates potential theft: revoke all sessions for this user.
    await prisma.$transaction(async (tx) => {
      await tx.refreshSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      await recordAuditEvent(tx, {
        actorUserId: existing.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        entityType: 'RefreshSession',
        entityId: existing.id,
        requestId,
        metadata: { revokedAllSessions: true }
      });
    }, TX_OPTIONS);
    throw new AppError(401, 'INVALID_REFRESH', 'Refresh session has been revoked.');
  }

  if (existing.expiresAt <= new Date() || !existing.user?.isActive) {
    throw new AppError(401, 'EXPIRED_REFRESH', 'Refresh session has expired.');
  }

  const newRawToken = crypto.randomBytes(48).toString('hex');
  const newTokenHash = hashToken(newRawToken);
  const newExpiresAt = computeRefreshExpiry();

  await prisma.$transaction(async (tx) => {
    const newSession = await tx.refreshSession.create({
      data: {
        userId: existing.userId,
        tokenHash: newTokenHash,
        expiresAt: newExpiresAt
      }
    });

    await tx.refreshSession.update({
      where: { id: existing.id },
      data: {
        revokedAt: new Date(),
        replacedById: newSession.id
      }
    });
  }, TX_OPTIONS);

  return {
    user: sanitizeUser(existing.user),
    accessToken: signAccessToken(existing.user),
    refreshToken: newRawToken,
    refreshExpiresAt: newExpiresAt
  };
}

/**
 * Revokes the current refresh session on logout.
 */
export async function logoutSession({ rawRefreshToken, userId = null, requestId }) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshSession.findUnique({ where: { tokenHash } });
  if (existing && !existing.revokedAt) {
    await prisma.$transaction(async (tx) => {
      await tx.refreshSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() }
      });
      await recordAuditEvent(tx, {
        actorUserId: userId || existing.userId,
        action: 'USER_LOGGED_OUT',
        entityType: 'RefreshSession',
        entityId: existing.id,
        requestId,
        metadata: {}
      });
    }, TX_OPTIONS);
  }
}

/**
 * Returns the authenticated user's current profile.
 */
export async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account not found or disabled.');
  }
  return sanitizeUser(user);
}
