import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import * as network from '../../src/network/network';
import { test } from './fixtures';

// Internal steps extending features/network.feature (tests/network.spec.ts). They call src/network
// directly against the sampleApp fixture — a real HTTP server (tests/support/appServer.ts), whose
// state.source the HAR replay scenario flips exactly as the old spec flipped its own server's state.
const { Given, Then } = createBdd(test);

const items = '**/api/items*';

Given('the sample app source is reset to real', async ({ sampleApp }) => {
  sampleApp.state.source = 'real';
});

Then('waitForRequestMatching returns the request the click caused', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  void sampleApp;
  const request = await network.waitForRequestMatching(page, items, () => actions.click(page.locator('#load')));
  expect(request.url()).toContain('page=1');
  expect(request.headers()['x-client']).toBe('test');
});

Then('captureApiCall gives the request, the response and both parsed bodies', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const call = await network.captureApiCall(page, items, () => actions.click(page.locator('#load')));
  expect(call.response.status()).toBe(200);
  expect(call.responseBody).toEqual({ items: ['a', 'b'], source: 'real' });
  expect(call.requestBody).toBeUndefined();
});

Then('mockJson answers once with a delay, then the real server answers', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await network.mockJson(page, items, { items: ['x', 'y', 'z'], source: 'mock' }, { times: 1, delayMs: 300 });
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loading');
  await assertions.toHaveText(page.locator('#status'), 'loaded mock');
  await assertions.toHaveCount(page.locator('#items li'), 3);
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded real');
});

Then('mockJson restricted to another HTTP method leaves GET alone', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await network.mockJson(page, items, { items: [], source: 'post-mock' }, { method: 'POST' });
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded real');
});

Then('modifyJsonResponse edits the real response', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await network.modifyJsonResponse(page, items, (body: { items: string[] }) => ({ ...body, items: [...body.items, 'injected'], source: 'edited' }));
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded edited');
  await assertions.toHaveText(page.locator('#items li'), ['a', 'b', 'injected']);
});

Then('modifyRequest adds a header to the request that goes out, keeping the ones the page set', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  await network.modifyRequest(page, items, { headers: { 'X-Added': 'yes' } });
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded real');
  expect(sampleApp.lastItemsHeaders['x-added']).toBe('yes');
  expect(sampleApp.lastItemsHeaders['x-client']).toBe('test');
});

Then('modifyRequest composes with a mock: the mock sees the edited request', async ({ uiScenario }) => {
  const page = uiScenario.page;
  let seen: Record<string, string> = {};
  await page.route(items, (route) => {
    seen = route.request().headers();
    return route.fulfill({ json: { items: [], source: 'mock' } });
  });
  await network.modifyRequest(page, items, { headers: { 'X-Added': 'yes' } });
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded mock');
  expect(seen['x-added']).toBe('yes');
});

Then('blockResources aborts by type and by URL', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await network.blockResources(page, { types: ['image'], urls: [/\/api\/items/] });
  await actions.goto(page, page.url());
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'failed');
  expect(await page.locator('#pic').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(0);
});

Then('routeFromHar records real traffic and later replays it without the server', async ({ sampleApp, uiScenario, browser }) => {
  const har = path.join(os.tmpdir(), `net-${Date.now()}.har`);
  const recording = await browser.newContext();
  const recordingPage = await recording.newPage();
  await network.routeFromHar(recordingPage, har, { url: items, update: true });
  await actions.goto(recordingPage, sampleApp.url);
  await actions.click(recordingPage.locator('#load'));
  await assertions.toHaveText(recordingPage.locator('#status'), 'loaded real');
  await recording.close();
  expect(fs.existsSync(har)).toBe(true);
  sampleApp.state.source = 'changed-since';
  const replaying = await browser.newContext();
  const replayPage = await replaying.newPage();
  await network.routeFromHar(replayPage, har, { url: items });
  await actions.goto(replayPage, sampleApp.url);
  await actions.click(replayPage.locator('#load'));
  await assertions.toHaveText(replayPage.locator('#status'), 'loaded real');
  await replaying.close();
  void uiScenario;
});

Then('mockWebSocket greets and then answers each message', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await network.mockWebSocket(page, 'wss://ws.test/', (message, send) => send(`echo:${message}`), { greeting: 'hello' });
  const received = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const socket = new WebSocket('wss://ws.test/');
        const got: string[] = [];
        socket.onmessage = (event) => {
          got.push(event.data as string);
          if (got.length === 1) socket.send('ping');
          if (got.length === 2) resolve(got);
        };
      }),
  );
  expect(received).toEqual(['hello', 'echo:ping']);
});

