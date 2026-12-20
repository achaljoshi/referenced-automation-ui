import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { guardPage, type PageGuard } from '../../src/diagnostics/pageGuard';
import { logScenarioEnd, logScenarioStart } from '../../src/fixtures/uiFixtures';
import { APP, servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Direct-call steps for features/framework-behaviour.feature: guardPage against a served broken page, and the
// scenario banner (stdout of logScenarioStart / logScenarioEnd, plus the no-side-effects import check) - the
// old tests/pageGuard.spec.ts direct tests and tests/scenarioBanner.spec.ts. The pageGuard fixture behaviour
// itself is exercised through the nested-run harness in the same feature.
const { Given, When, Then } = createBdd(test);

const root = path.join(__dirname, '..', '..');

const BROKEN = `
<script>
  console.error('boom: widget failed to load');
  console.warn('deprecated call');
  setTimeout(() => { throw new Error('uncaught in timer'); }, 0);
  fetch('/missing');
  fetch('/down');
</script>`;

let guard: PageGuard | undefined;
let captured = '';
let moduleLoad: { stdout: string; stderr: string } | undefined;

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function activeGuard(): PageGuard {
  if (!guard) throw new Error('No page guard yet: a "When I guard the page ..." step must come first');
  return guard;
}

function captureStdout(action: () => void): string {
  const lines: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => (lines.push(String(chunk)), true)) as typeof process.stdout.write;
  try {
    action();
  } finally {
    process.stdout.write = original;
  }
  return lines.join('');
}

// ---- guardPage, called directly ----

Given('the missing endpoint answers 404 and the down endpoint refuses the connection', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.route(`${APP}/missing`, (route) => route.fulfill({ status: 404, body: 'no' }));
  await page.route(`${APP}/down`, (route) => route.abort('connectionrefused'));
});

Given('the favicon answers 404', async ({ uiScenario }) => {
  await uiScenario.page.route(`${APP}/favicon.ico`, (route) => route.fulfill({ status: 404, body: '' }));
});

When('I guard the page', ({ uiScenario }) => {
  guard = guardPage(uiScenario.page);
});

When('I guard the page counting warnings and ignoring the known noise', ({ uiScenario }) => {
  guard = guardPage(uiScenario.page, { warnings: true, httpErrors: false, failedRequests: false, ignore: [/uncaught in timer/, 'boom'] });
});

When('I serve the broken page', async ({ uiScenario }) => {
  await servePage(uiScenario.page, BROKEN);
});

When('I serve the broken page with a favicon link', async ({ uiScenario }) => {
  await servePage(uiScenario.page, `${BROKEN}<link rel="icon" href="/favicon.ico">`);
});

When('I serve a clean page', async ({ uiScenario }) => {
  await servePage(uiScenario.page, '<p>fine</p>');
});

Then('the guard has collected at least {int} problems', async ({}, count: number) => {
  await expect.poll(() => activeGuard().problems.length).toBeGreaterThanOrEqual(count);
});

Then('the guard problem kinds are {string}', ({}, kinds: string) => {
  const actual = activeGuard().problems.map((p) => p.kind).sort();
  check(JSON.stringify(actual) === JSON.stringify(kinds.split(', ')), `Expected the problem kinds ${kinds}, got ${actual.join(', ')}`);
});

Then('the guard console-error problem reads {string}', ({}, text: string) => {
  const problem = activeGuard().problems.find((p) => p.kind === 'console-error');
  check(problem?.text === text, `Expected the console-error problem to read "${text}", got "${problem?.text}"`);
});

Then('expectClean throws listing the problems', () => {
  expect(() => activeGuard().expectClean()).toThrow(/5 problem\(s\) on the page:[\s\S]*\[console-error\] boom[\s\S]*\[page-error\] uncaught in timer/);
});

Then('expectClean passes', () => {
  activeGuard().expectClean();
});

When('I stop the guard and log an error in the page', async ({ uiScenario }) => {
  activeGuard().stop();
  await uiScenario.page.evaluate(() => console.error('after stop'));
});

Then('the guard has collected no problems', () => {
  check(activeGuard().problems.length === 0, `Expected no problems, got ${JSON.stringify(activeGuard().problems)}`);
});

// ---- the scenario banner ----

When('I capture the scenario start banner for {string} in {string} with tags {string}', ({}, title: string, file: string, tags: string) => {
  captured = captureStdout(() => logScenarioStart({ title, file, tags: tags.split(', ') }));
});

When(
  'I capture the scenario end banner for {string} with status {string}, expected status {string} and duration {int} ms',
  ({}, title: string, status: string, expectedStatus: string, duration: number) => {
    captured = captureStdout(() => logScenarioEnd({ title, status, expectedStatus, duration }));
  },
);

Then('the captured banner contains {string}', ({}, text: string) => {
  check(captured.includes(text), `Expected the captured banner to contain "${text}", but it was:\n${captured}`);
});

// ---- importing the fixtures has no side effects ----

When('I load the built fixtures module in a fresh node process', () => {
  const result = spawnSync(process.execPath, ['-e', "require('./dist/fixtures/uiFixtures'); console.log('loaded')"], { encoding: 'utf8', cwd: root });
  moduleLoad = { stdout: result.stdout, stderr: result.stderr };
});

Then('the module load printed {string}', ({}, text: string) => {
  check(moduleLoad !== undefined && moduleLoad.stdout.includes(text), `Expected the module load to print "${text}", got: ${moduleLoad?.stdout}`);
});

Then('the module load errors do not contain {string}', ({}, text: string) => {
  check(moduleLoad !== undefined && !moduleLoad.stderr.includes(text), `Expected the module load errors not to contain "${text}", got: ${moduleLoad?.stderr}`);
});
