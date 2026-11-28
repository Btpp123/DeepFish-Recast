import { Chess } from 'chess.js';
import { Router } from 'express';

import { explainRequestSchema } from '@deepfish/contracts';
import type { AnalyzeResult, EngineSnapshot, ExplainData } from '@deepfish/contracts';

import { buildFacts } from '../coach/facts.js';
import { buildKnowledge } from '../coach/knowledge.js';
import { buildExplainPrompt } from '../coach/prompt.js';
import { terminalAnalysis } from '../engine/terminal.js';
import type { EngineService } from '../engine/types.js';
import { errorBody, sendError, sendOk } from '../http/respond.js';
import { logEvent } from '../logger.js';
import { LlmError } from '../llm/types.js';
import type { LlmService } from '../llm/types.js';

const ANALYZE_TIMEOUT_MS = 6000;

function samePosition(a: string, b: string): boolean {
  return a.trim().split(/\s+/).slice(0, 4).join(' ')
    === b.trim().split(/\s+/).slice(0, 4).join(' ');
}

function verifyMove(beforeFen: string | undefined, san: string | undefined, expectedFen: string): string | null {
  if (!beforeFen || !san) return null;

  try {
    const game = new Chess(beforeFen);
    game.move(san);
    return samePosition(game.fen(), expectedFen) ? beforeFen : null;
  } catch {
    return null;
  }
}

function snapshotOf(result: AnalyzeResult): EngineSnapshot {
  return {
    score: result.score,
    best: result.best,
    pvSan: result.pvSan,
    alternatives: result.alternatives,
    depth: result.stats.depth,
  };
}

async function analyzeSnapshot(
  engine: EngineService,
  fen: string,
): Promise<EngineSnapshot | null> {
  const terminal = terminalAnalysis(fen);
  if (terminal) return snapshotOf(terminal);
  if (!engine.isAvailable()) return null;

  try {
    const result = await engine.analyze(fen, {
      depth: 18,
      multipv: 3,
      timeoutMs: ANALYZE_TIMEOUT_MS,
    });
    return snapshotOf(result);
  } catch {
    return null;
  }
}

const SUMMARY_MARKER = /^(记住|总结|一句话记住|要点)/;

/**
 * 模型经常在【要点】前多写一段“记住 / 总结”。
 * 这里按行级从正文尾部删掉它，并把被删掉的短句交回去，必要时当作要点兜底。
 * 只看最后 4 个非空行，避免误删正文中间的句子。
 */
function dropSummaryTail(body: string): { text: string; tail: string } {
  const lines = body.split('\n');
  const nonEmpty = lines
    .map((line, index) => ({ text: line.trim(), index }))
    .filter((item) => item.text.length > 0);

  const start = Math.max(0, nonEmpty.length - 4);
  let markerIndex = -1;
  for (let i = nonEmpty.length - 1; i >= start; i -= 1) {
    if (SUMMARY_MARKER.test(nonEmpty[i]!.text)) {
      markerIndex = nonEmpty[i]!.index;
      break;
    }
  }
  if (markerIndex < 0) return { text: body.trim(), tail: '' };

  const kept = lines.slice(0, markerIndex).join('\n').trim();
  // 整段正文只有“记住 + 一句话”时，不要清空正文。
  if (!kept) return { text: body.trim(), tail: '' };

  const markerText = lines[markerIndex]!.trim();
  const inline = markerText.replace(/^(记住|总结|一句话记住|要点)\s*[:：]?\s*/, '').trim();
  const rest = lines.slice(markerIndex + 1).join(' ').replace(/\s+/g, ' ').trim();
  const tail = [inline, rest].filter(Boolean).join(' ').trim();

  return { text: kept, tail };
}

function splitPoint(text: string): { text: string; point: string } {
  const match = /【要点】\s*([^\n]+)/.exec(text);
  let point = match?.[1]?.trim().slice(0, 60) ?? '';
  const body = text.replace(/【要点】[\s\S]*$/, '').trim();
  const cleaned = body ? dropSummaryTail(body) : { text: '', tail: '' };

  // 模型没写【要点】、只写了“记住 + 一句话”时，把那句话收为要点，避免丢信息。
  if (!point && cleaned.tail) point = cleaned.tail.replace(/\s+/g, ' ').slice(0, 60);
  return { text: cleaned.text || text.trim(), point };
}

