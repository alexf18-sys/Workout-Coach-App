import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

async function logAndSave(page: Page) {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
  await page.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByRole('heading', { name: 'Lat pulldown' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Upper A (bench focus)')).toBeVisible();
}

test('Progress shows a chart and bests for a logged exercise', async ({ page }) => {
  await logAndSave(page);
  await page.getByRole('button', { name: 'Progress' }).click();
  await expect(page.getByLabel('Exercise')).toHaveValue('Bench press');
  await expect(page.getByRole('img', { name: /Bench press: 1 sessions/ })).toBeVisible();
  await expect(page.locator('.recharts-line')).toHaveCount(2);
  await expect(page.locator('.stats')).toContainText('135 lb');
});

test('exports a CSV, and a JSON backup restores onto a fresh install', async ({ page, browser }) => {
  await logAndSave(page);
  await page.getByRole('button', { name: 'Settings' }).click();

  const csvDl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export sets (CSV)' }).click();
  const csv = await readFile(await (await csvDl).path(), 'utf8');
  const lines = csv.trimEnd().split('\r\n');
  expect(lines[0]).toBe('Date,Day,Exercise,Gym,Weight,Unit,Reps,Reps in reserve,Warm-up,Note');
  expect(lines[1]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d,Upper A \(bench focus\),Bench press,.*,135,lb,\d+,/);

  const jsonDl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up everything (JSON)' }).click();
  const backupPath = await (await jsonDl).path();

  // A fresh install on "another phone".
  const other = await browser.newContext({ baseURL: 'http://localhost:4173/', viewport: { width: 390, height: 844 } });
  const fresh = await other.newPage();
  await open(fresh);
  await fresh.getByRole('button', { name: 'Settings' }).click();
  await fresh.getByLabel('Backup file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: await readFile(backupPath) });
  await fresh.getByRole('button', { name: 'Replace' }).click();
  await expect(fresh.getByRole('status')).toHaveText('Restored 1 workouts and 1 sets.');
  await fresh.getByRole('button', { name: 'History' }).click();
  await expect(fresh.getByText('Upper A (bench focus)')).toBeVisible();
  await fresh.getByRole('button', { name: 'Today' }).click();
  await expect(fresh.getByRole('heading', { name: 'Lower A (squat focus)' })).toBeVisible();

  // A wrong file is refused and nothing changes.
  await fresh.getByRole('button', { name: 'Settings' }).click();
  await fresh.getByLabel('Backup file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await fresh.getByRole('button', { name: 'Replace' }).click();
  await expect(fresh.getByRole('status')).toHaveText('This file is not a Workout Coach backup.');
  await other.close();
});
