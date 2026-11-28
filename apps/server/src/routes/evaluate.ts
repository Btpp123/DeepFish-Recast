import { Chess } from 'chess.js';
import { Router } from 'express';

import { evaluateRequestSchema } from '@deepfish/contracts';
import type { AnalyzeResult, EvaluateData, EvaluateItem } from '@deepfish/contracts';

import { terminalAnalysis } from '../engine/terminal.js';
import type { EngineService } from '../engine/types.js';
import { errorBody, sendError, sendOk } from '../http/respond.js';
import { logEvent } from '../logger.js';
import { engineApiError } from './engine-error.js';

const EVALUATE_TIMEOUT_MS = 6000;

export function createEvaluateRouter(engine: EngineService): Router {
  const router = Router();

  router.post('/evaluate', async (req, res) => {
    const startedAt = Date.now();
    const parsed = evaluateRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? '请求参数不合法';
      logEvent('evaluate', {
        route: 'evaluate',
        code: 'BAD_REQUEST',
        ms: Date.now() - startedAt,
      });
      sendError(res, 400, errorBody('BAD_REQUEST', '请求参数不合法', message));
      return;
    }

    if (!engine.isAvailable()) {
      logEvent('evaluate', {
        route: 'evaluate',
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

    const depth = parsed.data.depth ?? 10;
    const timeoutMs = parsed.data.timeoutMs ?? EVALUATE_TIMEOUT_MS;
    const results: EvaluateItem[] = [];

    for (const fen of parsed.data.fens) {
      let terminal: AnalyzeResult | null = null;
      try {
        new Chess(fen);
        terminal = terminalAnalysis(fen);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          fen,
          ok: false,
          error: errorBody('BAD_FEN', `这个局面看不懂：${message}`),
        });
        continue;
      }

      if (terminal) {
        results.push({
          fen,
          ok: true,
          score: terminal.score,
          best: null,
        });
        continue;
      }

      try {
        const analysis = await engine.analyze(fen, {
          depth,
          multipv: 1,
          timeoutMs,
        });
        results.push({
          fen,
          ok: true,
          score: analysis.score,
          best: analysis.best,
        });
      } catch (error) {
        results.push({
          fen,
          ok: false,
          error: engineApiError(error).error,
        });
      }
    }

    const data: EvaluateData = {
      depth,
      elapsedMs: Date.now() - startedAt,
      results,
    };

    logEvent('evaluate', {
      route: 'evaluate',
      code: 'OK',
      ms: data.elapsedMs,
      count: results.length,
      depth,
    });
    sendOk(res, data);
  });

  return router;
}