function statusForLlmError(code: LlmError['code']): number {
  if (code === 'NO_KEY') return 503;
  if (code === 'UPSTREAM_RATE_LIMIT') return 429;
  if (code === 'UPSTREAM_TIMEOUT') return 504;
  return 502;
}

export function createExplainRouter(engine: EngineService, llm: LlmService): Router {
  const router = Router();

  router.post('/explain', async (req, res) => {
    const startedAt = Date.now();
    const parsed = explainRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? '请求参数不合法';
      logEvent('explain', { route: 'explain', code: 'BAD_REQUEST', ms: Date.now() - startedAt });
      sendError(res, 400, errorBody('BAD_REQUEST', '请求参数不合法', message));
      return;
    }

    const request = parsed.data;

    try {
      new Chess(request.fen);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logEvent('explain', { route: 'explain', code: 'BAD_FEN', ms: Date.now() - startedAt });
      sendError(res, 400, errorBody('BAD_FEN', `这个局面看不懂：${message}`));
      return;
    }

    const verifiedBeforeFen = verifyMove(request.beforeFen, request.san, request.fen);
    const verifiedPrevFen = verifiedBeforeFen
      ? verifyMove(request.prevFen, request.prevSan, verifiedBeforeFen)
      : null;
    const moveVerified = Boolean(verifiedBeforeFen);

    const [engineAfter, engineBefore] = await Promise.all([
      analyzeSnapshot(engine, request.fen),
      verifiedBeforeFen ? analyzeSnapshot(engine, verifiedBeforeFen) : Promise.resolve(null),
    ]);

    const facts = buildFacts({
      fen: request.fen,
      beforeFen: verifiedBeforeFen,
      prevFen: verifiedPrevFen,
      prevSan: verifiedPrevFen ? request.prevSan ?? null : null,
      san: request.san,
      ply: request.ply,
      color: request.color,
      engine: engineAfter,
      engineBefore,
      swing: request.swing ?? null,
      history: request.history,
      opening: request.opening,
      annotation: request.annotation ?? null,
      recap: request.recap ?? [],
      question: request.question ?? null,
      gameOver: Boolean(request.gameOver),
    });

    const knowledge = buildKnowledge({
      phase: facts.phase,
      motifs: facts.motifs,
      hasMate: facts.motifs.includes('将杀') || facts.threats.mates.length > 0,
      materialDiff: facts.material.diff,
    });

    const prompt = buildExplainPrompt(facts, knowledge, { moveVerified });

    if (request.dryRun) {
      if (process.env.NODE_ENV === 'production') {
        sendError(res, 400, errorBody('BAD_REQUEST', '预演模式只在开发环境可用'));
        return;
      }
      logEvent('explain', {
        route: 'explain',
        code: 'DRY_RUN',
        ms: Date.now() - startedAt,
        depth: engineBefore?.depth ?? null,
        ply: request.ply,
      });
      sendOk(res, {
        system: prompt.system,
        user: prompt.user,
        meta: prompt.meta,
      });
      return;
    }

    if (!llm.isConfigured()) {
      logEvent('explain', {
        route: 'explain',
        code: 'NO_KEY',
        ms: Date.now() - startedAt,
        ply: request.ply,
      });
      sendError(
        res,
        503,
        errorBody(
          'NO_KEY',
          '还没有配置 DeepSeek 密钥',
          '在 .env 中填写 DEEPSEEK_API_KEY 后重启服务',
        ),
      );
      return;
    }

    try {
      const completion = await llm.complete([
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ], { temperature: 0.7, maxTokens: 1200 });

      const { text, point } = splitPoint(completion.text);
      const data: ExplainData = {
        text,
        point,
        model: completion.model,
        attempts: completion.attempts,
        elapsedMs: Date.now() - startedAt,
        ...(completion.usage ? { usage: completion.usage } : {}),
        meta: prompt.meta,
      };

      logEvent('explain', {
        route: 'explain',
        code: 'OK',
        ms: data.elapsedMs,
        chars: data.text.length,
        attempts: data.attempts,
        ply: request.ply,
      });
      sendOk(res, data);
    } catch (error) {
      const llmError = error instanceof LlmError
        ? error
        : new LlmError('UPSTREAM_ERROR', error instanceof Error ? error.message : String(error));

      logEvent('explain', {
        route: 'explain',
        code: llmError.code,
        ms: Date.now() - startedAt,
        ply: request.ply,
      });
      sendError(
        res,
        statusForLlmError(llmError.code),
        errorBody(llmError.code, llmError.message, llmError.hint),
      );
    }
  });

  return router;
}
