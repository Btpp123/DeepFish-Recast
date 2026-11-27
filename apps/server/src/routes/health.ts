import { Router } from 'express';

import { healthDataSchema } from '@deepfish/contracts';
import type { HealthData } from '@deepfish/contracts';

import { getRuntimeConfig } from '../config/env.js';
import type { EngineService } from '../engine/types.js';
import { getLlmStatus } from '../llm/status.js';
import { sendOk } from '../http/respond.js';

export function createHealthRouter(engine: EngineService): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const config = getRuntimeConfig();
    const data: HealthData = {
      server: 'ok',
      version: config.version,
      engine: { available: engine.isAvailable() },
      llm: getLlmStatus(),
    };

    // 防御性校验：以后若有人往响应里加了敏感字段，开发期会立刻报错。
    healthDataSchema.parse(data);
    sendOk(res, data);
  });

  return router;
}
