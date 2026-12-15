import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const chip = (page: Page, name: string) => page.locator('.chip', { hasText: name });
const timer = (page: Page) => page.getByRole('timer');
const seconds = async (page: Page) => {
  const [m, s] = (await page.locator('.countdown').innerText()).split(':').map(Number);
  return m * 60 + s;
};

test('logs a full superset with auto-advance and rest timers', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();

  await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
  await page.getByRole('button', { name: 'More Reps' }).click(); // 4 -> 5

  for (let round = 1; round <= 4; round++) {
    // Bench, then the transition rest and the partner.
    await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
    await expect(page.getByText(`Set ${round} of 4`)).toBeVisible();
    if (round === 3) await expect(page.getByText('After the last set: Incline dumbbell press')).toBeVisible();
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(page.getByRole('heading', { name: 'Lat pulldown' })).toBeVisible();
    await expect(timer(page)).toBeVisible();
    expect(await seconds(page)).toBeLessThanOrEqual(30);
    expect(await seconds(page)).toBeGreaterThan(25);

    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(chip(page, 'Lat pulldown')).toContainText(`${round}/4`);
    await expect(chip(page, 'Bench press')).toContainText(`${round}/4`);
    // Round finished: heavy rest (bench is tagged heavy).
    expect(await seconds(page)).toBeGreaterThan(140);
  }

  // Block done: moves on to block B, and the bench draft kept its weight and reps.
  await expect(page.getByRole('heading', { name: 'Incline dumbbell press' })).toBeVisible();
  await expect(chip(page, 'Bench press')).toHaveClass(/finished/);
  await chip(page, 'Bench press').click();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('135');
  await expect(page.getByLabel('Reps', { exact: true })).toHaveValue('5');
  await expect(page.getByText('Extra set')).toBeVisible();

  // A reload mid-workout loses nothing.
  await page.reload();
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await expect(chip(page, 'Bench press')).toContainText('4/4');
  await expect(chip(page, 'Lat pulldown')).toContainText('4/4');
});

test('undo removes the last set and restores its values', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('100');
  await page.getByRole('radio', { name: '0' }).click();
  await page.getByPlaceholder('Note (optional)').fill('left arm failed');
  await page.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByRole('heading', { name: 'Lat pulldown' })).toBeVisible();

  await page.getByRole('button', { name: 'Undo last' }).click();
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await expect(chip(page, 'Bench press')).toContainText('0/4');
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('100');
  await expect(page.getByRole('radio', { name: '0' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByPlaceholder('Note (optional)')).toHaveValue('left arm failed');
  await expect(page.getByText('Rest starts when you log a set')).toBeVisible();
});

test('flashes Go when the rest ends', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Log set' }).click();
  await expect(timer(page)).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('button', { name: /Rest over/ })).toBeVisible();
  await page.getByRole('button', { name: /Rest over/ }).click();
  await expect(page.getByRole('button', { name: /Rest over/ })).toBeHidden();
});
