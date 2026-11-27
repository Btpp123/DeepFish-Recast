import express from 'express';
import type { ErrorRequestHandler, Express } from 'express';

import { getEngine } from './engine/index.js';
import type { EngineService } from './engine/types.js';
import { errorBody, sendError } from './http/respond.js';
import { getLlm } from './llm/index.js';
import type { LlmService } from './llm/types.js';
import { logError } from './logger.js';
import { createAnalyzeRouter } from './routes/analyze.js';
import { createEvaluateRouter } from './routes/evaluate.js';
import { createExplainRouter } from './routes/explain.js';
import { createHealthRouter } from './routes/health.js';

export interface AppDependencies {
  engine?: EngineService;
  llm?: LlmService;
}

export function createApp(dependencies: AppDependencies = {}): Express {
  const engine = dependencies.engine ?? getEngine();
  const llm = dependencies.llm ?? getLlm();
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api', createHealthRouter(engine, llm));
  app.use('/api', createAnalyzeRouter(engine));
  app.use('/api', createEvaluateRouter(engine));
  app.use('/api', createExplainRouter(engine, llm));

  app.use((req, res) => {
    sendError(
      res,
      404,
      errorBody('NOT_FOUND', '没有这个接口', `${req.method} ${req.path}`),
    );
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const message = err instanceof Error ? err.message : 'unknown error';
    logError('server', 'INTERNAL_ERROR', message);
    sendError(res, 500, errorBody('INTERNAL_ERROR', '服务器内部错误，请稍后重试'));
  };
  app.use(errorHandler);

  return app;
}
