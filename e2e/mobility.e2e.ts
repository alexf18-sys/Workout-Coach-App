import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('classes & stretch library: search, filter, details and how-to videos', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Program' }).click();
  await page.getByRole('tab', { name: 'Exercises' }).click();
  await page.getByRole('tab', { name: 'Classes & stretch' }).click();

  await page.getByLabel('Search moves, classes or body areas').fill('pigeon');
  await expect(page.getByRole('button', { name: 'Open Pigeon' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Pigeon' }).click();
  await expect(page.getByText('Eka Pada Rajakapotasana (prep)')).toBeVisible();
  await expect(page.getByText('Hold 1–2 min, each side')).toBeVisible();
  await expect(page.getByRole('link', { name: /Watch how-to videos for Pigeon/ }))
    .toHaveAttribute('href', /youtube\.com\/results\?search_query=Pigeon%20yoga%20pose%20how%20to/);
  await page.getByRole('button', { name: '‹ Classes & stretch' }).click();

  await page.getByLabel('Search moves, classes or body areas').fill('');
  await page.getByLabel('Style', { exact: true }).selectOption('Mat Pilates');
  await page.getByLabel('Body area', { exact: true }).selectOption('core');
  await expect(page.getByRole('button', { name: 'Open The hundred' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Pigeon' })).toHaveCount(0);

  await page.getByLabel('Search moves, classes or body areas').fill('zzz');
  await expect(page.getByText('Nothing matches.')).toBeVisible();

  await page.getByRole('tab', { name: 'Lifts' }).click();
  await expect(page.getByLabel('Search exercises or muscles')).toBeVisible();
});

test('classes & stretch library covers group classes like TRX and step', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Program' }).click();
  await page.getByRole('tab', { name: 'Exercises' }).click();
  await page.getByRole('tab', { name: 'Classes & stretch' }).click();
  for (const [style, move] of [['TRX', 'TRX row'], ['Step', 'Basic step'], ['Twerk & tone', 'Pop and lock'], ['Bounce Strong', 'Rebounder lunge']]) {
    await page.getByLabel('Style', { exact: true }).selectOption(style);
    await expect(page.getByRole('button', { name: `Open ${move}` })).toBeVisible();
  }
});
