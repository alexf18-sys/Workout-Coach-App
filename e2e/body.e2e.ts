import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('a daily check-in fills the body charts, and estimates body fat', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Body' }).click();

  await page.getByRole('radio', { name: 'Male', exact: true }).click();
  await page.getByLabel('Height (in)').fill('70');
  await page.getByLabel('Goal weight (lb)').fill('175');
  await page.getByLabel('Goal weight (lb)').blur();

  await page.getByLabel('Weight (lb)', { exact: true }).fill('180.4');
  await page.getByLabel('Waist (in)', { exact: true }).fill('34');
  await page.getByLabel('Neck (in)', { exact: true }).fill('15');
  await page.getByLabel('Steps', { exact: true }).fill('9000');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('status').first()).toHaveText('Saved today.');

  await expect(page.getByRole('img', { name: 'Body weight: 1 weigh-ins, 7-day average 180.4 lb' })).toBeVisible();
  await expect(page.getByText('goal 175 lb')).toBeVisible();
  await expect(page.getByRole('img', { name: /Body fat \(%\): 1 entries, latest 17.5/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Waist \(in\): 1 entries, latest 34/ })).toBeVisible();
  // Women get a hips field; men don't.
  await expect(page.getByLabel('Hips (in)', { exact: true })).toHaveCount(0);
  // The saved values show as hints for the same day, and survive a reload.
  await page.reload();
  await page.getByRole('button', { name: 'Body' }).click();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveAttribute('placeholder', '180.4');
  await expect(page.locator('.body-list')).toContainText('180.4 lb · waist 34 in · 9,000 steps');

  await page.getByRole('button', { name: /^Delete / }).click();
  await expect(page.locator('.body-list')).toHaveCount(0);
});

test('imports a daily CSV and a Strong workout CSV', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Body' }).click();
  const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  await page.locator('input[type=file]').nth(1).setInputFiles({ name: 'scale.csv', mimeType: 'text/csv',
    buffer: Buffer.from(`Date,Weight,Steps\n${day},181.2,10500\n`) });
  await expect(page.getByRole('status').last()).toHaveText('Imported 1 day of body data.');
  await expect(page.locator('.body-list')).toContainText('181.2 lb · 10,500 steps');

  await page.locator('input[type=file]').nth(1).setInputFiles({ name: 'strong.csv', mimeType: 'text/csv',
    buffer: Buffer.from(`Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n${day} 18:00:00,Push day,45m,Bench Press,1,135,8\n`) });
  await expect(page.getByRole('status').last()).toHaveText('Imported 1 workout (1 sets).');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('Push day')).toBeVisible();
  await expect(page.getByText(/45 min · 1 sets/)).toBeVisible();
  // The rotation still starts at the program's first day.
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Upper A (bench focus)' })).toBeVisible();
});

test('Apple Health values come in from the shortcut link and from the clipboard', async ({ page, context }) => {
  await open(page);
  // The shortcut opens the app's #health link: values are saved and the Body tab opens.
  await page.goto('about:blank');
  await page.goto('/#health?weight=181.4&unit=lb&steps=8,432&rhr=56');
  await expect(page.getByRole('status').filter({ hasText: 'Synced weight, steps, resting heart rate from Apple Health for today.' })).toBeVisible();
  await expect(page).not.toHaveURL(/#health/);
  await expect(page.locator('.body-list')).toContainText('181.4 lb');
  await expect(page.locator('.body-list')).toContainText('8,432 steps');

  // Or the shortcut copies the same text, and Paste brings it in.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('weight=180.6&unit=lb&sleep=7.5'));
  await page.getByRole('button', { name: '2. Paste Health data' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Synced weight, sleep from Apple Health for today.' })).toBeVisible();
  await expect(page.locator('.body-list')).toContainText('180.6 lb');
});
