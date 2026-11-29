import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function mockHealth(
  page: Page,
  engineAvailable: boolean,
  llmConfigured = false,
): Promise<void> {
  await page.route('**/api/health', (route) => route.fulfill({
    json: {
      ok: true,
      data: {
        server: 'ok',
        version: 'test',
        engine: { available: engineAvailable },
        llm: { configured: llmConfigured },
      },
    },
  }));
}

async function mockEvaluate(page: Page): Promise<void> {
  await page.route('**/api/evaluate', async (route) => {
    const body = route.request().postDataJSON() as { fens: string[]; depth?: number };
    const results = body.fens.map((fen, index) => ({
      fen,
      ok: true,
      score: {
        type: 'cp',
        value: (index + 1) * 20,
        text: `+${((index + 1) * 0.2).toFixed(2)}`,
      },
      best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
    }));

    await route.fulfill({
      json: {
        ok: true,
        data: {
          depth: body.depth ?? 10,
          elapsedMs: 30,
          results,
        },
      },
    });
  });
}

async function mockAnalyze(
  page: Page,
  onRequest?: (body: { depth?: number; multipv?: number }) => void,
): Promise<void> {
  await page.route('**/api/analyze', (route) => {
    onRequest?.(route.request().postDataJSON() as { depth?: number; multipv?: number });
    return route.fulfill({
      json: {
        ok: true,
        data: {
          fen: START_FEN,
          turn: 'w',
          score: { type: 'cp', value: 28, text: '+0.28' },
          best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
          pvSan: ['e4', 'c5', 'Nf3', 'Nc6'],
          alternatives: [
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
          stats: {
            depth: 16,
            seldepth: 20,
            nodes: 12345,
            nps: 1000000,
            timeMs: 12,
            wallMs: 20,
          },
        },
      },
    });
  });
}

async function loadScholar(page: Page): Promise<void> {
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();
}

async function showMobileTab(
  page: Page,
  project: string,
  tab: 'inspector' | 'moves' | 'curve',
): Promise<void> {
  if (project === 'mobile') await page.getByTestId(`mobile-tab-${tab}`).click();
}

test('auto-scan fills the curve and analysis shows candidates and arrows', async ({ page }, testInfo) => {
  await mockHealth(page, true);
  await mockEvaluate(page);
  await mockAnalyze(page);

  await page.goto('/');
  await loadScholar(page);
  await showMobileTab(page, testInfo.project.name, 'curve');

  await expect(page.getByTestId('curve-line')).toBeVisible();
  await expect(page.getByTestId('eval-score')).toContainText('+1.6');

  const evalValueSize = await page
    .getByTestId('eval-score')
    .locator('.eval-chip-value')
    .evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
  expect(evalValueSize).toBeGreaterThanOrEqual(12);

  await expect(page.getByTestId('capture-black')).toContainText('♟');
  const blackPieceStyle = await page
    .locator('.capture-piece.b')
    .first()
    .evaluate((node) => {
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, color: style.color };
    });
  expect(blackPieceStyle.background).toBe('rgb(217, 203, 176)');
  expect(blackPieceStyle.color).toBe('rgb(26, 33, 28)');

  const curve = page.getByTestId('curve-svg');
  await curve.scrollIntoViewIfNeeded();
  const box = await curve.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(page.getByTestId('board-controls')).toContainText('轮到白方');
  await expect(page.getByTestId('eval-score')).toContainText('+0.2');

  await page.getByTestId('analyze-button').click();
  await showMobileTab(page, testInfo.project.name, 'inspector');
  await expect(page.getByTestId('analysis-best')).toContainText('e4');
  await expect(page.getByTestId('analysis-candidates')).toContainText('d4');
  await expect(page.locator('.board-arrows .arrow-best')).toHaveCount(1);
  await expect(page.locator('.board-arrows .arrow-alt')).toHaveCount(2);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('inspector-panel-engine')).toContainText('还没有分析这一步');
  await expect(page.locator('.board-arrows .arrow')).toHaveCount(0);
});

