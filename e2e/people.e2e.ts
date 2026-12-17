import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('four people each get their own data, and the leaderboard compares everyone', async ({ page }) => {
  await open(page);
  // Four people from the start, picked from a dropdown at the top.
  const who = page.getByLabel("Who's training");
  await expect(who.locator('option')).toHaveText(['Me', 'Person 2', 'Person 3', 'Person 4']);

  // Person 1 logs a workout.
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('145');
  await page.getByRole('button', { name: 'Log set' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Name of Me').fill('Sean');
  await page.getByLabel('Name of Me').blur();
  for (const [from, to] of [['Person 2', 'Alex'], ['Person 3', 'Sam']]) {
    await page.getByLabel(`Name of ${from}`).fill(to);
    await page.getByLabel(`Name of ${from}`).blur();
  }
  await who.selectOption({ label: 'Alex' });

  // Alex starts fresh: first-run questions, no history, blank weights.
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(who.locator('option:checked')).toHaveText('Alex');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('No workouts yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Progress' }).click();
  const board = page.locator('.standings li');
  await expect(board).toHaveCount(4);
  await expect(board.first()).toContainText('Sean');
  await expect(board.first()).toContainText('1 workout · 1 sets');
  await expect(page.locator('.standings')).toContainText('Alex (you)');

  // Back to Sean: his workout is still there.
  await who.selectOption({ label: 'Sean' });
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText(/1 sets/)).toBeVisible();

  // Erasing someone's data asks once more first, and keeps their name.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.people li').nth(2).getByRole('button', { name: 'Erase' }).click();
  await page.getByRole('button', { name: "Erase Sam's data?" }).click();
  await expect(page.locator('.people li')).toHaveCount(4);
});
