import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import * as storage from '../../src/storage/storage';
import * as emulation from '../../src/emulation/emulation';
import * as clock from '../../src/clock/clock';
import { servePage } from '../../tests/support/servePage';
import { nestedResult } from './nested';
import { test } from './fixtures';

// Internal steps for the storage / emulation / clock scenarios added to features/browser-state.feature
// (tests/browserState.spec.ts). They call src/storage, src/emulation and src/clock directly, against the
// sampleApp server fixture (the old spec's startAppServer) or servePage pages. The pageAs describe of the
// old spec is a nested run and lives in the feature itself, driven by features/steps/nested.ts; the
// saveStorageState scenario below uses the pageAs fixture the merged BDD test carries from
// src/fixtures/uiFixtures, exactly as the old spec did.
const { Given, Then } = createBdd(test);

const CLOCK_PAGE = `
    <span id="now"></span><span id="ticks">0</span><span id="logout"></span>
    <script>
      const show = () => document.getElementById('now').textContent = new Date().toISOString();
      show(); setInterval(() => { document.getElementById('ticks').textContent = Number(document.getElementById('ticks').textContent) + 1; show(); }, 1000);
      setTimeout(() => document.getElementById('logout').textContent = 'logged out', 5 * 60 * 1000);
    </script>`;

Given('the sample app page is open for browser state checks', async ({ sampleApp, uiScenario }) => {
  await actions.goto(uiScenario.page, sampleApp.url);
});

Then('cookies can be added, read one by one and all together, and cleared by filter', async ({ sampleApp, uiScenario }) => {
  const { page } = uiScenario;
  const context = page.context();
  await storage.addCookie(context, { name: 'theme', value: 'dark', url: sampleApp.url });
  await storage.addCookie(context, { name: 'sid', value: 'abc', url: sampleApp.url, httpOnly: true });
  expect((await storage.getCookie(context, 'theme', [sampleApp.url]))?.value).toBe('dark');
  expect((await storage.getCookies(context, [sampleApp.url])).map((c) => c.name).sort()).toEqual(['sid', 'theme']);
  expect(await storage.getCookie(context, 'nope')).toBeUndefined();
  await storage.clearCookies(context, { name: 'theme' });
  expect((await storage.getCookies(context, [sampleApp.url])).map((c) => c.name)).toEqual(['sid']);
  await storage.clearCookies(context);
  expect(await storage.getCookies(context, [sampleApp.url])).toEqual([]);
});

Then('localStorage and sessionStorage can be set, read, listed and cleared', async ({ uiScenario }) => {
  const { page } = uiScenario;
  await storage.setLocalStorage(page, 'token', 't1');
  await storage.setLocalStorage(page, 'lang', 'en');
  expect(await storage.getLocalStorage(page, 'token')).toBe('t1');
  expect(await storage.getLocalStorage(page, 'missing')).toBeNull();
  expect(await storage.allLocalStorage(page)).toEqual({ token: 't1', lang: 'en' });
  await storage.clearLocalStorage(page);
  expect(await storage.allLocalStorage(page)).toEqual({});
  await storage.setSessionStorage(page, 'step', '3');
  expect(await storage.getSessionStorage(page, 'step')).toBe('3');
  expect(await storage.allSessionStorage(page)).toEqual({ step: '3' });
});

Then('a saved storage state signs a second user in through pageAs, in its own context', async ({ sampleApp, uiScenario, pageAs }) => {
  const { page } = uiScenario;
  const context = page.context();
  await storage.addCookie(context, { name: 'sid', value: 'user-one', url: sampleApp.url });
  await storage.setLocalStorage(page, 'who', 'one');
  const file = path.join(os.tmpdir(), `state-${Date.now()}`, 'one.json');
  await storage.saveStorageState(context, file);
  expect(fs.existsSync(file)).toBe(true);
  const second = await pageAs(file);
  await actions.goto(second, sampleApp.url);
  expect(await storage.getLocalStorage(second, 'who')).toBe('one');
  expect((await storage.getCookie(second.context(), 'sid', [sampleApp.url]))?.value).toBe('user-one');
  expect(second.context()).not.toBe(context);
});

Then('sessionStorage survives into a new context via save and restore', async ({ sampleApp, uiScenario, browser }) => {
  const { page } = uiScenario;
  await storage.setSessionStorage(page, 'auth', 'session-token');
  const file = path.join(os.tmpdir(), `session-${Date.now()}.json`);
  await storage.saveSessionStorage(page, file);
  const fresh = await browser.newContext();
  await storage.restoreSessionStorage(fresh, file);
  const restored = await fresh.newPage();
  await actions.goto(restored, sampleApp.url);
  expect(await storage.getSessionStorage(restored, 'auth')).toBe('session-token');
  await fresh.close();
});

