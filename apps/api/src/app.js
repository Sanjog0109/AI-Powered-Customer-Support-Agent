import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import yaml from 'js-yaml';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env.js';
import { logger } from './utils/logger.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/authRoutes.js';
import { customerRouter } from './routes/customerRoutes.js';
import { staffRouter } from './routes/staffRoutes.js';
import { healthRouter } from './routes/healthRoutes.js';

function loadOpenApiSpec() {
  try {
    const raw = fs.readFileSync(config.openApiFilePath, 'utf8');
    return yaml.load(raw);
  } catch {
    return {
      openapi: '3.0.3',
      info: { title: 'CommerceCare API', version: '1.0.0' },
      paths: {}
    };
  }
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);

  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id']
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.requestId,
      customProps: (req) => ({
        requestId: req.requestId,
        actorUserId: req.user?.id || null
      }),
      autoLogging: !config.isTest
    })
  );

  const openApiSpec = loadOpenApiSpec();
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.use('/api/v1/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/staff', staffRouter);
  app.use('/api/v1', customerRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
