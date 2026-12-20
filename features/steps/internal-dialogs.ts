import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import * as dialogs from '../../src/dialogs/dialogs';
import { servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Internal steps for the dialog scenarios added to features/dialogs.feature from tests/dialogs.spec.ts
// (Category E gaps — see the line-by-line check table in docs/BDD_CONVERSION.md). They call
// src/dialogs/dialogs and src/actions directly against the old spec's PAGE, served with servePage.
// The three behaviours the feature already covered (accept-confirm, dismiss-confirm, alert-accept on
// the demo page) are NOT duplicated here.
const { Given, Then } = createBdd(test);

const PAGE = `
<button id="alert" onclick="alert('Saved!'); document.getElementById('out').textContent='after alert'">Alert</button>
<button id="confirm" onclick="document.getElementById('out').textContent = confirm('Delete this order?') ? 'deleted' : 'kept'">Confirm</button>
<button id="prompt" onclick="document.getElementById('out').textContent = 'hello ' + prompt('Your name?', 'anon')">Prompt</button>
<button id="none" onclick="document.getElementById('out').textContent='no dialog'">Nothing</button>
<button id="two" onclick="alert('one'); alert('two'); document.getElementById('out').textContent='both'">Two</button>
<span id="out"></span>
`;

/** Playwright's pages are event emitters; the typings do not list `listenerCount`. */
const dialogListeners = (page: Page) => (page as unknown as { listenerCount(event: string): number }).listenerCount('dialog');

Given('the dialog playground page is served', async ({ uiScenario }) => {
  await servePage(uiScenario.page, PAGE);
});

Then('a prompt is answered with text and shows its default', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const dialog = await dialogs.handleDialogDuring(page, () => actions.click(page.locator('#prompt')), { accept: 'Ada' });
  expect(dialog).toMatchObject({ type: 'prompt', message: 'Your name?', defaultValue: 'anon' });
  await assertions.toHaveText(page.locator('#out'), 'hello Ada');
});

Then('recordDialogs answers every dialog and records them in order, and expectMessages checks them', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const recorder = dialogs.recordDialogs(page, 'accept');
  await actions.click(page.locator('#two'));
  await assertions.toHaveText(page.locator('#out'), 'both');
  expect(recorder.messages()).toEqual(['one', 'two']);
  recorder.expectMessages(['one', /^tw/]);
  expect(() => recorder.expectMessages(['one'])).toThrow(/Expected dialogs \["one"\] but saw \["one","two"\]/);
  recorder.stop();
});

Then('a dialog that was expected but never raised fails with a clear message', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await expect(dialogs.handleDialogDuring(page, () => actions.click(page.locator('#none')), 'accept', { timeoutMs: 500 })).rejects.toThrow(/raised no dialog within 500 ms/);
});

Then('a timed-out handleDialogDuring leaves the recorder listener alone and recording keeps working', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const recorder = dialogs.recordDialogs(page, 'accept');
  await expect(dialogs.handleDialogDuring(page, () => actions.click(page.locator('#none')), 'accept', { timeoutMs: 300 })).rejects.toThrow(/no dialog/);
  expect(dialogListeners(page)).toBe(1);
  await actions.click(page.locator('#alert'));
  await assertions.toHaveText(page.locator('#out'), 'after alert');
  expect(recorder.messages()).toEqual(['Saved!']);
  recorder.stop();
});

Then('when recorder and handleDialogDuring are both active the first-registered answer stands', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const recorder = dialogs.recordDialogs(page, 'dismiss');
  const dialog = await dialogs.handleDialogDuring(page, () => actions.click(page.locator('#confirm')), 'accept');
  expect(dialog.message).toBe('Delete this order?');
  expect(recorder.messages()).toEqual(['Delete this order?']);
  await assertions.toHaveText(page.locator('#out'), 'kept');
  expect(dialogListeners(page)).toBe(1);
  recorder.stop();
});

Then('a failed action removes its own dialog listener', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await expect(dialogs.handleDialogDuring(page, () => Promise.reject(new Error('click failed')), 'accept')).rejects.toThrow('click failed');
  expect(dialogListeners(page)).toBe(0);
});

Then('an action that fails after the dialog wait gave up produces no unhandled rejection', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const unhandled: unknown[] = [];
  const record = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', record);
  try {
    const late = () => new Promise<void>((_, reject) => setTimeout(() => reject(new Error('late failure')), 300));
    await expect(dialogs.handleDialogDuring(page, late, 'accept', { timeoutMs: 50 })).rejects.toThrow(/no dialog/);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(unhandled).toEqual([]);
  } finally {
    process.off('unhandledRejection', record);
  }
});
