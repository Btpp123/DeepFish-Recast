import type { Response } from 'express';

import type { ApiError, ApiErrorCode } from '@deepfish/contracts';

export function sendOk<T>(res: Response, data: T): void {
  res.json({ ok: true, data });
}

export function sendError(res: Response, status: number, error: ApiError): void {
  res.status(status).json({ ok: false, error });
}

export function errorBody(
  code: ApiErrorCode,
  message: string,
  hint?: string,
): ApiError {
  return hint ? { code, message, hint } : { code, message };
}
