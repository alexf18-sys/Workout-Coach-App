import type { Page } from '@playwright/test';

/** Opens the app and skips the first-run questions when they show. */
export async function open(page: Page) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  const settings = page.getByRole('button', { name: 'Settings' });
  await skip.or(settings).first().waitFor();
  if (await skip.isVisible()) await skip.click();
  await settings.waitFor();
}
