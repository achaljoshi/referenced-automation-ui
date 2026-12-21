import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { createPlaywrightConfig, loadEnv, logger, placeholders } from '@automation/referenced-automation-utils';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import * as tabs from '../../src/tabs/tabs';
import * as evaluate from '../../src/evaluate/evaluate';
import { APP, serveContext, servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Internal steps for the tabs scenario added to features/tabs.feature, features/evaluate.feature
// (tests/tabsAndEvaluate.spec.ts) and features/utils-contract.feature (tests/utilsMethods.spec.ts).
const { Given, Then } = createBdd(test);

// ---- tabs ----

Given('the three-page site is served for tab checks', async ({ uiScenario }) => {
  await serveContext(uiScenario.page.context(), {
    '/': '<title>Home</title><a id="l" target="_blank" href="/second">go</a>',
    '/second': '<title>Second page</title><h1>Second</h1>',
    '/third': '<title>Third</title>',
  });
  await uiScenario.page.goto(`${APP}/`);
});

Then('openNewPage, findTab and switchToTab manage the tabs, and a miss names the open tabs', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const context = page.context();
  const third = await tabs.openNewPage(context);
  await third.goto(`${APP}/third`);
  expect(await tabs.findTab(context, { urlContains: '/third' })).toBe(third);
  expect(await tabs.findTab(context, { title: 'Home' })).toBe(page);
  expect(await tabs.findTab(context, { title: /^Thi/, urlContains: 'third' })).toBe(third);
  await tabs.switchToTab(third);
  await expect(tabs.findTab(context, { urlContains: '/nowhere' })).rejects.toThrow(/No open tab matches .*nowhere.*Open tabs: .*Home/);
});

// ---- evaluate and browser-API mocks ----

Then('evaluate passes values in and returns results, and waitForPageFunction returns when the condition holds', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await servePage(page, '<script>setTimeout(() => (window.ready = { n: 5 }), 200)</script>');
  expect(await evaluate.evaluate(page, (n: number) => n * 2, 21)).toBe(42);
  await evaluate.waitForPageFunction(page, (min: number) => ((window as unknown as { ready?: { n: number } }).ready?.n ?? 0) >= min, 3);
  expect(await evaluate.evaluate(page, () => (window as unknown as { ready: { n: number } }).ready.n)).toBe(5);
});

Then('addInitScript runs before the page scripts and exposeFunction lets the page call back', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const calls: unknown[] = [];
  await evaluate.exposeFunction(page, 'report', (value: unknown) => void calls.push(value));
  await evaluate.addInitScript(page, (seed: string) => ((window as unknown as { seed: string }).seed = seed), 'planted');
  await servePage(page, '<script>report(window.seed)</script>');
  expect(calls).toEqual(['planted']);
});

Then('mockNavigatorProperty replaces a navigator value before the page reads it', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await evaluate.mockNavigatorProperty(page, 'onLine', false);
  await servePage(page, '<p id="s"></p><script>s.textContent = navigator.onLine ? "online" : "offline"</script>');
  await assertions.toHaveText(page.locator('#s'), 'offline');
});

Then('stubWindowOpen records what the page tried to open and opens nothing', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await evaluate.stubWindowOpen(page);
  await servePage(page, '<button onclick="window.open(\'https://example.test/x\', \'_blank\')">open</button>');
  await actions.click(page.getByRole('button', { name: 'open' }));
  expect(await evaluate.openedWindows(page)).toEqual([['https://example.test/x', '_blank']]);
  expect(page.context().pages()).toHaveLength(1);
});

Then('mockClipboard lets the page copy and the test read it back', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await evaluate.mockClipboard(page, 'initial');
  await servePage(page, '<button onclick="navigator.clipboard.writeText(\'copied!\')">copy</button>');
  expect(await evaluate.readMockClipboard(page)).toBe('initial');
  await actions.click(page.getByRole('button', { name: 'copy' }));
  await expect.poll(() => evaluate.readMockClipboard(page)).toBe('copied!');
});

// ---- utils contract (mirrors the api repo's utils-contract.feature shape) ----

Then('the utils logger, env loader, placeholders and Playwright config factory resolve', () => {
  expect(typeof logger.info).toBe('function');
  expect(typeof loadEnv).toBe('function');
  expect(typeof createPlaywrightConfig).toBe('function');
  expect(new placeholders.ScenarioVariables().interpolate('id-{{uuid}}')).toMatch(/^id-[0-9a-f-]{36}$/);
});
