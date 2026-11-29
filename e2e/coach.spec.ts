import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function mockHealth(page: Page, llmConfigured: boolean): Promise<void> {
  await page.route('**/api/health', (route) => route.fulfill({
    json: {
      ok: true,
      data: {
        server: 'ok',
        version: 'test',
        engine: { available: false },
        llm: { configured: llmConfigured },
      },
    },
  }));
}

async function loadScholar(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();
}

test('coach explains a move and reuses the cached explanation', async ({ page }) => {
  let explainCalls = 0;

  await mockHealth(page, true);
  await page.route('**/api/explain', (route) => {
    explainCalls++;
    return route.fulfill({
      json: {
        ok: true,
        data: {
          text: [
            '这一步想抢中心。',
            '',
            '它控制了 e4，但 f7 的兵还悬着。',
            '',
            '更好的选择是 d4。',
            '',
            '记住：先看有没有白吃。',
          ].join('\n'),
          point: '先看 f7 的兵。',
          model: 'fake-deepseek',
          attempts: 1,
          elapsedMs: 20,
          meta: {
            moveVerified: true,
            isForced: false,
            playedIsTop: true,
            hasAlternatives: true,
            hasPrev: false,
            playedAnchor: 'e2',
            replyAnchor: 'c5',
            motifs: ['吃子'],
            knowledgeGames: [],
          },
        },
      },
    });
  });

  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');

  await page.getByTestId('inspector-tab-coach').click();
  await page.getByTestId('coach-explain').click();

  await expect(page.getByTestId('coach-text')).toContainText('这一步想抢中心');
  await expect(page.getByTestId('coach-point')).toContainText('先看 f7 的兵');
  expect(explainCalls).toBe(1);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('inspector-panel-coach')).toContainText('让教练用大白话讲讲这一步');

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('coach-text')).toBeVisible();
  expect(explainCalls).toBe(1);
});

test('coach explains a branch move even when the mainline is at the opening', async ({ page }) => {
  await mockHealth(page, true);
  await page.route('**/api/explain', (route) => route.fulfill({
    json: {
      ok: true,
      data: {
        text: '这一步把兵放到 e4。',
        point: '先占中心。',
        model: 'fake-deepseek',
        attempts: 1,
        elapsedMs: 20,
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
  }));

  await loadScholar(page);
  await page.keyboard.press('Home');

  // 主线还停在开局（cursor=-1），在棋盘上接出一步支线。
  await page.locator('.sq[data-square="e2"]').click();
  await page.locator('.sq[data-square="e4"]').click();
  if (await page.getByTestId('mobile-tabs').isVisible()) {
    await page.getByTestId('mobile-tab-inspector').click();
  }

  await page.getByTestId('inspector-tab-coach').click();
  await expect(page.getByTestId('inspector-panel-coach')).toContainText('让教练用大白话讲讲这一步');
  await page.getByTestId('coach-explain').click();
  await expect(page.getByTestId('coach-text')).toContainText('这一步把兵放到 e4');
});

test('coach shows setup instructions without a key', async ({ page }) => {
  await mockHealth(page, false);

  await loadScholar(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');

  await page.getByTestId('inspector-tab-coach').click();
  await expect(page.getByTestId('inspector-panel-coach')).toContainText('未配置 DeepSeek 密钥');
  await expect(page.getByTestId('coach-explain')).toHaveCount(0);
});
