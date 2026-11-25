import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { config } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/live', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'live',
      service: 'commercecare-api',
      aiProvider: config.aiProvider,
      aiModel: config.aiProvider === 'mock' ? 'mock-deterministic-v1' : config.geminiModel,
      demoMode: true
    },
    meta: { requestId: req.requestId }
  });
});

healthRouter.get('/ready', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({
      success: true,
      data: {
        status: 'ready',
        database: 'connected',
        aiProvider: config.aiProvider,
        demoMode: true
      },
      meta: { requestId: req.requestId }
    });
  } catch {
    return res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection check failed.',
        details: []
      },
      meta: { requestId: req.requestId }
    });
  }
});
