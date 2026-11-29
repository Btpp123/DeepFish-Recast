import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import {
  apiResponseSchema,
  explainDataSchema,
  explainDryRunSchema,
} from '@deepfish/contracts';
import type { AnalyzeResult } from '@deepfish/contracts';

import type {
  EngineAnalyzeOptions,
  EngineService,
} from '../src/engine/types.js';
import { DeepSeekClient } from '../src/llm/deepseek.js';
import { LlmError } from '../src/llm/types.js';
import { FakeLlm } from './fake-llm.js';
import { errorCodeOf, postJson, withServer } from './helpers.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const REQUEST = {
  fen: AFTER_E4,
  beforeFen: START,
  ply: 1,
  san: 'e4',
  color: 'w' as const,
  opening: [],
  history: [],
  annotation: '',
  recap: [],
  gameOver: false,
};

function analysis(
  fen: string,
  turn: 'w' | 'b',
  score: number,
  best: { uci: string; san: string; from: string; to: string },
  pvSan: string[],
  alternatives: AnalyzeResult['alternatives'],
): AnalyzeResult {
  return {
    fen,
    turn,
    score: { type: 'cp', value: score, text: `${score >= 0 ? '+' : ''}${(score / 100).toFixed(2)}` },
    best,
    pvSan,
    alternatives,
    stats: {
      depth: 18,
      seldepth: 25,
      nodes: 123456,
      nps: 1000000,
      timeMs: 120,
      wallMs: 150,
    },
  };
}

class ScriptedEngine implements EngineService {
  readonly name = 'ScriptedFish';

  isAvailable(): boolean {
    return true;
  }

  async analyze(fen: string, _options: EngineAnalyzeOptions): Promise<AnalyzeResult> {
    if (fen === START) {
      return analysis(
        START,
        'w',
        28,
        { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
        ['e4', 'c5', 'Nf3'],
        [
          {
            rank: 2,
            move: { uci: 'd2d4', san: 'd4', from: 'd2', to: 'd4' },
            score: { type: 'cp', value: 18, text: '+0.18' },
            pvSan: ['d4', 'd5'],
          },
          {
            rank: 3,
            move: { uci: 'g1f3', san: 'Nf3', from: 'g1', to: 'f3' },
            score: { type: 'cp', value: 12, text: '+0.12' },
            pvSan: ['Nf3'],
          },
        ],
      );
    }

    return analysis(
      AFTER_E4,
      'b',
      20,
      { uci: 'c7c5', san: 'c5', from: 'c7', to: 'c5' },
      ['c5', 'Nf3', 'd6'],
      [
        {
          rank: 2,
          move: { uci: 'e7e5', san: 'e5', from: 'e7', to: 'e5' },
          score: { type: 'cp', value: 15, text: '+0.15' },
          pvSan: ['e5', 'Nf3'],
        },
      ],
    );
  }

  close(): void {
    // nothing
  }
}

function hashPrompt(system: string, user: string): string {
  return createHash('sha256').update(`${system}\n---\n${user}`).digest('hex');
}

test('dryRun returns a stable prompt without calling the model', async () => {
  const llm = new FakeLlm();
  let system = '';
  let user = '';
  let hash = '';

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', {
      ...REQUEST,
      dryRun: true,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDryRunSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('dryRun 返回了失败响应');
    }

    system = parsed.data.data.system;
    user = parsed.data.data.user;
    hash = hashPrompt(system, user);

    assert.match(system, /【要点】/);
    assert.match(user, /【事实卡】/);
    assert.match(user, /实际着法：白方 e4/);
    assert.match(user, /引擎建议：白方 e4/);
    assert.match(user, /黑方可能的应手：c5/);
    assert.match(user, /【候选判断】/);
    assert.match(user, /首选和次选只差约 0.10 个兵，几乎一样/);
    assert.match(user, /实际这步：就是引擎首选/);
    assert.match(user, /更好的选择：没有。/);
    assert.match(user, /一步将杀：没有/);
    assert.match(user, /能白吃[^\n]*：没有/);
    assert.match(user, /【这一步动过的那个子/);
    assert.match(user, /这份清单只用来核对，不要整段复述/);
    assert.match(system, /25\. 【这一步动过的那个子能去哪】是核对用的完整清单/);
    assert.doesNotMatch(user, /^【证据冲突】$/m);
    assert.equal(parsed.data.data.meta.moveVerified, true);
    assert.equal(parsed.data.data.meta.playedIsTop, true);
    assert.equal(parsed.data.data.meta.hasAlternatives, true);
    assert.equal(parsed.data.data.meta.playedAnchor, 'e2');
    assert.equal(parsed.data.data.meta.replyAnchor, 'c5');
  }, llm);

  assert.equal(llm.calls.length, 0);
  assert.equal(hash, hashPrompt(system, user));
  // 黄金快照：提示词结构或事实变化时，必须显式更新这个哈希。
  assert.equal(
    hash,
    '0d127fded244714cef3834df967499f3559bdf6b5b4334ff10d687bb91023726',
    `prompt hash: ${hash}`,
  );
});

