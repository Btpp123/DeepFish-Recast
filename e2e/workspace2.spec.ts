import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function loadScholar(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();
}

async function startBranch(page: Page): Promise<void> {
  await page.keyboard.press('Home');
  await page.locator('.sq[data-square="e2"]').click();
  await page.locator('.sq[data-square="e4"]').click();
  if (await page.getByTestId('mobile-tabs').isVisible()) {
    await page.getByTestId('mobile-tab-moves').click();
  }
  await expect(page.getByTestId('branch-panel')).toBeVisible();
}

async function mockHealth(page: Page): Promise<void> {
  await page.route('**/api/health', (route) => route.fulfill({
    json: {
      ok: true,
      data: {
        server: 'ok',
        version: 'test',
        engine: { available: true },
        llm: { configured: false },
      },
    },
  }));
}

test('a branch can be played, undone, cleared and exported', async ({ page }) => {
  await mockHealth(page);
  await loadScholar(page);
  await startBranch(page);

  await expect(page.getByTestId('branch-move-0')).toContainText('e4');
  await expect(page.getByTestId('game-meta')).toContainText('7 步');
  await expect(page.getByTestId('board-controls')).toContainText('支线');

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-pgn').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.pgn$/);
  const path = await download.path();
  expect(path).not.toBeNull();
  if (path) {
    const text = await readFile(path, 'utf8');
    expect(text).toContain('(1. e4)');
  }

  await page.getByTestId('branch-undo').click();
  await expect(page.getByTestId('branch-panel')).toBeHidden();

  await startBranch(page);
  await page.getByTestId('branch-clear').click();
  await expect(page.getByTestId('confirm-sheet')).toBeVisible();
  await page.getByTestId('confirm-sheet').getByRole('button', { name: '清空' }).click();
  await expect(page.getByTestId('branch-panel')).toBeHidden();
});

test('rewriting a branch move asks before dropping later moves', async ({ page }) => {
  await mockHealth(page);
  await loadScholar(page);
  await startBranch(page);

  await page.locator('.sq[data-square="e7"]').click();
  await page.locator('.sq[data-square="e5"]').click();
  await expect(page.getByTestId('branch-move-1')).toContainText('e5');

  // 回到第 1 手改走：必须确认，取消后原来的第 2 手还在。
  await page.getByTestId('branch-move-0').click();
  await page.locator('.sq[data-square="c7"]').click();
  await page.locator('.sq[data-square="c5"]').click();
  await expect(page.getByTestId('confirm-sheet')).toBeVisible();
  await expect(page.getByTestId('confirm-message')).toContainText('后面的 1 手');
  await page.getByTestId('confirm-sheet').getByRole('button', { name: '取消' }).click();
  await expect(page.getByTestId('confirm-sheet')).toBeHidden();
  await expect(page.getByTestId('branch-move-1')).toContainText('e5');

  // 确认后第 2 手被替换。
  await page.locator('.sq[data-square="c7"]').click();
  await page.locator('.sq[data-square="c5"]').click();
  await page.getByTestId('confirm-sheet').getByRole('button', { name: '继续改走' }).click();
  await expect(page.getByTestId('branch-move-1')).toContainText('c5');
  await expect(page.getByTestId('branch-panel')).toContainText('2 步');

  // 悔棋按当前游标截断：停在第 1 手时再悔，会把这一手及其后一起删掉。
  await page.getByTestId('branch-move-0').click();
  await page.getByTestId('branch-undo').click();
  await expect(page.getByTestId('branch-panel')).toBeHidden();
});

test('an exported branch can be re-imported', async ({ page }) => {
  await mockHealth(page);
  await loadScholar(page);
  await startBranch(page);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-pgn').click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  if (!path) return;
  const exported = await readFile(path, 'utf8');

  await page.getByTestId('topbar').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('pgn-input').fill(exported);
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();

  if (await page.getByTestId('mobile-tabs').isVisible()) {
    await page.getByTestId('mobile-tab-moves').click();
  }
  await expect(page.getByTestId('branch-panel')).toBeVisible();
  await expect(page.getByTestId('branch-move-0')).toContainText('e4');
});

