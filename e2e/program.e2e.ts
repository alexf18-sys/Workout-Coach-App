import { expect, test } from '@playwright/test';
import { open } from './helpers';

test("picking a gym on Today swaps in that gym's machine version", async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Program' }).click();

  // Add a second gym.
  await page.getByRole('tab', { name: 'Gyms' }).click();
  await page.getByRole('button', { name: '+ Add gym' }).click();
  await page.getByLabel('Gym name').nth(1).fill('Downtown');

  // Add a Downtown-only machine version of Lat pulldown, tagged heavy.
  await page.getByRole('tab', { name: 'Exercises' }).click();
  await page.getByRole('button', { name: '+ Add your own' }).click();
  await page.getByLabel('Name').fill('Lat pulldown (Downtown plate machine)');
  await page.getByLabel('Movement').fill('Lat pulldown');
  await page.getByLabel('Gym').selectOption({ label: 'Downtown only' });
  await page.getByLabel('Weight step').fill('10');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Lat pulldown · machine · Downtown only')).toBeVisible();

  // Default gym: the generic version.
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.chip', { hasText: 'Lat pulldown' })).toHaveText(/Lat pulldown 0\/4/);
  await page.getByRole('button', { name: '‹ Today' }).click();
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Downtown: the machine version, with its own weight step.
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByLabel('Day', { exact: true }).selectOption({ label: 'Upper A (bench focus)' });
  await page.getByLabel('Gym', { exact: true }).selectOption({ label: 'Downtown' });
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.chip', { hasText: 'Downtown plate machine' }).click();
  await expect(page.getByRole('heading', { name: 'Lat pulldown (Downtown plate machine)' })).toBeVisible();
  // Starts at the planned 160 and steps by this machine's 10.
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('160');
  await page.getByRole('button', { name: 'More Weight (lb)' }).click();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('170');
});

test('edits a day: rename, add a block, reorder days', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Program' }).click();
  await page.getByRole('button', { name: 'Edit Upper A (bench focus)' }).click();
  await page.getByLabel('Day name').fill('Push day');
  await page.getByRole('button', { name: '+ Add block' }).click();
  await expect(page.getByRole('heading', { name: 'Block E' })).toBeVisible();
  await page.getByLabel('Exercise').last().selectOption('Hammer curl');
  await page.getByLabel('Sets').last().fill('2');
  await page.getByRole('button', { name: 'Delete block A' }).click();
  await expect(page.getByRole('heading', { name: 'Block D' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Block E' })).toHaveCount(0);
  await page.getByRole('button', { name: '‹ Program' }).click();

  await expect(page.getByRole('heading', { name: '1. Push day' })).toBeVisible();
  await expect(page.locator('section').first()).toContainText('Hammer curl 2 × 8–12');
  await expect(page.locator('section').first()).not.toContainText('Bench press');
  await page.getByRole('button', { name: 'Move Push day down' }).click();
  await expect(page.getByRole('heading', { name: '2. Push day' })).toBeVisible();

  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Lower A (squat focus)' })).toBeVisible();
});
