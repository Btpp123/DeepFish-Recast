import { DeepSeekClient } from './deepseek.js';
import type { LlmService } from './types.js';

let singleton: LlmService | null = null;

export function getLlm(): LlmService {
  if (!singleton) singleton = new DeepSeekClient();
  return singleton;
}

export type { LlmService } from './types.js';
