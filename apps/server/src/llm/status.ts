import { loadEnv } from '../config/env.js';

export interface LlmStatus {
  configured: boolean;
}

/**
 * 只回答“配没配”。
 * 不返回密钥、长度、打码预览、前后缀或任何派生值。
 */
export function getLlmStatus(): LlmStatus {
  loadEnv();
  return {
    configured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
  };
}
