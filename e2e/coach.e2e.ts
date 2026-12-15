import { expect, test } from '@playwright/test';

test('first run asks about goals, shows the new plan next to the current one, and adopts it on accept', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next' });
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Get stronger' }).click();
  await next.click();
  await page.getByRole('button', { name: 'More than 2 years' }).click();
  await next.click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: '45', exact: true }).click();
  while (await next.isVisible()) await next.click();
  await page.getByRole('button', { name: 'Build my plan' }).click();

  await expect(page.getByRole('heading', { name: 'Proposed' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Full body C' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upper A (bench focus)' })).toBeVisible();
  await page.getByRole('button', { name: 'Use new plan' }).click();

  await expect(page.getByRole('heading', { name: 'Full body A' })).toBeVisible();
  await page.getByRole('button', { name: 'Program' }).click();
  await page.getByRole('tab', { name: 'Changes' }).click();
  await expect(page.getByText('New 3-day plan: Full body A, Full body B, Full body C')).toBeVisible();
  await expect(page.getByText(/^Accepted/)).toBeVisible();

  // Reloading does not ask again.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
});

test('keeping the current plan changes nothing, and Settings has the Claude key and Edit goals', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build muscle' }).click();
  const next = page.getByRole('button', { name: 'Next' });
  while (await next.isVisible()) await next.click();
  await page.getByRole('button', { name: 'Build my plan' }).click();
  await page.getByRole('button', { name: 'Keep current' }).click();
  await expect(page.getByRole('heading', { name: 'Upper A (bench focus)' })).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
  await page.getByRole('button', { name: 'Edit goals' }).click();
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
});

test('the program starts at the current working weights', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('145');
  await expect(page.getByLabel('Reps', { exact: true })).toHaveValue('4');
});
