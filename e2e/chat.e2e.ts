import { expect, test, type Route } from '@playwright/test';
import { open } from './helpers';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
function reply(route: Route, json: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(json) }],
  }) });
}

test('without a key the coach points to Settings', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Coach' }).click();
  await expect(page.getByText('Add one in Settings to start.')).toBeVisible();
  await page.getByRole('button', { name: 'Open Settings' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
});

test('asks the coach, shows what Claude sees, and accepting a weight sets next session', async ({ page }) => {
  let sent = '';
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'POST') sent = route.request().postData() ?? '';
    return reply(route, { reply: 'Bench is moving well.\n\n- Add 5 lb next time\n- Keep the pause', weightChanges: [
      { movement: 'Bench press', weight: 150, reason: 'All sets hit 6 last time' },
      { movement: 'Deadlift', weight: 300, reason: 'not in the plan, dropped' },
    ] });
  });
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Anthropic API key').fill('sk-ant-api03-test');
  await page.getByLabel('Anthropic API key').blur();

  await page.getByRole('button', { name: 'Coach' }).click();
  await page.getByText('Show the exact data').click();
  await expect(page.locator('.context')).toContainText('Bench press 145 x 4 (step 5)');
  await page.getByRole('button', { name: 'Should I add weight anywhere next session?' }).click();

  await expect(page.locator('.msg.user')).toHaveText('Should I add weight anywhere next session?');
  await expect(page.locator('.msg.coach li')).toHaveText(['Add 5 lb next time', 'Keep the pause']);
  await expect(page.locator('.proposal-row')).toHaveCount(1);
  await expect(page.locator('.proposal-row')).toContainText('Bench press150 lb');
  expect(sent).toContain('Question: Should I add weight anywhere next session?');
  expect(sent).toContain('Bench press 145 x 4');

  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText('Accepted. Your next session starts at these weights.')).toBeVisible();

  // A follow-up carries the earlier chat.
  await page.getByLabel('Message your coach').fill('And squat?');
  await page.getByLabel('Message your coach').press('Enter');
  await expect(page.locator('.msg.coach')).toHaveCount(2);
  expect(sent).toContain('Lifter: Should I add weight anywhere next session?');
  expect(sent).toContain('Question: And squat?');

  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('150');
  await page.getByRole('button', { name: '‹ Today' }).click();

  await page.getByRole('button', { name: 'Coach' }).click();
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.locator('.msg')).toHaveCount(0);
});
