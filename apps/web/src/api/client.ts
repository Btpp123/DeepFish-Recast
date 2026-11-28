import {
  analyzeResultSchema,
  apiResponseSchema,
  evaluateDataSchema,
  explainDataSchema,
  healthDataSchema,
} from '@deepfish/contracts';
import type {
  AnalyzeResult,
  ApiResponse,
  EvaluateData,
  ExplainData,
  ExplainRequest,
  HealthData,
} from '@deepfish/contracts';
import type { z } from 'zod';

async function postApi<T>(
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
): Promise<ApiResponse<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    const payload: unknown = await response.json();
    const parsed = apiResponseSchema(schema).safeParse(payload);

    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: '服务返回了无法识别的数据',
        },
      };
    }

    return parsed.data as ApiResponse<T>;
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK',
        message: '连不上本机后端',
        hint: '确认 npm run dev 正在运行',
      },
    };
  }
}

export async function fetchHealth(): Promise<ApiResponse<HealthData>> {
  try {
    const response = await fetch('/api/health', {
      headers: { Accept: 'application/json' },
    });
    const body: unknown = await response.json();
    const parsed = apiResponseSchema(healthDataSchema).safeParse(body);

    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: '健康检查返回了无法识别的数据',
        },
      };
    }

    return parsed.data;
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK',
        message: '连不上本机后端',
        hint: '确认 npm run dev 正在运行',
      },
    };
  }
}

export function analyzePosition(
  fen: string,
  options: { depth?: number; multipv?: 1 | 2 | 3; timeoutMs?: number } = {},
): Promise<ApiResponse<AnalyzeResult>> {
  return postApi('/api/analyze', {
    fen,
    depth: options.depth ?? 16,
    multipv: options.multipv ?? 3,
    timeoutMs: options.timeoutMs ?? 6000,
  }, analyzeResultSchema);
}

export function evaluatePositions(
  fens: string[],
  depth = 10,
  timeoutMs?: number,
): Promise<ApiResponse<EvaluateData>> {
  return postApi('/api/evaluate', {
    fens,
    depth,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  }, evaluateDataSchema);
}

export function explainPosition(
  request: ExplainRequest,
): Promise<ApiResponse<ExplainData>> {
  return postApi('/api/explain', request, explainDataSchema);
}
