import { Chess } from 'chess.js';
import { Router } from 'express';

import { analyzeRequestSchema } from '@deepfish/contracts';
import type { AnalyzeResult } from '@deepfish/contracts';

import { terminalAnalysis } from '../engine/terminal.js';
import type { EngineService } from '../engine/types.js';
import { errorBody, sendError, sendOk } from '../http/respond.js';
import { logEvent } from '../logger.js';
import { engineApiError } from './engine-error.js';

export function createAnalyzeRouter(engine: EngineService): Router {
  const router = Router();

  router.post('/analyze', async (req, res) => {
    const startedAt = Date.now();
    const parsed = analyzeRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? '请求参数不合法';
      logEvent('analyze', {
        route: 'analyze',
        code: 'BAD_REQUEST',
        ms: Date.now() - startedAt,
      });
      sendError(res, 400, errorBody('BAD_REQUEST', '请求参数不合法', message));
      return;
    }

    const {
      fen,
      depth = 16,
      multipv = 1,
      timeoutMs = 6000,
    } = parsed.data;

    let terminal: AnalyzeResult | null = null;
    try {
      new Chess(fen);
      terminal = terminalAnalysis(fen);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logEvent('analyze', {
        route: 'analyze',
        code: 'BAD_FEN',
        ms: Date.now() - startedAt,
      });
      sendError(res, 400, errorBody('BAD_FEN', `这个局面看不懂：${message}`));
      return;
    }

    if (terminal) {
      logEvent('analyze', {
        route: 'analyze',
        code: 'OK',
        ms: Date.now() - startedAt,
        depth: 0,
        multipv,
      });
      sendOk(res, terminal);
      return;
    }

    if (!engine.isAvailable()) {
      logEvent('analyze', {
        route: 'analyze',
        code: 'ENGINE_MISSING',
        ms: Date.now() - startedAt,
      });
      sendError(
        res,
        503,
        errorBody(
          'ENGINE_MISSING',
          'Stockfish 引擎不可用',
          '把引擎放进 stockfish/，或用 STOCKFISH_PATH 指定',
        ),
      );
      return;
    }

    try {
      const result = await engine.analyze(fen, { depth, multipv, timeoutMs });
      logEvent('analyze', {
        route: 'analyze',
        code: 'OK',
        ms: Date.now() - startedAt,
        depth,
        multipv,
      });
      sendOk(res, result);
    } catch (error) {
      const mapped = engineApiError(error);
      logEvent('analyze', {
        route: 'analyze',
        code: mapped.error.code,
        ms: Date.now() - startedAt,
        depth,
        multipv,
      });
      sendError(res, mapped.status, mapped.error);
    }
  });

  return router;
}