test('loading a new game is guarded while a branch is unexported', async ({ page }) => {
  await mockHealth(page);
  await loadScholar(page);
  await startBranch(page);

  await page.getByTestId('topbar').getByRole('button', { name: '载入棋谱' }).click();
  await expect(page.getByTestId('confirm-sheet')).toBeVisible();
  await expect(page.getByTestId('confirm-message')).toContainText('未导出的支线');

  await page.getByTestId('confirm-sheet').getByRole('button', { name: '取消' }).click();
  await expect(page.getByTestId('branch-panel')).toBeVisible();
});

test('display settings hide panels and persist across reloads', async ({ page }) => {
  let evaluateCalls = 0;
  await mockHealth(page);
  await page.route('**/api/evaluate', async (route) => {
    evaluateCalls += 1;
    const body = route.request().postDataJSON() as { fens: string[]; depth?: number };
    await route.fulfill({
      json: {
        ok: true,
        data: {
          depth: body.depth ?? 10,
          elapsedMs: 1,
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
  await page.getByTestId('open-settings').click();
  await page.getByTestId('setting-curve').uncheck();
  await page.getByTestId('setting-eval-bar').uncheck();
  await page.getByTestId('settings-sheet').getByRole('button', { name: '关闭' }).click();

  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();

  await expect(page.locator('.eval-bar')).toBeHidden();
  await expect(page.getByTestId('eval-curve')).toBeHidden();
  await page.waitForTimeout(400);
  expect(evaluateCalls).toBe(0);

  await page.reload();
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('setting-curve')).not.toBeChecked();
  await expect(page.getByTestId('setting-eval-bar')).not.toBeChecked();
});

test('imports a PGN file selected from disk', async ({ page }) => {
  await mockHealth(page);
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('import-file').setInputFiles({
    name: 'mini.pgn',
    mimeType: 'application/x-chess-pgn',
    buffer: Buffer.from('1. e4 e5 2. Nf3 Nc6'),
  });
  await expect(page.getByTestId('pgn-input')).toHaveValue(/1\. e4/);
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('game-meta')).toContainText('4 步');
});

test('re-analyzing the same position uses the cache', async ({ page }) => {
  let analyzeCalls = 0;
  await mockHealth(page);
  await page.route('**/api/analyze', async (route) => {
    analyzeCalls += 1;
    await route.fulfill({
      json: {
        ok: true,
        data: {
          fen: START_FEN,
          turn: 'w',
          score: { type: 'cp', value: 20, text: '+0.20' },
          best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
          pvSan: ['e4'],
          alternatives: [],
          stats: {
            depth: 16,
            seldepth: null,
            nodes: null,
            nps: null,
            timeMs: null,
            wallMs: 10,
          },
        },
      },
    });
  });

  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.getByTestId('analyze-button').click();
  await expect(page.getByTestId('analysis-best')).toBeVisible();
  await page.getByTestId('analyze-button').click();
  await expect(page.getByTestId('analysis-best')).toBeVisible();
  expect(analyzeCalls).toBe(1);
});

test('board is a keyboard grid and mobile tabs switch panels', async ({ page }, testInfo) => {
  await mockHealth(page);
  await loadScholar(page);

  await expect(page.locator('.board')).toHaveAttribute('role', 'grid');
  const focusable = page.locator('.sq[tabindex="0"]');
  await focusable.focus();
  const before = await page.locator(':focus').getAttribute('data-square');
  await page.keyboard.press('ArrowRight');
  const after = await page.locator(':focus').getAttribute('data-square');
  expect(after).not.toBe(before);

  if (testInfo.project.name === 'mobile') {
    await expect(page.getByTestId('mobile-tabs')).toBeVisible();
    await page.getByTestId('mobile-tab-moves').click();
    await expect(page.getByTestId('moves-panel')).toBeVisible();
    await page.getByTestId('mobile-tab-curve').click();
    await expect(page.getByTestId('eval-curve')).toBeVisible();
  } else {
    await expect(page.getByTestId('mobile-tabs')).toBeHidden();
  }
});
