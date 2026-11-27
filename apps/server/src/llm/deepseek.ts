import { LlmError } from './types.js';
import type {
  LlmCompleteOptions,
  LlmCompletion,
  LlmMessage,
  LlmService,
  LlmUsage,
} from './types.js';
import { scrubSecrets } from './scrub.js';

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_TIMEOUT_MS = 60000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKENS = 1200;

const HINTS: Record<string, string> = {
  NO_KEY: '在 .env 中填写 DEEPSEEK_API_KEY 后刷新页面。',
  UPSTREAM_AUTH: '检查 .env 里的密钥是否有效、是否过期，然后重试。',
  UPSTREAM_BALANCE: 'DeepSeek 账户余额不足，充值后重试。',
  UPSTREAM_RATE_LIMIT: '请求太频繁，等几秒再试。',
  UPSTREAM_TIMEOUT: '等太久了，再试一次；经常超时就把 DEEPSEEK_TIMEOUT_MS 调大。',
  UPSTREAM_ERROR: 'DeepSeek 那边暂时出了问题，过几分钟再试。',
  NETWORK: '确认这台机器能访问 api.deepseek.com。',
};

interface ErrorBody {
  error?: { message?: string; type?: string; code?: string } | string;
  message?: string;
}

function messageOf(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const body = data as ErrorBody;
  if (typeof body.error === 'string') return body.error;
  if (body.error && typeof body.error === 'object') {
    return body.error.message ?? body.error.type ?? body.error.code ?? '';
  }
  return body.message ?? '';
}

function truncate(text: string, max = 240): string {
  const clean = scrubSecrets(text).replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function llmError(
  code: LlmError['code'],
  message: string,
  options: { hint?: string; retryable?: boolean } = {},
): LlmError {
  return new LlmError(code, message, {
    hint: options.hint ?? HINTS[code],
    retryable: options.retryable,
  });
}

export interface DeepSeekOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
  temperature?: number;
  maxTokens?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

interface ResolvedConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  temperature: number;
  maxTokens: number;
}

export class DeepSeekClient implements LlmService {
  private readonly explicit: DeepSeekOptions;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(options: DeepSeekOptions = {}) {
    this.explicit = options;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.sleepImpl = options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private config(): ResolvedConfig {
    const env = process.env;
    const number = (value: string | undefined, fallback: number): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    };

    return {
      apiKey: (this.explicit.apiKey ?? env.DEEPSEEK_API_KEY ?? '').trim(),
      baseUrl: (this.explicit.baseUrl ?? env.DEEPSEEK_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, ''),
      model: this.explicit.model ?? env.DEEPSEEK_MODEL ?? DEFAULT_MODEL,
      timeoutMs: this.explicit.timeoutMs ?? number(env.DEEPSEEK_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
      maxRetries: this.explicit.maxRetries ?? number(env.DEEPSEEK_MAX_RETRIES, DEFAULT_MAX_RETRIES),
      temperature: this.explicit.temperature ?? number(env.DEEPSEEK_TEMPERATURE, DEFAULT_TEMPERATURE),
      maxTokens: this.explicit.maxTokens ?? number(env.DEEPSEEK_MAX_TOKENS, DEFAULT_MAX_TOKENS),
    };
  }

  isConfigured(): boolean {
    return this.config().apiKey.length > 0;
  }

  async complete(
    messages: LlmMessage[],
    options: LlmCompleteOptions = {},
  ): Promise<LlmCompletion> {
    const config = this.config();
    if (!config.apiKey) {
      throw llmError('NO_KEY', '还没有配置 DeepSeek 密钥');
    }

    const endpoint = `${config.baseUrl}/chat/completions`;
    const maxRetries = Math.max(0, Math.floor(config.maxRetries));

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);

      try {
        const response = await this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            messages,
            temperature: options.temperature ?? config.temperature,
            max_tokens: options.maxTokens ?? config.maxTokens,
            stream: false,
          }),
          signal: controller.signal,
        });

        const rawText = await response.text();
        let data: unknown = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }

        if (!response.ok) {
          const detail = truncate(messageOf(data) || rawText);
          const error = classifyHttp(response.status, detail);
          if (error.retryable && attempt < maxRetries) {
            await this.sleepImpl(400 * (attempt + 1));
            continue;
          }
          throw error;
        }

        const content = extractContent(data);
        if (!content) {
          throw llmError('UPSTREAM_ERROR', 'DeepSeek 返回了空内容');
        }

        const usage = extractUsage(data);
        return {
          text: content,
          model: config.model,
          ...(usage ? { usage } : {}),
          attempts: attempt + 1,
        };
      } catch (error) {
        if (error instanceof LlmError) {
          if (error.retryable && attempt < maxRetries) {
            await this.sleepImpl(400 * (attempt + 1));
            continue;
          }
          throw error;
        }

        if (error instanceof Error && error.name === 'AbortError') {
          throw llmError('UPSTREAM_TIMEOUT', 'DeepSeek 响应超时');
        }

        if (attempt < maxRetries) {
          await this.sleepImpl(400 * (attempt + 1));
          continue;
        }
        throw llmError(
          'NETWORK',
          `连不上 DeepSeek：${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        clearTimeout(timer);
      }
    }

    throw llmError('UPSTREAM_ERROR', 'DeepSeek 请求失败');
  }
}

function classifyHttp(status: number, detail: string): LlmError {
  if (status === 401 || status === 403) {
    return llmError('UPSTREAM_AUTH', `DeepSeek 拒绝了这次请求：密钥无效（HTTP ${status}）`, {
      hint: HINTS.UPSTREAM_AUTH,
    });
  }
  if (status === 402) {
    return llmError('UPSTREAM_BALANCE', `DeepSeek 账户余额不足（HTTP 402）`, {
      hint: HINTS.UPSTREAM_BALANCE,
    });
  }
  if (status === 429) {
    return llmError('UPSTREAM_RATE_LIMIT', '被 DeepSeek 限流了（HTTP 429）', {
      retryable: true,
    });
  }
  if (status >= 500) {
    return llmError('UPSTREAM_ERROR', `DeepSeek 服务器出错（HTTP ${status}）`, {
      retryable: true,
    });
  }
  return llmError(
    'UPSTREAM_ERROR',
    `DeepSeek 返回了意料之外的 HTTP ${status}${detail ? `：${detail}` : ''}`,
  );
}

function extractContent(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices)) return '';
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  return typeof first?.message?.content === 'string' ? first.message.content.trim() : '';
}

function extractUsage(data: unknown): LlmUsage | null {
  if (!data || typeof data !== 'object') return null;
  const usage = (data as { usage?: unknown }).usage;
  if (!usage || typeof usage !== 'object') return null;

  const record = usage as Record<string, unknown>;
  const prompt = Number(record.prompt_tokens) || 0;
  const completion = Number(record.completion_tokens) || 0;
  const total = Number(record.total_tokens) || prompt + completion;
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: total,
  };
}
