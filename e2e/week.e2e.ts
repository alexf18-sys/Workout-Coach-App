import { expect, test } from '@playwright/test';
import { open } from './helpers';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

test('week card: training days, a day off, another workout, and the score', async ({ page }) => {
  await open(page);
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toBeVisible();
  await expect(week.getByLabel('Weekly score 0 of 100')).toBeVisible();

  // Train every day this week, so today is a training day whatever day the test runs.
  await week.getByRole('button', { name: 'Training days' }).click();
  for (const d of WEEKDAYS) {
    const b = week.getByRole('button', { name: d, exact: true });
    if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  }
  await week.getByRole('button', { name: 'Done' }).click();
  await expect(week.getByText('0 of 7')).toBeVisible();

  await week.getByRole('button', { name: "Can't go today" }).click();
  await expect(week.getByText(/Taking today off\. Your next workout waits for/)).toBeVisible();
  await week.getByRole('button', { name: 'Undo' }).click();
  await expect(week.getByRole('button', { name: "Can't go today" })).toBeVisible();

  await week.getByRole('button', { name: 'Log other workout' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log other workout' });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Enter how many minutes.');
  await sheet.getByLabel('Type').selectOption('Run');
  await sheet.getByLabel('Minutes').fill('30');
  await sheet.getByLabel('Notes').fill('5K');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(week.getByText('1 of 7')).toBeVisible();
  await expect(week.getByLabel('Weekly score 14 of 100')).toBeVisible();
  await expect(week.locator('li.today')).toHaveClass(/done/);
  // A run doesn't move the program, and shows in History.
  await expect(page.getByRole('heading', { name: 'Upper A (bench focus)' })).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('Run')).toBeVisible();
  await expect(page.getByText(/30 min · 0 sets/)).toBeVisible();

  await page.getByRole('button', { name: 'Progress' }).click();
  await expect(page.getByRole('img', { name: /Workouts per week: (0, ){11}1/ })).toBeVisible();
});
