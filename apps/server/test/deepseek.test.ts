import assert from 'node:assert/strict';
import test from 'node:test';

import { DeepSeekClient } from '../src/llm/deepseek.js';
import { LlmError } from '../src/llm/types.js';

const MESSAGES = [
  { role: 'system' as const, content: 'system' },
  { role: 'user' as const, content: 'user' },
];

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('DeepSeekClient reports a missing key without network access', async () => {
  let calls = 0;
  const client = new DeepSeekClient({
    apiKey: '',
    fetchImpl: async () => {
      calls++;
      return jsonResponse(200, {});
    },
  });

  assert.equal(client.isConfigured(), false);
  await assert.rejects(
    client.complete(MESSAGES),
    (error: unknown) => error instanceof LlmError && error.code === 'NO_KEY',
  );
  assert.equal(calls, 0);
});

test('DeepSeekClient classifies invalid credentials', async () => {
  let calls = 0;
  const client = new DeepSeekClient({
    apiKey: 'sk-test-fake',
    sleepImpl: async () => {},
    fetchImpl: async () => {
      calls++;
      return jsonResponse(401, { error: { message: 'invalid key' } });
    },
  });

  await assert.rejects(
    client.complete(MESSAGES),
    (error: unknown) => error instanceof LlmError && error.code === 'UPSTREAM_AUTH',
  );
  assert.equal(calls, 1);
});

test('DeepSeekClient retries rate limits and returns the second response', async () => {
  let calls = 0;
  const client = new DeepSeekClient({
    apiKey: 'sk-test-fake',
    maxRetries: 2,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return jsonResponse(429, { error: { message: 'slow down' } });
      return jsonResponse(200, {
        choices: [{ message: { content: '讲完了。' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });
    },
  });

  const result = await client.complete(MESSAGES);
  assert.equal(result.text, '讲完了。');
  assert.equal(result.attempts, 2);
  assert.equal(result.usage?.total_tokens, 15);
  assert.equal(calls, 2);
});

test('DeepSeekClient maps aborts to timeouts', async () => {
  const abort = new Error('aborted');
  abort.name = 'AbortError';

  const client = new DeepSeekClient({
    apiKey: 'sk-test-fake',
    sleepImpl: async () => {},
    fetchImpl: async () => {
      throw abort;
    },
  });

  await assert.rejects(
    client.complete(MESSAGES),
    (error: unknown) => error instanceof LlmError && error.code === 'UPSTREAM_TIMEOUT',
  );
});