Given('a plain page is served for media emulation', async ({ uiScenario }) => {
  await servePage(uiScenario.page, '<p>x</p>');
});

Then('emulateMedia switches dark mode, reduced motion and print', async ({ uiScenario }) => {
  const { page } = uiScenario;
  const matches = (query: string) => page.evaluate((q) => matchMedia(q).matches, query);
  await emulation.emulateMedia(page, { colorScheme: 'dark', reducedMotion: 'reduce' });
  expect(await matches('(prefers-color-scheme: dark)')).toBe(true);
  expect(await matches('(prefers-reduced-motion: reduce)')).toBe(true);
  await emulation.emulateMedia(page, { colorScheme: 'light', media: 'print' });
  expect(await matches('(prefers-color-scheme: dark)')).toBe(false);
  expect(await matches('print')).toBe(true);
});

Then('geolocation and its permission can be set, cleared and granted', async ({ sampleApp, uiScenario }) => {
  const { page } = uiScenario;
  const context = page.context();
  void sampleApp;
  await emulation.setGeolocation(context, 51.5, -0.12);
  const position = await page.evaluate(
    () => new Promise<[number, number]>((resolve, reject) => navigator.geolocation.getCurrentPosition((p) => resolve([p.coords.latitude, p.coords.longitude]), reject)),
  );
  expect(position).toEqual([51.5, -0.12]);
  const state = (name: string) => page.evaluate(async (n) => (await navigator.permissions.query({ name: n as PermissionName })).state, name);
  expect(await state('geolocation')).toBe('granted');
  await emulation.clearPermissions(context);
  expect(await state('geolocation')).toBe('prompt');
  await emulation.grantPermissions(context, ['geolocation'], page.url());
  expect(await state('geolocation')).toBe('granted');
});

Then('newPageWith fixes locale, timezone and device at context creation', async ({ sampleApp, browser }) => {
  const session = await emulation.newPageWith(browser, { locale: 'de-DE', timezoneId: 'Asia/Tokyo' });
  await actions.goto(session.page, sampleApp.url);
  expect(await session.page.evaluate(() => navigator.language)).toBe('de-DE');
  expect(await session.page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe('Asia/Tokyo');
  await session.close();
  const phone = await emulation.newPageWith(browser, { device: 'iPhone 15' });
  await actions.goto(phone.page, sampleApp.url);
  expect(await phone.page.evaluate(() => screen.width)).toBe(393);
  expect(await phone.page.evaluate(() => 'ontouchstart' in window)).toBe(true);
  await phone.close();
});

Then('an unknown device name lists examples', () => {
  expect(() => emulation.deviceSettings('Nokia 3310')).toThrow(/Unknown device "Nokia 3310". Examples:/);
  expect(emulation.deviceSettings('Pixel 7').isMobile).toBe(true);
});

Given('the clock page is served with the clock installed at the start of February 2024', async ({ uiScenario }) => {
  await clock.installClock(uiScenario.page, new Date('2024-02-02T08:00:00Z'));
  await servePage(uiScenario.page, CLOCK_PAGE);
});

Then('fastForward runs past the five-minute session timeout', async ({ uiScenario }) => {
  const { page } = uiScenario;
  await assertions.toHaveText(page.locator('#logout'), '');
  await clock.fastForward(page, '05:01');
  await assertions.toHaveText(page.locator('#logout'), 'logged out');
});

Then('runClockFor fires every timer on the way, pauseClockAt freezes and resumeClock restarts', async ({ uiScenario }) => {
  const { page } = uiScenario;
  await clock.runClockFor(page, 3000);
  await assertions.toHaveText(page.locator('#ticks'), '3');
  await clock.pauseClockAt(page, new Date('2024-02-02T09:00:00Z'));
  await assertions.toHaveText(page.locator('#now'), '2024-02-02T09:00:00.000Z');
  await clock.resumeClock(page);
  await expect(page.locator('#ticks')).not.toHaveText('3');
});

// Negative attachment check for the pageAs nested scenarios: nested.ts asserts an attachment IS present;
// "kept nothing" is asserted here from the same exported harness state.
Then('the nested test {string} has no attachment starting with {string}', ({}, title: string, prefix: string) => {
  const result = nestedResult(title);
  const found = result.attachments.filter((name) => name.startsWith(prefix));
  if (found.length > 0) throw new Error(`Expected the nested test "${title}" to have no attachment starting with "${prefix}", but it had: ${result.attachments.join(', ')}`);
});
