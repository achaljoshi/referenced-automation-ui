import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import type { DownloadedFile } from '../../src/actions';
import { servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Direct-call steps for the non-nested parts of features/assertions.feature (the old tests/softAndEventually
// .spec.ts describes 'eventually and pollValue' and 'download reading'): they call src/assertions and src/actions
// in-process, against a page served by tests/support/servePage or the sampleApp server fixture.
const { When, Then } = createBdd(test);

let downloaded: DownloadedFile | undefined;
let downloadDir = '';

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function file(): DownloadedFile {
  if (!downloaded) throw new Error('No download yet: the "I download and read the report" step must come first');
  return downloaded as DownloadedFile;
}

// ---- eventually / pollValue ----

When('I open a page whose rows and total build up over time', async ({ uiScenario }) => {
  await servePage(
    uiScenario.page,
    '<ul id="rows"></ul><span id="total">$0</span><script>let n=0;const t=setInterval(()=>{n++;rows.insertAdjacentHTML("beforeend","<li>r</li>");total.textContent="$"+n*10;if(n==3)clearInterval(t)},150)</script>',
  );
});

Then('eventually the rows and the total agree', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.eventually(async () => {
    expect(await actions.count(page.locator('#rows li'), { timeout: 0 })).toBe(3);
    expect(await actions.getText(page.locator('#total'))).toBe('$30');
  });
});

Then("eventually gives up with the block's last failure", async () => {
  await expect(
    assertions.eventually(
      async () => {
        expect(1, 'the number should be 2').toBe(2);
      },
      { timeout: 600, intervals: [50] },
    ),
  ).rejects.toThrow(/the number should be 2/);
});

Then('pollValue waits for a value to become what is expected and reports a timeout with its message', async () => {
  const started = Date.now();
  await assertions.pollValue(() => (Date.now() - started > 300 ? { state: 'SHIPPED', items: [1, 2] } : { state: 'PENDING', items: [] }), { state: 'SHIPPED', items: [1, 2] }, { intervals: [50] });
  await expect(assertions.pollValue(() => 'PENDING', 'SHIPPED', { timeout: 300, intervals: [50], message: 'order never shipped' })).rejects.toThrow(/order never shipped/);
});

// ---- download reading (a download must come from a real server: Chromium cancels one answered by route.fulfill) ----

When('I open the sample app and add a link to its report download', async ({ sampleApp, uiScenario }) => {
  await uiScenario.page.goto(sampleApp.url);
  await uiScenario.page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a id="d" href="/report" download>Download</a>'));
});

When('I download and read the report into a fresh folder', async ({ uiScenario }) => {
  downloadDir = path.join(os.tmpdir(), `dl-${Date.now()}`);
  downloaded = await actions.downloadAndRead(uiScenario.page, () => actions.click(uiScenario.page.locator('#d')), downloadDir);
});

Then('the downloaded file is named as the server named it and sits in that folder', () => {
  check(file().fileName === 'report.json', `Expected the file name "report.json", got "${file().fileName}"`);
  check(file().path === path.join(downloadDir, 'report.json'), `Expected the file at ${path.join(downloadDir, 'report.json')}, got ${file().path}`);
});

Then('the downloaded file reads as the report text, JSON and bytes', async () => {
  check((await file().text()) === '{"total":3}', `Expected the text {"total":3}, got ${await file().text()}`);
  check(JSON.stringify(await file().json()) === JSON.stringify({ total: 3 }), 'Expected the JSON {total: 3}');
  check((await file().bytes()).length === 11, `Expected 11 bytes, got ${(await file().bytes()).length}`);
});
