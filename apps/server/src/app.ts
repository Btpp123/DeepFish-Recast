import express from 'express';
import type { ErrorRequestHandler, Express } from 'express';

import { errorBody, sendError } from './http/respond.js';
import { createHealthRouter } from './routes/health.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api', createHealthRouter());

  app.use((req, res) => {
    sendError(
      res,
      404,
      errorBody('NOT_FOUND', '没有这个接口', `${req.method} ${req.path}`),
    );
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const message = err instanceof Error ? err.message : 'unknown error';
    // 只记录错误类型与消息，不打印请求头、请求体或任何密钥。
    console.error('[server] INTERNAL_ERROR', message);
    sendError(res, 500, errorBody('INTERNAL_ERROR', '服务器内部错误，请稍后重试'));
  };
  app.use(errorHandler);

  return app;
}