test('analysis strength controls depth and every candidate shows its continuation', async ({ page }, testInfo) => {
  await mockHealth(page, true);
  await mockEvaluate(page);
  const requestedDepths: number[] = [];
  await mockAnalyze(page, (body) => requestedDepths.push(Number(body.depth)));

  await page.goto('/');
  await loadScholar(page);
  // 样例棋谱停在将杀局面，先回到开局，分析按钮才可用。
  await page.keyboard.press('Home');

  await page.getByTestId('analyze-button').click();
  await showMobileTab(page, testInfo.project.name, 'inspector');

  await expect(page.getByTestId('analysis-strength')).toHaveValue('16');
  await expect(page.getByTestId('analysis-candidates')).toContainText('d4');
  await expect(page.getByTestId('analysis-candidates')).toContainText('1. d4 1... d5');
  await expect(page.getByTestId('analysis-candidates')).toContainText('1. Nf3');
  await expect(page.getByTestId('analysis-stale')).toHaveCount(0);

  await page.getByTestId('analysis-strength').selectOption('20');
  await expect(page.getByTestId('analysis-stale')).toContainText('深度 16');
  await expect(page.getByTestId('analysis-run')).toHaveText('按新强度重算');

  await page.getByTestId('analysis-run').click();
  await expect.poll(() => requestedDepths[requestedDepths.length - 1]).toBe(20);
  await expect(page.getByTestId('analysis-stale')).toHaveCount(0);

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('deepfish.settings.v1');
    return raw ? (JSON.parse(raw) as { analyzeDepth?: number }).analyzeDepth : null;
  });
  expect(stored).toBe(20);
});

test('returning from a branch restores cached engine and coach results', async ({ page }, testInfo) => {
  let analyzeCalls = 0;
  let explainCalls = 0;

  await mockHealth(page, true, true);
  await mockEvaluate(page);
  await mockAnalyze(page, () => {
    analyzeCalls += 1;
  });
  await page.route('**/api/explain', (route) => {
    explainCalls += 1;
    return route.fulfill({
      json: {
        ok: true,
        data: {
          text: '这一步抢中心。',
          point: '先看中心。',
          model: 'fake-deepseek',
          attempts: 1,
          elapsedMs: 10,
          meta: {
            moveVerified: true,
            isForced: false,
            playedIsTop: true,
            hasAlternatives: false,
            hasPrev: false,
            playedAnchor: 'e2',
            replyAnchor: null,
            motifs: [],
            knowledgeGames: [],
          },
        },
      },
    });
  });

  await page.goto('/');
  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');

  await page.getByTestId('analyze-button').click();
  await expect(page.getByTestId('analysis-best')).toContainText('e4');
  await page.getByTestId('inspector-tab-coach').click();
  await page.getByTestId('coach-explain').click();
  await expect(page.getByTestId('coach-text')).toContainText('这一步抢中心');

  // 在棋盘上走一步进入支线。
  await page.locator('.sq[data-square="e7"]').click();
  await page.locator('.sq[data-square="e5"]').click();
  if (await page.getByTestId('mobile-tabs').isVisible()) {
    await page.getByTestId('mobile-tab-moves').click();
  }
  await expect(page.getByTestId('branch-panel')).toBeVisible();

  // 回主线后不按任何分析 / 讲解按钮，缓存结果应直接回来。
  await page.getByTestId('branch-back').click();
  if (await page.getByTestId('mobile-tabs').isVisible()) {
    await page.getByTestId('mobile-tab-inspector').click();
  }
  await expect(page.getByTestId('coach-text')).toContainText('这一步抢中心');

  await page.getByTestId('inspector-tab-engine').click();
  await expect(page.getByTestId('analysis-best')).toContainText('e4');

  expect(analyzeCalls).toBe(1);
  expect(explainCalls).toBe(1);
});

test('the eval bar keeps a numeric score when the curve is hidden', async ({ page }) => {
  await mockHealth(page, true);
  await mockEvaluate(page);

  await page.goto('/');
  await loadScholar(page);
  await expect(page.getByTestId('eval-bar-score')).toContainText('+1.6');

  await page.getByTestId('open-settings').click();
  await page.getByTestId('setting-curve').uncheck();
  await page.getByTestId('settings-sheet').getByRole('button', { name: '关闭' }).click();

  await expect(page.getByTestId('eval-bar-score')).toContainText('+1.6');
});