test('explain returns text, point and metadata', async () => {
  const llm = new FakeLlm();

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('explain 返回了失败响应');
    }

    assert.match(parsed.data.data.text, /这一步想抢中心/);
    // FakeLlm 的默认回复在【要点】前多写了一段“记住”，必须被确定性删掉。
    assert.doesNotMatch(parsed.data.data.text, /记住/);
    assert.doesNotMatch(parsed.data.data.text, /【要点】/);
    assert.equal(parsed.data.data.point, '先看 f7 的兵。');
    assert.equal(parsed.data.data.attempts, 1);
    assert.equal(parsed.data.data.meta.moveVerified, true);
    assert.equal(parsed.data.data.meta.playedIsTop, true);
  }, llm);

  assert.equal(llm.calls.length, 1);
  assert.match(llm.calls[0]?.messages[0]?.content ?? '', /国际象棋教练/);
  assert.match(llm.calls[0]?.messages[1]?.content ?? '', /【事实卡】/);
});

test('a trailing remember block is removed and reused as the point', async () => {
  const llm = new FakeLlm();
  llm.response = [
    '这一段讲实质内容。',
    '',
    '记住',
    '',
    'dxc6 吃马是首选。',
  ].join('\n');

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('explain 返回了失败响应');
    }

    assert.equal(parsed.data.data.text, '这一段讲实质内容。');
    assert.equal(parsed.data.data.point, 'dxc6 吃马是首选。');
    assert.doesNotMatch(parsed.data.data.text, /记住/);
  }, llm);
});

test('a remember block before 【要点】 is removed without losing the point', async () => {
  const llm = new FakeLlm();
  llm.response = '正文一。\n\n记住\n\ndxc6 吃马是首选。\n【要点】真正的要点。';

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('explain 返回了失败响应');
    }

    assert.equal(parsed.data.data.text, '正文一。');
    assert.equal(parsed.data.data.point, '真正的要点。');
    assert.doesNotMatch(parsed.data.data.text, /记住|dxc6 吃马是首选/);
  }, llm);
});

test('a remember sentence in the middle of the body is kept', async () => {
  const llm = new FakeLlm();
  llm.response = [
    '第一段。',
    '记住这一点很重要，它决定了后面的走法。',
    '第二段。',
    '第三段。',
    '第四段。',
    '第五段。',
  ].join('\n\n');

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('explain 返回了失败响应');
    }

    assert.match(parsed.data.data.text, /记住这一点很重要/);
    assert.match(parsed.data.data.text, /第五段。/);
  }, llm);
});

test('broken move chain is not trusted but still gets an explanation', async () => {  const llm = new FakeLlm();

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', {
      ...REQUEST,
      san: 'd4',
      dryRun: true,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(explainDryRunSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('dryRun 返回了失败响应');
    }

    assert.equal(parsed.data.data.meta.moveVerified, false);
    assert.match(parsed.data.data.user, /没能核对/);
  }, llm);

  assert.equal(llm.calls.length, 0);
});

test('explain reports a missing key without calling upstream', async () => {
  const llm = new FakeLlm();
  llm.configured = false;

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 503);
    assert.equal(errorCodeOf(body), 'NO_KEY');
  }, llm);

  assert.equal(llm.calls.length, 0);
});

test('explain talks to a real OpenAI-compatible endpoint', async () => {
  let authorization = '';
  const mock = createServer((req, res) => {
    authorization = req.headers.authorization ?? '';
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: '讲完了。\n【要点】记住这一点。' } }],
        usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
      }));
    });
  });

  await new Promise<void>((resolve, reject) => {
    mock.once('error', reject);
    mock.listen(0, '127.0.0.1', resolve);
  });

  const port = (mock.address() as AddressInfo).port;
  const llm = new DeepSeekClient({
    apiKey: 'sk-test-real-path',
    baseUrl: `http://127.0.0.1:${port}`,
    sleepImpl: async () => {},
  });

  try {
    await withServer(new ScriptedEngine(), async (baseUrl) => {
      const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
      assert.equal(status, 200);

      const parsed = apiResponseSchema(explainDataSchema).safeParse(body);
      assert.equal(parsed.success, true);
      if (!parsed.success || !parsed.data.ok) {
        assert.fail('explain 返回了失败响应');
      }

      assert.equal(parsed.data.data.text, '讲完了。');
      assert.equal(parsed.data.data.point, '记住这一点。');
      assert.equal(parsed.data.data.usage?.total_tokens, 18);
    }, llm);

    assert.equal(authorization, 'Bearer sk-test-real-path');
  } finally {
    await new Promise<void>((resolve, reject) => {
      mock.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('explain maps upstream auth errors', async () => {
  const llm = new FakeLlm();
  llm.error = new LlmError('UPSTREAM_AUTH', 'DeepSeek 拒绝了这次请求：密钥无效', {
    hint: '检查 .env 里的密钥',
  });

  await withServer(new ScriptedEngine(), async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/explain', REQUEST);
    assert.equal(status, 502);
    assert.equal(errorCodeOf(body), 'UPSTREAM_AUTH');
    assert.doesNotMatch(JSON.stringify(body), /sk-/);
  }, llm);
});
