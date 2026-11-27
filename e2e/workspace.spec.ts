import { expect, test } from '@playwright/test';

test('empty state, import sample, board and move list', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByTestId('topbar')).toBeVisible();
  await expect(page.getByTestId('board-empty')).toBeVisible();
  await expect(page.locator('.sq')).toHaveCount(64);
  await expect(page.getByTestId('move-0')).toHaveCount(0);

  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await expect(page.getByTestId('import-sheet')).toBeVisible();

  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();

  await expect(page.getByTestId('import-sheet')).toBeHidden();
  await expect(page.getByTestId('board-empty')).toBeHidden();
  await expect(page.getByTestId('game-meta')).toContainText('7 步');
  await expect(page.getByTestId('game-meta')).toContainText('1-0');
  await expect(page.locator('.piece-wrap')).toHaveCount(31);
  await expect(page.locator('.piece-wrap[data-square="f7"] .piece')).toHaveText('♛');
  await expect(page.locator('.piece-wrap[data-square="e8"] .piece')).toHaveText('♚');
  await expect(page.locator('.sq.last-move')).toHaveCount(2);
  await expect(page.locator('.sq.last-move[data-square="f7"]')).toHaveCount(1);
  await expect(page.getByTestId('move-6')).toHaveClass(/is-active/);
  await expect(page.getByTestId('board-controls').getByText('将杀 · 白方获胜')).toBeVisible();
  await expect(page.getByTestId('capture-ledger')).toContainText('白方 +1');
  await expect(page.getByTestId('inspector-panel-overview')).toContainText('白方将杀获胜');
});

test('keyboard navigation and flip', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('move-6')).toHaveClass(/is-active/);

  await page.keyboard.press('Home');
  await expect(
    page.getByTestId('board-controls').getByText('轮到白方', { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('move-0')).not.toHaveClass(/is-active/);

  await page.keyboard.press('End');
  await expect(page.getByTestId('move-6')).toHaveClass(/is-active/);

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('move-5')).toHaveClass(/is-active/);
  await expect(page.getByTestId('move-6')).not.toHaveClass(/is-active/);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('move-6')).toHaveClass(/is-active/);

  await expect(page.locator('.sq').first()).toHaveAttribute('data-square', 'a8');
  await page.keyboard.press('f');
  await expect(page.locator('.sq').first()).toHaveAttribute('data-square', 'h1');
  await page.keyboard.press('F');
  await expect(page.locator('.sq').first()).toHaveAttribute('data-square', 'a8');
});

test('clicking a move updates the position', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('move-6')).toHaveClass(/is-active/);

  await page.getByTestId('move-0').click();
  await expect(page.getByTestId('move-0')).toHaveClass(/is-active/);
  await expect(page.getByTestId('board-controls')).toContainText('轮到黑方');
  await expect(page.locator('.piece-wrap')).toHaveCount(32);
});

test('invalid PGN keeps the current game and shows an inline error', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('game-meta')).toContainText('7 步');

  await page.getByRole('button', { name: '载入棋谱' }).first().click();
  await page.getByTestId('pgn-input').fill('1. e4 e5 2. Qxf7');
  await page.getByTestId('import-submit').click();

  await expect(page.getByTestId('import-error')).toBeVisible();
  await expect(page.getByTestId('import-sheet')).toBeVisible();
  await expect(page.getByTestId('game-meta')).toContainText('7 步');
});

test('desktop layout has no horizontal scroll', async ({ page }) => {
  await page.goto('/');
  const hasHorizontalScroll = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth;
  });
  expect(hasHorizontalScroll).toBe(false);
});
