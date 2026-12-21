import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as assertions from '../../src/assertions';
import * as visual from '../../src/visual/visual';
import * as performance from '../../src/performance/performance';
import { servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Internal steps for features/visual-and-performance.feature (tests/visualAndPerformance.spec.ts).
// They call src/visual, src/performance and src/assertions directly, against the old spec's swatches
// page (servePage) or the sampleApp server fixture, as the old spec did.
const { Given, Then } = createBdd(test);

const SWATCHES = `
<style>body{margin:0;background:#fff} .s{width:120px;height:80px;display:inline-block;margin:10px} #clock{display:block;width:150px;height:30px;background:#09c;color:#09c}</style>
<div id="red" class="s" style="background:#c33"></div><div id="green" class="s" style="background:#3a3"></div>
<span id="clock">00:00</span>
<ul><li>First</li><li>Second</li></ul><h1>Orders</h1><button>Save</button>
`;

Given('the swatches page is served at 400 by 300', async ({ uiScenario }) => {
  await uiScenario.page.setViewportSize({ width: 400, height: 300 });
  await servePage(uiScenario.page, SWATCHES);
});

Then('the red element matches its screenshot baseline', async ({ uiScenario }) => {
  await assertions.toHaveScreenshot(uiScenario.page.locator('#red'), 'red-swatch.png');
});

Then('the page matches its screenshot baseline with the clock masked', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.locator('#clock').evaluate((el) => (el.textContent = new Date().toISOString()));
  await assertions.toHaveScreenshot(page, 'swatches-page.png', { mask: [page.locator('#clock')], maxDiffPixelRatio: 0.01 });
});

Then('a changed element does not match its own baseline', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.locator('#red').evaluate((el) => ((el as HTMLElement).style.background = '#33c'));
  await expect(assertions.toHaveScreenshot(page.locator('#red'), 'red-swatch-expected-mismatch.png', { timeout: 2000 })).rejects.toThrow(
    /Screenshot comparison failed|pixels .* are different/s,
  );
});

Then('toMatchAriaSnapshot checks structure and rejects a wrong template', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toMatchAriaSnapshot(
    page.locator('body'),
    `
      - list:
        - listitem: First
      - heading "Orders" [level=1]
      - button /Sav/
    `,
  );
  await expect(assertions.toMatchAriaSnapshot(page.locator('body'), '- heading "Invoices"', { timeout: 1000 })).rejects.toThrow(/Expected|Received/);
});

Then('ariaSnapshot reads the tree back as YAML', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const yaml = await visual.ariaSnapshot(page.locator('body'));
  expect(yaml).toContain('heading "Orders" [level=1]');
  expect(yaml).toContain('button "Save"');
  expect(await visual.ariaSnapshot(page)).toContain('heading "Orders"');
});

Then('capture saves page and element screenshots and savePdf prints on Chromium', async ({ uiScenario, browserName }) => {
  const page = uiScenario.page;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-'));
  const page1 = await visual.capture(page, { path: path.join(dir, 'page.png'), fullPage: true });
  const element = await visual.capture(page.locator('#red'), { path: path.join(dir, 'sub', 'red.png') });
  expect(page1.subarray(1, 4).toString()).toBe('PNG');
  expect(element.length).toBeGreaterThan(50);
  expect(fs.existsSync(path.join(dir, 'sub', 'red.png'))).toBe(true);
  if (browserName === 'chromium') {
    const pdf = await visual.savePdf(page, path.join(dir, 'page.pdf'));
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  }
});

Then('stabilizeForScreenshot freezes animations', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="a" style="transition:width 10s;width:10px"></div>'));
  await visual.stabilizeForScreenshot(page);
  await page.locator('#a').evaluate((el) => ((el as HTMLElement).style.width = '200px'));
  expect(await page.locator('#a').evaluate((el) => el.getBoundingClientRect().width)).toBe(200);
});

Given('the sample app page is open for performance checks', async ({ sampleApp, uiScenario }) => {
  await uiScenario.page.goto(sampleApp.url);
});

Then('navigationTiming and webVitals read the browser measurements', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  const timing = await performance.navigationTiming(page);
  expect(timing.ttfb).toBeGreaterThanOrEqual(0);
  expect(timing.load).toBeGreaterThanOrEqual(timing.domContentLoaded);
  expect(timing.url).toBe(`${sampleApp.url}/`);
  expect(timing.transferSize).toBeGreaterThan(0);
  const vitals = await performance.webVitals(page);
  expect(vitals.cls).toBeGreaterThanOrEqual(0);
  if (vitals.fcp !== undefined) expect(vitals.fcp).toBeGreaterThan(0);
});

Then('expectWithinBudget passes inside the budget and names every metric that is over', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const ok = await performance.expectWithinBudget(page, { loadMs: 30_000, cls: 1, ttfbMs: 30_000 });
  expect(ok.timing.load).toBeGreaterThan(0);
  await expect(performance.expectWithinBudget(page, { loadMs: 0, domContentLoadedMs: 0, transferBytes: 1 })).rejects.toThrow(
    /Over the performance budget: DOMContentLoaded .*; load .*; transfer size/,
  );
});

Then('a budget on an unreported metric fails instead of passing unchecked', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  await page.addInitScript(() => {
    const observe = PerformanceObserver.prototype.observe;
    PerformanceObserver.prototype.observe = function (init?: PerformanceObserverInit) {
      if (init?.type === 'largest-contentful-paint') throw new TypeError('unsupported entry type');
      return observe.call(this, init);
    };
  });
  await page.goto(sampleApp.url);
  expect((await performance.webVitals(page)).lcp).toBeUndefined();
  await expect(performance.expectWithinBudget(page, { lcpMs: 2_500 })).rejects.toThrow(/did not report LCP.*cannot be checked/);
  await expect(performance.expectWithinBudget(page, { cls: 1 })).resolves.toBeDefined();
});
