import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

/** Every visible control is at least 44 × 44 px. */
async function smallTargets(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, select, input:not([type=file]), a, label.file-btn, [role=radio], [role=tab]')]
    .filter((el) => el.offsetParent !== null && getComputedStyle(el).opacity !== '0')
    // A control inside a label is tapped through the whole label.
    .map((el) => ({ el, r: (el.closest('label') ?? el).getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.width < 44 || r.height < 44))
    .map(({ el, r }) => `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`));
}

async function check(page: Page, where: string) {
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const issues = axe.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
  expect(issues, issues.join('\n')).toEqual([]);
  const small = await smallTargets(page);
  expect(small, `${where}: ${small.join(', ')}`).toEqual([]);
}

for (const scheme of ['dark', 'light'] as const) {
  test(`every screen passes axe and has 44 px targets (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
    await check(page, 'onboarding');
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await check(page, 'today');

    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await check(page, 'workout');
    await page.getByRole('button', { name: 'Finish' }).click();
    await check(page, 'review');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Upper A (bench focus)')).toBeVisible();
    await check(page, 'history');

    await page.getByRole('button', { name: 'Progress' }).click();
    await expect(page.locator('.recharts-line')).toHaveCount(2);
    await check(page, 'progress');
    await page.getByRole('button', { name: 'Body' }).click();
    await page.getByLabel('Weight (lb)', { exact: true }).fill('180');
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByRole('img', { name: /Body weight/ })).toBeVisible();
    await check(page, 'body');
    await page.getByRole('button', { name: 'Coach' }).click();
    await check(page, 'coach');
    await page.getByRole('button', { name: 'Program' }).click();
    for (const tab of ['Days', 'Exercises', 'Gyms', 'Changes']) {
      await page.getByRole('tab', { name: tab }).click();
      await check(page, `program ${tab}`);
    }
    await page.getByRole('tab', { name: 'Exercises' }).click();
    await page.getByRole('tab', { name: 'Classes & stretch' }).click();
    await check(page, 'classes & stretch');
    await page.getByRole('button', { name: /^Open / }).first().click();
    await check(page, 'stretch detail');
    await page.getByRole('button', { name: 'Settings' }).click();
    await check(page, 'settings');
  });
}

test('a full set can be logged one-handed: inputs are 16 px or larger so iOS does not zoom', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  const sizes = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')]
    .map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
});

for (const scheme of ['dark', 'light'] as const) {
  test(`editors, sheets and the onboarding steps pass too (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await page.getByRole('button', { name: 'Get stronger' }).click();
    const next = page.getByRole('button', { name: 'Next' });
    for (let step = 1; await next.isVisible(); step++) {
      await next.click();
      await check(page, `onboarding step ${step + 1}`);
    }
    await page.getByRole('button', { name: 'Build my plan' }).click();
    await check(page, 'plan compare');
    await page.getByRole('button', { name: 'Keep current' }).click();

    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('button', { name: 'Log set' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.getByRole('button', { name: 'Edit set 1' }).click();
    await check(page, 'set editor');
    await page.getByRole('button', { name: 'Save', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Full body A').or(page.getByText('Upper A (bench focus)')).first().click();
    await check(page, 'history session');

    await page.getByRole('button', { name: 'Program' }).click();
    await page.getByRole('button', { name: /^Edit / }).first().click();
    await check(page, 'day editor');
    await page.getByRole('button', { name: /‹/ }).first().click();
    await page.getByRole('tab', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: '+ Add your own' }).click();
    await check(page, 'exercise editor');
  });
}

test('switching to kg converts the next target and the weight step', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
  await page.getByRole('button', { name: 'Log set' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'kg' }).click();
  // Next time this day comes round, bench starts at 135 lb ≈ 61.2 kg, rounded to the 2.5 kg step, and steps by 2.5.
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByLabel('Day', { exact: true }).selectOption({ label: 'Upper A (bench focus)' });
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByLabel('Weight (kg)', { exact: true })).toHaveValue('60');
  await page.getByRole('button', { name: 'More Weight (kg)' }).click();
  await expect(page.getByLabel('Weight (kg)', { exact: true })).toHaveValue('62.5');
});
