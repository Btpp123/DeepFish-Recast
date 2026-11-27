import type {
  LlmCompleteOptions,
  LlmCompletion,
  LlmMessage,
  LlmService,
} from '../src/llm/types.js';

export const DEFAULT_EXPLANATION = [
  '这一步想抢中心。',
  '',
  '它控制了 e4，但 f7 的兵还悬着。',
  '',
  '更好的选择是 d4，先把中心占稳。',
  '',
  '记住：先看有没有白吃。',
  '【要点】先看 f7 的兵。',
].join('\n');

export class FakeLlm implements LlmService {
  configured = true;
  response = DEFAULT_EXPLANATION;
  error: Error | null = null;
  calls: Array<{ messages: LlmMessage[]; options?: LlmCompleteOptions }> = [];

  isConfigured(): boolean {
    return this.configured;
  }

  async complete(
    messages: LlmMessage[],
    options?: LlmCompleteOptions,
  ): Promise<LlmCompletion> {
    this.calls.push({ messages, options });
    if (this.error) throw this.error;

    return {
      text: this.response,
      model: 'fake-deepseek',
      attempts: 1,
      usage: {
        prompt_tokens: 100,
        completion_tokens: 80,
        total_tokens: 180,
      },
    };
  }
}
