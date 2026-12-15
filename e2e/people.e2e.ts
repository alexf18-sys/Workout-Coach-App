import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('a second person gets their own data, and the leaderboard compares everyone', async ({ page }) => {
  await open(page);
  // One person: no switcher.
  await expect(page.getByRole('button', { name: /Switch person/ })).toHaveCount(0);

  // Person 1 logs a workout.
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('145');
  await page.getByRole('button', { name: 'Log set' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Name of Me').fill('Sean');
  await page.getByLabel('Name of Me').blur();
  for (const n of ['Alex', 'Sam']) {
    await page.getByLabel("New person's name").fill(n);
    await page.getByRole('button', { name: 'Add person' }).click();
  }
  await page.getByRole('button', { name: 'Training: Sean. Switch person' }).click();
  await page.getByRole('dialog', { name: "Who's training?" }).getByRole('button', { name: 'Alex' }).click();

  // Alex starts fresh: first-run questions, no history, blank weights.
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Training: Alex. Switch person' })).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('No workouts yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Progress' }).click();
  const board = page.locator('.standings li');
  await expect(board).toHaveCount(3);
  await expect(board.first()).toContainText('Sean');
  await expect(board.first()).toContainText('1 workout · 1 sets');
  await expect(page.locator('.standings')).toContainText('Alex (you)');

  // Back to Sean: his workout is still there.
  await page.getByRole('button', { name: 'Training: Alex. Switch person' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sean' }).click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText(/1 sets/)).toBeVisible();

  // Deleting a person asks once more first.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.people li', { hasText: 'Switch' }).last().getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: "Delete Sam's data?" }).click();
  await expect(page.locator('.people li')).toHaveCount(2);
});
