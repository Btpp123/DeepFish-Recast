import type { ApiErrorCode } from '@deepfish/contracts';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface LlmCompletion {
  text: string;
  model: string;
  usage?: LlmUsage;
  attempts: number;
}

export type LlmErrorCode = Extract<
  ApiErrorCode,
  | 'NO_KEY'
  | 'UPSTREAM_AUTH'
  | 'UPSTREAM_BALANCE'
  | 'UPSTREAM_RATE_LIMIT'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'NETWORK'
>;

export class LlmError extends Error {
  readonly code: LlmErrorCode;
  readonly hint?: string;
  readonly retryable: boolean;

  constructor(
    code: LlmErrorCode,
    message: string,
    options: { hint?: string; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'LlmError';
    this.code = code;
    this.retryable = Boolean(options.retryable);
    if (options.hint) this.hint = options.hint;
  }
}

export interface LlmCompleteOptions {
  temperature?: number;
  maxTokens?: number;
}

export interface LlmService {
  isConfigured(): boolean;
  complete(messages: LlmMessage[], options?: LlmCompleteOptions): Promise<LlmCompletion>;
}
