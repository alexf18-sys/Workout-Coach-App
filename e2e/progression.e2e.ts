import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const chip = (page: Page, name: string) => page.locator('.chip', { hasText: name });
const weight = (page: Page) => page.getByLabel('Weight (lb)', { exact: true });
const reps = (page: Page) => page.getByLabel('Reps', { exact: true });

test('a warm-up does not count, then hitting the top of the range adds weight next time', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();

  // Warm-up: logged and marked, but the plan count stays at 0 and we stay on bench.
  await page.getByRole('button', { name: 'Warm-up', exact: true }).click();
  await weight(page).fill('45');
  await page.getByRole('button', { name: 'Log warm-up' }).click();
  await expect(chip(page, 'Bench press')).toContainText('0/4');
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await page.getByRole('button', { name: 'Warm-up', exact: true }).click();

  // Four working sets at the top of 4–6.
  await weight(page).fill('135');
  await reps(page).fill('6');
  for (let i = 1; i <= 4; i++) {
    await chip(page, 'Bench press').click();
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(chip(page, 'Bench press')).toContainText(`${i}/4`);
  }

  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('warm-up')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Weekly sets: 4 working bench sets = 4 chest (warm-up excluded).
  await page.getByRole('button', { name: 'Progress' }).click();
  await expect(page.getByLabel('chest: 4 sets')).toBeVisible();
  await expect(page.getByLabel('triceps: 2 sets')).toBeVisible();
  await expect(page.locator('tr', { hasText: 'Bench press' })).toContainText('135 × 6');

  // Next Upper A: +5 lb, back to the bottom of the range.
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByLabel('Day', { exact: true }).selectOption({ label: 'Upper A (bench focus)' });
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(weight(page)).toHaveValue('140');
  await expect(reps(page)).toHaveValue('4');
  await expect(page.getByText('Every set hit 6 last time: +5.')).toBeVisible();
});
