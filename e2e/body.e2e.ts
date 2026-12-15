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
  await expect(page.getByRole('status')).toHaveText('Saved today.');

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
