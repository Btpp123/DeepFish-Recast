import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('a11y: no critical axe violations on the main workbench', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('board-empty').getByRole('button', { name: '载入棋谱' }).click();
  await page.getByTestId('sample-scholar').click();
  await page.getByTestId('import-submit').click();
  await expect(page.getByTestId('import-sheet')).toBeHidden();

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, critical.map((item) => `${item.id}: ${item.help}`).join('\n')).toEqual([]);
});
