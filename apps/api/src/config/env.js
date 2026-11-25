import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');

dotenv.config({ path: path.resolve(repoRoot, '.env') });
dotenv.config();

/**
 * Loads and validates runtime environment configuration.
 * Secrets are never exposed to frontend bundles.
 */
export function getConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number(process.env.PORT || 4000);
  const aiProvider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();

  return {
    nodeEnv,
    isTest: nodeEnv === 'test',
    isProd: nodeEnv === 'production',
    port,
    databaseUrl: process.env.DATABASE_URL || 'postgresql://commercecare:commercecare_dev_password@localhost:5432/commercecare?schema=public',
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET || (nodeEnv === 'production' ? '' : 'dev_only_access_secret_do_not_use_in_prod_32chars'),
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || (nodeEnv === 'production' ? '' : 'dev_only_refresh_secret_do_not_use_in_prod_32chars'),
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
    refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7),
    corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    webOrigin: process.env.WEB_ORIGIN || 'http://localhost:5173',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    aiProvider: aiProvider === 'mock' ? 'mock' : 'gemini',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    aiMaxToolRounds: Math.min(Math.max(Number(process.env.AI_MAX_TOOL_ROUNDS || 4), 1), 6),
    aiRequestTimeoutMs: Math.max(Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000), 1000),
    returnWindowDays: Math.max(Number(process.env.RETURN_WINDOW_DAYS || 30), 1),
    refundReviewThresholdInr: Number(process.env.REFUND_REVIEW_THRESHOLD_INR || 5000),
    logLevel: process.env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    policyFilePath: process.env.POLICY_FILE_PATH || path.resolve(repoRoot, 'policy/return-policy.md'),
    openApiFilePath: process.env.OPENAPI_FILE_PATH || path.resolve(repoRoot, 'docs/openapi.yaml')
  };
}

export const config = getConfig();
