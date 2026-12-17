import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('people are added from the dropdown, each get their own data, and the leaderboard compares everyone', async ({ page }) => {
  await open(page);
  // One person to start; adding someone is the last choice in the dropdown at the top.
  const who = page.getByLabel("Who's training");
  await expect(who.locator('option')).toHaveText(['Me', '+ Add person']);

  // Person 1 logs a workout.
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('145');
  await page.getByRole('button', { name: 'Log set' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Name of Me').fill('Sean');
  await page.getByLabel('Name of Me').blur();
  for (const n of ['Sam', 'Alex']) {
    await who.selectOption({ label: '+ Add person' });
    await page.getByLabel('Their name').fill(n);
    await page.getByRole('button', { name: 'Add and switch' }).click();
    if (n === 'Sam') {
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
    }
  }

  // Alex starts fresh: first-run questions, no history, blank weights.
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(who.locator('option:checked')).toHaveText('Alex');
  await expect(who.locator('option')).toHaveText(['Sean', 'Sam', 'Alex', '+ Add person']);
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('No workouts yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Progress' }).click();
  const board = page.locator('.standings li');
  await expect(board).toHaveCount(3);
  await expect(board.first()).toContainText('Sean');
  await expect(board.first()).toContainText('1 workout · 1 sets');
  await expect(page.locator('.standings')).toContainText('Alex (you)');

  // Back to Sean: his workout is still there.
  await who.selectOption({ label: 'Sean' });
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText(/1 sets/)).toBeVisible();

  // Removing a person asks once more first.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.people li', { hasText: 'Switch' }).first().getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove Sam and their data?' }).click();
  await expect(page.locator('.people li')).toHaveCount(2);
});
