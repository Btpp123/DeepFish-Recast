import { scrubSecrets } from './llm/scrub.js';

const ALLOWED_FIELDS = new Set([
  'route',
  'code',
  'ms',
  'depth',
  'multipv',
  'count',
  'chars',
  'attempts',
  'ply',
  'engine',
]);

/**
 * 结构化日志白名单。
 * 不打印请求头、请求体、FEN、提示词正文或任何密钥。
 */
export function logEvent(event: string, fields: Record<string, unknown>): void {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (ALLOWED_FIELDS.has(key)) safe[key] = value;
  }
  console.log(`[${event}]`, JSON.stringify(safe));
}

export function logError(event: string, code: string, message: string): void {
  console.error(`[${event}]`, code, scrubSecrets(message));
}
