import { Router } from 'express';

import { healthDataSchema } from '@deepfish/contracts';
import type { HealthData } from '@deepfish/contracts';

import { engineAvailable, getRuntimeConfig } from '../config/env.js';
import { sendOk } from '../http/respond.js';

export function createHealthRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const config = getRuntimeConfig();
    const data: HealthData = {
      server: 'ok',
      version: config.version,
      engine: { available: engineAvailable() },
      llm: { configured: config.llmConfigured },
    };

    // 防御性校验：以后若有人往响应里加了敏感字段，开发期会立刻报错。
    healthDataSchema.parse(data);
    sendOk(res, data);
  });

  return router;
}
