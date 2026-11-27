import type { ApiError } from '@deepfish/contracts';

import { EngineError } from '../engine/types.js';
import { errorBody } from '../http/respond.js';

export function engineHttpStatus(code: EngineError['code']): number {
  if (code === 'ENGINE_MISSING') return 503;
  if (code === 'ENGINE_TIMEOUT') return 504;
  return 502;
}

export function engineApiError(error: unknown): { status: number; error: ApiError } {
  if (error instanceof EngineError) {
    return {
      status: engineHttpStatus(error.code),
      error: errorBody(error.code, error.message, error.hint),
    };
  }

  return {
    status: 500,
    error: errorBody('INTERNAL_ERROR', '引擎调用失败，请稍后重试'),
  };
}
