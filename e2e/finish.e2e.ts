import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const chip = (page: Page, name: string) => page.locator('.chip', { hasText: name });

async function logTwoSets(page: Page) {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
  await page.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByRole('heading', { name: 'Lat pulldown' })).toBeVisible();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('120');
  await page.getByRole('button', { name: 'Log set' }).click();
  await expect(chip(page, 'Lat pulldown')).toContainText('1/4');
}

test('a session is saved only after Finish, with edits from the review screen', async ({ page }) => {
  await logTwoSets(page);

  // Leaving the workout does not save it.
  await page.getByRole('button', { name: '‹ Today' }).click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('No workouts yet')).toBeVisible();

  // A reload keeps every set and the drafts carry on from them.
  await page.reload();
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await expect(chip(page, 'Bench press')).toContainText('1/4');
  await chip(page, 'Bench press').click();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('135');

  // Review: edit one set, delete the other, go back and add one more, then save.
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible();
  await page.locator('section', { hasText: 'Bench press' }).getByRole('button', { name: 'Edit set 1' }).click();
  await page.getByLabel('Weight (lb)').fill('140');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByText('140 lb × 4')).toBeVisible();
  await page.locator('section', { hasText: 'Lat pulldown' }).getByRole('button', { name: 'Edit set 1' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('section', { hasText: 'Lat pulldown' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add more sets' }).click();
  await expect(page.getByRole('button', { name: 'Log set' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Saved: shows in History and Today moves to the next day.
  await expect(page.getByText('Upper A (bench focus)')).toBeVisible();
  await expect(page.getByText('1 sets')).toBeVisible();
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Lower A (squat focus)' })).toBeVisible();
});

test('History lets you edit and delete a saved set', async ({ page }) => {
  await logTwoSets(page);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByText('Upper A (bench focus)').click();
  await page.locator('section', { hasText: 'Lat pulldown' }).getByRole('button', { name: 'Edit set 1' }).click();
  await page.getByLabel('Reps', { exact: true }).fill('9');
  await page.getByPlaceholder('Note (optional)').fill('felt strong');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('120 lb × 9')).toBeVisible();
  await expect(page.getByText('felt strong')).toBeVisible();

  await page.locator('section', { hasText: 'Bench press' }).getByRole('button', { name: 'Edit set 1' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: '‹ All sessions' }).click();
  await expect(page.getByText('1 sets')).toBeVisible();
});
