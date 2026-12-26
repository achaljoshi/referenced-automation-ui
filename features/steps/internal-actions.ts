import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as actions from '../../src/actions';
import * as assertions from '../../src/assertions';
import * as locators from '../../src/locators';
import { servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Internal steps for features/input-actions.feature (tests/inputActions.spec.ts) and
// features/waiting.feature (tests/noWaits.spec.ts): they call src/actions / src/assertions directly,
// against the same pages the old specs served. Timing bounds from the old specs are measured and
// asserted inside the steps, unchanged.
const { Given, Then } = createBdd(test);
const { role } = locators;

const FORM_PAGE = `
<label>First name <input id="first" value="Ada Lovelace"></label>
<label>Country <select id="country"><option value="uk">United Kingdom</option><option value="us">United States</option></select></label>
<label>Interests <select id="interests" multiple><option>Maths</option><option>Poetry</option><option>Engines</option></select></label>
<label>Subscribe <input type="checkbox" id="sub"></label>
<label>Plan <input type="radio" name="plan" id="pro"></label>
<label>Notes <textarea id="notes"></textarea></label>
<input id="file" type="file" multiple>
<button id="chooser" onclick="const i=document.createElement('input');i.type='file';i.onchange=()=>{document.getElementById('chosen').textContent=[...i.files].map(f=>f.name).join(',')};i.click()">Choose</button>
<span id="chosen"></span>
<button id="b" onclick="document.getElementById('log').textContent += ' click:'+[event.ctrlKey?'ctrl':'',event.shiftKey?'shift':''].join('')+':'+Math.round(event.offsetX)+','+Math.round(event.offsetY)">Press</button>
<div id="box" style="width:200px;height:100px;background:#ccc" onclick="document.getElementById('log').textContent += ' box:'+event.offsetX+','+event.offsetY"></div>
<button id="covered" onclick="document.getElementById('log').textContent+=' covered'">Covered</button>
<div id="overlay" style="position:fixed;top:0;left:0;width:100%;height:100%;display:none;background:rgba(0,0,0,.1)"></div>
<input id="blurry" onblur="document.getElementById('log').textContent+=' blurred'">
<div id="ev" onfoo="1"></div>
<div id="slider" style="position:relative;width:200px;height:20px;background:#eee"><div id="thumb" style="position:absolute;left:0;top:0;width:20px;height:20px;background:#333"></div></div>
<div id="tall" style="height:3000px"></div><div id="bottom">bottom</div>
<span id="log"></span>
<script>
  const t=document.getElementById('thumb'), s=document.getElementById('slider'); let drag=false;
  t.addEventListener('mousedown',()=>drag=true); window.addEventListener('mouseup',()=>drag=false);
  window.addEventListener('mousemove',e=>{ if(drag){ t.style.left=Math.max(0,Math.min(180,e.clientX-s.getBoundingClientRect().left-10))+'px'; }});
  document.getElementById('ev').addEventListener('foo',e=>document.getElementById('log').textContent+=' foo'+(e.bubbles?':bubbles':''));
  window.__keys=[]; window.addEventListener('keydown',e=>window.__keys.push(e.key));
</script>
`;

const LATE_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Late page</title></head>
<body>
  <label for="name">Name</label>
  <input id="name" disabled />
  <button id="go" disabled>Submit</button>
  <label><input type="checkbox" id="agree" /> Agree</label>
  <p id="status" role="status"></p>
  <ul id="results"></ul>
  <script>
    setTimeout(() => { document.getElementById('name').disabled = false; }, 600);
    setTimeout(() => { document.getElementById('go').disabled = false; }, 700);
    setTimeout(() => { document.getElementById('agree').checked = true; }, 500);
    setTimeout(() => {
      const list = document.getElementById('results');
      ['alpha', 'beta', 'gamma'].forEach((t) => { const li = document.createElement('li'); li.textContent = t; list.appendChild(li); });
    }, 800);
    setTimeout(() => { document.getElementById('status').textContent = 'Saved'; }, 900);
    document.getElementById('go').addEventListener('click', () => {
      setTimeout(() => { document.getElementById('status').textContent = 'Submitted ' + document.getElementById('name').value; }, 400);
    });
  </script>
</body></html>`;

// ---- input actions ----

Given('the form playground page is served', async ({ uiScenario }) => {
  await servePage(uiScenario.page, FORM_PAGE);
});

Then('setChecked is idempotent in both directions', async ({ uiScenario }) => {
  const box = role.checkbox(uiScenario.page, 'Subscribe');
  await actions.setChecked(box, true);
  await actions.setChecked(box, true);
  await assertions.toBeChecked(box);
  await actions.setChecked(box, false);
  await assertions.not.toBeChecked(box);
});

Then('selectText selects the input content so the next typing replaces it', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const input = locators.byLabel(page, 'First name');
  await actions.selectText(input);
  await actions.pressOnPage(page, 'Delete');
  await assertions.toHaveValue(input, '');
});

Then('scrollIntoView, scrollPageTo and scrollWheel move the page as asked', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.scrollPageTo(page, 'bottom');
  await assertions.toBeInViewport(page.locator('#bottom'));
  await actions.scrollPageTo(page, 'top');
  await expect(page.locator('#bottom')).not.toBeInViewport();
  await actions.scrollIntoView(page.locator('#bottom'));
  await assertions.toBeInViewport(page.locator('#bottom'));
  await actions.scrollPageTo(page, 'top');
  await actions.scrollWheel(page, 0, 800);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

Then('dispatchEvent fires a DOM event with data and blur fires blur', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.dispatchEvent(page.locator('#ev'), 'foo', { bubbles: true });
  await assertions.toContainText(page.locator('#log'), 'foo:bubbles');
  await actions.focus(page.locator('#blurry'));
  await actions.blur(page.locator('#blurry'));
  await assertions.toContainText(page.locator('#log'), 'blurred');
});

Then('clickWithModifiers and clickAt hit the asked place with the asked keys', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.clickWithModifiers(page.locator('#b'), ['Shift']);
  await assertions.toContainText(page.locator('#log'), 'click:shift');
  await actions.clickAt(page.locator('#box'), { x: 30, y: 40 });
  await assertions.toContainText(page.locator('#log'), 'box:30,40');
});

Then('canClick is a dry run that clicks nothing', async ({ uiScenario }) => {
  const page = uiScenario.page;
  expect(await actions.canClick(page.locator('#covered'))).toBe(true);
  await page.evaluate(() => (document.getElementById('overlay')!.style.display = 'block'));
  expect(await actions.canClick(page.locator('#covered'))).toBe(false);
  await assertions.not.toContainText(page.locator('#log'), 'covered');
});

Then('uploadFromMemory, clearFiles and chooseFiles manage the file inputs', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const input = page.locator('#file');
  await actions.uploadFromMemory(input, { name: 'notes.txt', mimeType: 'text/plain', content: 'hello' });
  expect(await input.evaluate((el: HTMLInputElement) => Array.from(el.files ?? []).map((f) => f.name))).toEqual(['notes.txt']);
  await actions.clearFiles(input);
  expect(await input.evaluate((el: HTMLInputElement) => el.files?.length)).toBe(0);
  const file = path.join(os.tmpdir(), `chooser-${Date.now()}.txt`);
  fs.writeFileSync(file, 'x');
  await actions.chooseFiles(page, () => actions.click(page.locator('#chooser')), file);
  await assertions.toHaveText(page.locator('#chosen'), path.basename(file));
});

Then('typeOnPage and pressOnPage send keys to whatever has focus', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.focus(page.locator('#blurry'));
  await actions.typeOnPage(page, 'abc');
  await actions.pressOnPage(page, 'Shift+Tab');
  await assertions.toHaveValue(page.locator('#blurry'), 'abc');
  expect(await page.evaluate(() => (window as unknown as { __keys: string[] }).__keys.slice(0, 3))).toEqual(['a', 'b', 'c']);
});

Then('dragBy drags the slider thumb and the mouse can be moved away', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.dragBy(page.locator('#thumb'), 100, 0);
  const left = await page.locator('#thumb').evaluate((el) => parseFloat((el as HTMLElement).style.left));
  expect(left).toBeGreaterThan(60);
  await actions.moveMouse(page, 5, 5);
  await actions.moveMouseAway(page);
});

Then('fillForm fills text, selects, multi-selects, checkboxes, radios and textareas by label', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.fillForm(page, {
    'First name': 'Grace',
    Country: 'United States',
    Interests: ['Maths', 'Engines'],
    Subscribe: true,
    Plan: true,
    Notes: 'long text',
  });
  await assertions.toHaveValue(page.locator('#first'), 'Grace');
  await assertions.toHaveValue(page.locator('#country'), 'us');
  await assertions.toHaveValues(page.locator('#interests'), ['Maths', 'Engines']);
  await assertions.toBeChecked(page.locator('#sub'));
  await assertions.toBeChecked(page.locator('#pro'));
  await assertions.toHaveValue(page.locator('#notes'), 'long text');
});

Then('fillForm names the label it could not find, or found more than once', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await expect(actions.fillForm(page, { Nonexistent: 'x' })).rejects.toThrow(/no control labelled "Nonexistent"/);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<label>Dup <input></label><label>Dup <input></label>'));
  await expect(actions.fillForm(page, { Dup: 'x' })).rejects.toThrow(/2 controls are labelled "Dup"/);
});

// ---- no waits (auto-wait semantics) ----

Given('the late-rendering page is open', async ({ uiScenario }) => {
  await uiScenario.page.setContent(LATE_PAGE);
});

Then('actions wait for the element to be ready with no explicit wait', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await actions.fill(locators.byLabel(page, 'Name'), 'Ada');
  await actions.click(role.button(page, 'Submit'));
  await assertions.toHaveText(role.status(page), 'Submitted Ada');
});

Then('state reads wait for the state to arrive and then answer the real values', async ({ uiScenario }) => {
  const page = uiScenario.page;
  expect(await actions.isEnabled(role.button(page, 'Submit'))).toBe(true);
  expect(await actions.isChecked(role.checkbox(page, 'Agree'))).toBe(true);
  expect(await actions.count(role.listitem(page))).toBe(3);
  expect(await actions.allText(role.listitem(page))).toEqual(['alpha', 'beta', 'gamma']);
});

Then('a state read that is already true answers immediately', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toBeVisible(role.status(page));
  const startedAt = Date.now();
  expect(await actions.isVisible(role.status(page))).toBe(true);
  expect(Date.now() - startedAt).toBeLessThan(500);
});

Then('an element that never appears answers false after the given timeout, not an unbounded wait', async ({ uiScenario }) => {
  const startedAt = Date.now();
  expect(await actions.isVisible(uiScenario.page.getByText('this never renders'), { timeout: 300 })).toBe(false);
  const elapsed = Date.now() - startedAt;
  expect(elapsed).toBeGreaterThanOrEqual(250);
  expect(elapsed).toBeLessThan(2_000);
});

Then('a zero timeout is an instant snapshot that does not wait', async ({ uiScenario }) => {
  // The old spec set the content and read in one test body; the read must land before the page's
  // 500 ms tick, so this step serves the page itself instead of relying on the Background's timing.
  await uiScenario.page.setContent(LATE_PAGE);
  const startedAt = Date.now();
  expect(await actions.isChecked(role.checkbox(uiScenario.page, 'Agree'), { timeout: 0 })).toBe(false);
  expect(Date.now() - startedAt).toBeLessThan(400);
});

Then('count and allText return empty results for something that never appears, within the given timeout', async ({ uiScenario }) => {
  expect(await actions.count(uiScenario.page.locator('.nothing'), { timeout: 200 })).toBe(0);
  expect(await actions.allText(uiScenario.page.locator('.nothing'), { timeout: 200 })).toEqual([]);
});

Then('a locator matching several elements throws strict mode instead of answering false or zero', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.setContent('<b>one</b><b>two</b>');
  await expect(actions.isVisible(page.locator('b'), { timeout: 300 })).rejects.toThrow(/strict mode violation/);
  await expect(actions.isEnabled(page.locator('b'), { timeout: 300 })).rejects.toThrow(/strict mode violation/);
  await expect(actions.isChecked(page.locator('b'), { timeout: 300 })).rejects.toThrow(/strict mode violation/);
});

Then('a closed page throws instead of answering false', async ({ uiScenario }) => {
  const page = await uiScenario.page.context().newPage();
  await page.setContent('<b>one</b>');
  await page.close();
  await expect(actions.isVisible(page.locator('b'), { timeout: 300 })).rejects.toThrow(/toBeVisible/);
  await expect(actions.count(page.locator('b'), { timeout: 300 })).rejects.toThrow(/toBeAttached/);
  await expect(actions.allText(page.locator('b'), { timeout: 300 })).rejects.toThrow(/toBeAttached/);
});

Then('an invalid selector throws instead of answering false', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.setContent('<b>one</b>');
  await expect(actions.isVisible(page.locator('css=['), { timeout: 300 })).rejects.toThrow(/selector/i);
});

Then('absent is asserted web-first while a snapshot passes too early', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await page.setContent('<p id="banner">error</p><script>setTimeout(() => document.getElementById("banner").remove(), 400)</script>');
  expect(await actions.isVisible(page.locator('#banner'), { timeout: 0 })).toBe(true);
  await assertions.not.toBeVisible(page.locator('#banner'));
  await assertions.toBeHidden(page.locator('#banner'));
});