test('the eval bar does not reset while a branch score is loading', async ({ page }) => {
  await mockHealth(page, true);
  await page.route('**/api/evaluate', async (route) => {
    const body = route.request().postDataJSON() as {
      fens: string[];
      depth?: number;
      timeoutMs?: number;
    };

    if (body.fens.length === 1 && body.timeoutMs === 2000) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fulfill({
        json: {
          ok: true,
          data: {
            depth: body.depth ?? 10,
            elapsedMs: 600,
            results: [{
              fen: body.fens[0],
              ok: true,
              score: { type: 'cp', value: 123, text: '+1.23' },
              best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
            }],
          },
        },
      });
      return;
    }

    await route.fulfill({
      json: {
        ok: true,
        data: {
          depth: body.depth ?? 10,
          elapsedMs: 10,
          results: body.fens.map((fen) => ({
            fen,
            ok: true,
            score: { type: 'cp', value: 20, text: '+0.20' },
            best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
          })),
        },
      },
    });
  });

  await page.goto('/');
  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('eval-bar-score')).toContainText('+0.2');

  const barHeight = () => page
    .locator('.eval-bar-white')
    .evaluate((node) => (node as HTMLElement).style.height);

  const heightBefore = await barHeight();

  await page.locator('.sq[data-square="e7"]').click();
  await page.locator('.sq[data-square="e5"]').click();

  // 估算中：分数先变成省略号，但填充高度不能先退回中线。
  await expect(page.getByTestId('eval-bar-score')).toHaveText('…');
  expect(await barHeight()).toBe(heightBefore);

  await expect(page.getByTestId('eval-bar-score')).toContainText('+1.2');
  expect(await barHeight()).not.toBe(heightBefore);
});

test('a branch move gets a quick approximate score at depth 10', async ({ page }, testInfo) => {
  const quickRequests: Array<{ fens: string[]; depth?: number; timeoutMs?: number }> = [];

  await mockHealth(page, true);
  await page.route('**/api/evaluate', async (route) => {
    const body = route.request().postDataJSON() as {
      fens: string[];
      depth?: number;
      timeoutMs?: number;
    };

    if (body.fens.length === 1 && body.timeoutMs === 2000) {
      quickRequests.push(body);
      await route.fulfill({
        json: {
          ok: true,
          data: {
            depth: body.depth ?? 10,
            elapsedMs: 30,
            results: [{
              fen: body.fens[0],
              ok: true,
              score: { type: 'cp', value: 123, text: '+1.23' },
              best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
            }],
          },
        },
      });
      return;
    }

    await route.fulfill({
      json: {
        ok: true,
        data: {
          depth: body.depth ?? 10,
          elapsedMs: 10,
          results: body.fens.map((fen) => ({
            fen,
            ok: true,
            score: { type: 'cp', value: 20, text: '+0.20' },
            best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
          })),
        },
      },
    });
  });

  await page.goto('/');
  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');

  await page.locator('.sq[data-square="e7"]').click();
  await page.locator('.sq[data-square="e5"]').click();

  await showMobileTab(page, testInfo.project.name, 'moves');
  await expect(page.getByTestId('branch-panel')).toBeVisible();
  await expect(page.getByTestId('eval-bar-score')).toContainText('+1.2');
  await expect(page.locator('.eval-bar')).toHaveAttribute('title', '快速估算（10 层）');

  expect(quickRequests).toHaveLength(1);
  expect(quickRequests[0]?.fens).toHaveLength(1);
  expect(quickRequests[0]?.depth).toBe(10);
  expect(quickRequests[0]?.timeoutMs).toBe(2000);

  // 回到主线再点回这条支线着法：应命中缓存，不再请求引擎。
  await page.getByTestId('branch-back').click();
  await page.getByTestId('branch-move-0').click();
  await expect(page.getByTestId('eval-bar-score')).toContainText('+1.2');
  expect(quickRequests).toHaveLength(1);
});

test('scan failure stops the curve and offers a retry', async ({ page }, testInfo) => {
  await mockHealth(page, true);
  await page.route('**/api/evaluate', (route) => route.fulfill({
    status: 502,
    json: {
      ok: false,
      error: { code: 'ENGINE_ERROR', message: '引擎算崩了', hint: '可以重试' },
    },
  }));

  await page.goto('/');
  await loadScholar(page);
  await showMobileTab(page, testInfo.project.name, 'curve');

  await expect(page.getByTestId('eval-curve')).toContainText('扫描中断');
  await expect(page.getByTestId('eval-curve').getByRole('button', { name: '重试' })).toBeVisible();
});

test('missing engine disables analysis and explains the curve', async ({ page }, testInfo) => {
  await mockHealth(page, false);

  await page.goto('/');
  await loadScholar(page);
  await showMobileTab(page, testInfo.project.name, 'curve');

  await expect(page.getByTestId('analyze-button')).toBeDisabled();
  await expect(page.getByTestId('eval-curve')).toContainText('引擎未就绪');
  await expect(page.getByTestId('board-arrows').locator('.arrow')).toHaveCount(0);
});
