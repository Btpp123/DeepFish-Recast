import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function mockHealth(page: Page, engineAvailable: boolean): Promise<void> {
  await page.route('**/api/health', (route) => route.fulfill({
    json: {
      ok: true,
      data: {
        server: 'ok',
        version: 'test',
        engine: { available: engineAvailable },
        llm: { configured: false },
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

async function mockAnalyze(page: Page): Promise<void> {
  await page.route('**/api/analyze', (route) => route.fulfill({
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
  }));
}

async function loadScholar(page: Page): Promise<void> {
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();
}

test('auto-scan fills the curve and analysis shows candidates and arrows', async ({ page }) => {
  await mockHealth(page, true);
  await mockEvaluate(page);
  await mockAnalyze(page);

  await page.goto('/');
  await loadScholar(page);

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
  await expect(page.getByTestId('analysis-best')).toContainText('e4');
  await expect(page.getByTestId('analysis-candidates')).toContainText('d4');
  await expect(page.locator('.board-arrows .arrow-best')).toHaveCount(1);
  await expect(page.locator('.board-arrows .arrow-alt')).toHaveCount(2);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('inspector-panel-engine')).toContainText('还没有分析这一步');
  await expect(page.locator('.board-arrows .arrow')).toHaveCount(0);
});

test('missing engine disables analysis and explains the curve', async ({ page }) => {
  await mockHealth(page, false);

  await page.goto('/');
  await loadScholar(page);

  await expect(page.getByTestId('analyze-button')).toBeDisabled();
  await expect(page.getByTestId('eval-curve')).toContainText('引擎未就绪');
  await expect(page.getByTestId('board-arrows').locator('.arrow')).toHaveCount(0);
});