Then('setExtraHeaders adds headers to every request of the context', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  await network.setExtraHeaders(page.context(), { 'X-Feature': 'on' });
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded real');
  expect(sampleApp.lastItemsHeaders['x-feature']).toBe('on');
});

Then('throttleNetwork adds latency to a real request on Chromium and is skipped elsewhere', async ({ uiScenario, browserName }) => {
  if (browserName !== 'chromium') return; // the old spec's test.skip(browserName !== 'chromium', 'uses the DevTools protocol')
  const page = uiScenario.page;
  await network.throttleNetwork(page, { latencyMs: 600, downloadKbps: 500 });
  const started = Date.now();
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'loaded real');
  expect(Date.now() - started).toBeGreaterThanOrEqual(400);
});

Then('trackNetwork records requests, failures and error responses, and names each problem', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  await page.route('**/pic.png', (route) => route.abort('connectionrefused'));
  await page.route(items, (route) => route.fulfill({ status: 500, body: 'boom' }));
  const log = network.trackNetwork(page);
  await actions.goto(page, sampleApp.url);
  await actions.click(page.locator('#load'));
  await assertions.toHaveText(page.locator('#status'), 'error 500');
  await log.waitUntilQuiet({ quietMs: 200 });
  expect(log.inFlight()).toBe(0);
  expect(log.find(items)).toHaveLength(1);
  expect(log.find(/pic\.png/)).toHaveLength(1);
  expect(log.find((url) => url.pathname === '/')).toHaveLength(1);
  expect(log.find(`${sampleApp.url}/pic.png`)).toHaveLength(1);
  expect(log.find('**/pic.png')).toHaveLength(1);
  expect(log.failures.map((f) => new URL(f.url).pathname)).toEqual(['/pic.png']);
  expect(log.errorResponses.map((r) => [new URL(r.url).pathname, r.status])).toEqual([['/api/items', 500]]);
  expect(() => log.expectNoErrors()).toThrow(/2 network problem\(s\):[\s\S]*pic\.png failed[\s\S]*-> 500/);
  expect(() => log.expectNoErrors({ ignore: [/pic\.png/], allowStatuses: [500] })).not.toThrow();
  log.stop();
});

Then('trackNetwork find treats a plain string as the exact URL unless it has a star', async ({ sampleApp, uiScenario }) => {
  const page = uiScenario.page;
  const log = network.trackNetwork(page);
  await actions.goto(page, sampleApp.url);
  await expect.poll(() => log.requests.length).toBeGreaterThan(0);
  expect(log.find('pic.png')).toHaveLength(0);
  expect(log.find(sampleApp.url)).toHaveLength(0);
  expect(log.find(`${sampleApp.url}/`)).toHaveLength(1);
  expect(log.find(`${sampleApp.url}/pic.*`)).toHaveLength(1);
  expect(log.find(/pic/)).toHaveLength(1);
  log.stop();
});

Then('recording warns about the credentials a HAR keeps, and sanitizeHar masks them', async ({ uiScenario }) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'har-')), 'rec.har');
  fs.writeFileSync(
    file,
    JSON.stringify({
      log: {
        entries: [
          {
            request: {
              url: 'https://api.test/login',
              headers: [
                { name: 'Authorization', value: 'Bearer abc.def.ghi' },
                { name: 'Accept', value: 'application/json' },
                { name: 'X-Api-Key', value: 'k-123' },
              ],
              cookies: [{ name: 'sid', value: 'cookie-secret' }],
              postData: { mimeType: 'application/json', text: JSON.stringify({ user: 'ada', password: 'hunter2', nested: { token: 't-1' } }) },
            },
            response: {
              headers: [
                { name: 'Set-Cookie', value: 'sid=cookie-secret' },
                { name: 'Content-Type', value: 'text/plain' },
              ],
              cookies: [{ name: 'sid', value: 'cookie-secret' }],
            },
          },
        ],
      },
    }),
  );
  const masked = network.sanitizeHar(file);
  expect(masked).toBeGreaterThanOrEqual(7);
  const text = fs.readFileSync(file, 'utf8');
  for (const secret of ['abc.def.ghi', 'k-123', 'cookie-secret', 'hunter2', 't-1']) expect(text).not.toContain(secret);
  expect(text).toContain('application/json');
  expect(JSON.parse(JSON.parse(text).log.entries[0].request.postData.text).user).toBe('ada');
  const lines: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => (lines.push(String(chunk)), true)) as typeof process.stdout.write;
  try {
    await network.routeFromHar(uiScenario.page, path.join(path.dirname(file), 'new.har'), { update: true });
  } finally {
    process.stdout.write = original;
  }
  expect(lines.join('')).toMatch(/warn.*Recording real traffic into .*new\.har.*sanitizeHar/);
});
