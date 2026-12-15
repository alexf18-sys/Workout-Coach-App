import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('exercise library: search, filter, form videos, and adding from the catalog', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Program' }).click();
  await page.getByRole('tab', { name: 'Exercises' }).click();

  await page.getByLabel('Search exercises or muscles').fill('bench');
  await expect(page.getByRole('button', { name: 'Edit Bench press' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Form videos for Bench press' }))
    .toHaveAttribute('href', 'https://www.youtube.com/results?search_query=Bench%20press%20exercise%20form');

  await page.getByLabel('Search exercises or muscles').fill('');
  await page.getByLabel('Muscle', { exact: true }).selectOption('hamstrings');
  await page.getByLabel('Equipment filter').selectOption('barbell');
  const add = page.getByRole('button', { name: /^Add / }).first();
  const name = (await add.getAttribute('aria-label'))!.replace('Add ', '');
  await add.click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: `Edit ${name}` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Add ${name}` })).toHaveCount(0);

  await page.getByLabel('Muscle', { exact: true }).selectOption('');
  await page.getByLabel('Equipment filter').selectOption('');
  await page.getByLabel('Search exercises or muscles').fill('zzz');
  await expect(page.getByText('No exercises match.')).toBeVisible();
});
