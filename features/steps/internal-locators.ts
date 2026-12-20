import * as path from 'node:path';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import * as locators from '../../src/locators';
import * as assertions from '../../src/assertions';
import { expectNoAccessibilityViolations } from '../../src/accessibility/axeHelper';
import { servePage } from '../../tests/support/servePage';
import { test } from './fixtures';

// Internal steps for features/accessibility.feature, features/locators.feature and the locator-assertion
// scenarios appended to features/assertions.feature: they call src/locators, src/assertions and
// src/accessibility directly, against the same pages the old specs (tests/accessibility.spec.ts,
// tests/advancedLocators.spec.ts, tests/locatorsAndAssertions.spec.ts) used.
const { Given, When, Then } = createBdd(test);
const { role } = locators;

const fixtureUrl = `file://${path.join(__dirname, '..', '..', 'tests', 'support', 'fixture.html')}`;

const PRODUCTS_PAGE = `
<ul id="products">
  <li class="p" data-sku="a"><h3>Product 1</h3><button>Add to cart</button></li>
  <li class="p" data-sku="b"><h3>Product 2</h3><button>Add to cart</button><span class="badge">Out of stock</span></li>
  <li class="p hidden-item" style="display:none"><h3>Product 3</h3></li>
</ul>
<button title="Subscribe">Subscribe now</button>
<button>Other</button>
<div id="cookie">Cookies?</div>
<table id="orders">
  <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
  <tbody>
    <tr><td>Ada</td><td>ada@example.com</td><td>Admin</td></tr>
    <tr><td>Grace</td><td>grace@example.com</td><td>User</td></tr>
  </tbody>
</table>
<iframe id="outer" srcdoc="<iframe id='inner' srcdoc='<button>Deep</button>'></iframe><p>outer text</p>" name="outerFrame"></iframe>
`;

async function loginOnFixture(page: import('@playwright/test').Page): Promise<void> {
  await role.textbox(page, 'Username').fill('ada');
  await locators.byLabel(page, 'Password').fill('secret');
  await role.button(page, 'Log in').click();
}

// ---- accessibility negative control (tests/accessibility.spec.ts) ----

Given('the page shows a deliberately inaccessible image with no alt text', async ({ uiScenario }) => {
  await uiScenario.page.setContent('<img src="data:," />');
});

Then('the accessibility check rejects with a message matching {string}', async ({ uiScenario }, pattern: string) => {
  await expect(expectNoAccessibilityViolations(uiScenario.page)).rejects.toThrow(new RegExp(pattern));
});

// ---- advanced locators (tests/advancedLocators.spec.ts) ----

Given('the products, orders and nested-frame page is served', async ({ uiScenario }) => {
  await servePage(uiScenario.page, PRODUCTS_PAGE);
});

Then('byCss and byXpath find the products', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toHaveCount(locators.byCss(page, '#products > li'), 3);
  await assertions.toHaveCount(locators.byXpath(page, '//ul[@id="products"]/li'), 3);
  await assertions.toHaveText(locators.byCss(page, '[data-sku=b] h3'), 'Product 2');
});

Then('filterBy narrows the items by text, contents and visibility', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const items = role.listitem(page);
  await assertions.toHaveCount(locators.filterBy(items, { hasText: 'Product 2' }), 1);
  await assertions.toHaveCount(locators.filterBy(items, { hasNotText: 'Out of stock' }), 1);
  await assertions.toHaveCount(locators.filterBy(items, { has: role.heading(page, 'Product 1') }), 1);
  await assertions.toHaveCount(locators.filterBy(items, { hasNot: locators.byCss(page, '.badge') }), 1);
  await assertions.toHaveCount(locators.filterBy(locators.byCss(page, 'li.p'), { visible: true }), 2);
  await assertions.toHaveCount(locators.filterBy(locators.byCss(page, 'li.p'), { visible: false }), 1);
});

Then('either, both, within, nth and all compose locators', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const banner = locators.either(locators.byCss(page, '#cookie'), locators.byCss(page, '#login'));
  await assertions.toBeVisible(banner);
  await assertions.toHaveText(locators.both(role.button(page), locators.byTitle(page, 'Subscribe')), 'Subscribe now');
  const addButtons = locators.within(role.button(page, 'Add to cart'), role.listitem(page));
  await assertions.toHaveCount(addButtons, 2);
  await assertions.toHaveText(locators.nth(role.listitem(page), 1).locator('h3'), 'Product 2');
  const all = await locators.all(role.listitem(page));
  expect(all).toHaveLength(2);
});

Then('frameChain reaches the deeply nested button and frameBy names the frames when it cannot find one', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const deep = locators.frameChain(page, ['#outer', '#inner']);
  await assertions.toBeVisible(role.button(deep, 'Deep'));
  expect(() => locators.frameChain(page, [])).toThrow(/at least one selector/);
  const frame = locators.frameBy(page, 'outerFrame');
  expect(frame.name()).toBe('outerFrame');
  expect(() => locators.frameBy(page, 'nope')).toThrow(/No frame matches "nope"/);
});

Then('the table helpers read the row, the cells and the whole table', async ({ uiScenario }) => {
  const page = uiScenario.page;
  const table = role.table(page);
  const row = locators.rowWithText(table, 'Grace');
  const email = await locators.cellInRow(table, row, 'email');
  await assertions.toHaveText(email, 'grace@example.com');
  await assertions.toHaveText(await locators.cellInRow(table, row, /^ro/i), 'User');
  await expect(locators.cellInRow(table, row, 'Salary')).rejects.toThrow(/No column "Salary" in the table. Columns: Name, Email, Role/);
  expect(await locators.readTable(table)).toEqual([
    { Name: 'Ada', Email: 'ada@example.com', Role: 'Admin' },
    { Name: 'Grace', Email: 'grace@example.com', Role: 'User' },
  ]);
});

// ---- role / getBy* locators + locator assertions (tests/locatorsAndAssertions.spec.ts) ----

Given('the fixture page is open from its file URL', async ({ uiScenario }) => {
  await uiScenario.page.goto(fixtureUrl);
});

When('I log in on the fixture page', async ({ uiScenario }) => {
  await loginOnFixture(uiScenario.page);
});

Then('the role shorthands locate the login elements by role and accessible name', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toBeVisible(role.heading(page, 'Login', { level: 1 }));
  await assertions.toBeVisible(role.button(page, 'Log in'));
  await assertions.toBeVisible(role.button(page, /log in/i));
  await assertions.toBeVisible(role.button(page, 'Log in', { exact: true }));
  await assertions.toHaveCount(role.button(page, 'nonexistent button', { exact: true }), 0);
});

Then('the dashboard controls are located and driven after login', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toBeVisible(role.heading(page, 'Dashboard'));
  await assertions.toBeHidden(role.heading(page, 'Login'));
  const subscribe = role.checkbox(page, 'Subscribe');
  await assertions.toBeVisible(subscribe);
  await assertions.not.toBeChecked(subscribe);
  await subscribe.check();
  await assertions.toBeChecked(subscribe);
  const country = role.combobox(page, 'Country');
  await country.selectOption('uk');
  await assertions.toHaveValue(country, 'uk');
  await assertions.toBeVisible(role.link(page, 'Download report'));
  await assertions.toBeVisible(role.link(page, 'Open new tab'));
});

Then('the dynamically added list items are counted and read', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await role.button(page, 'Load items').click();
  const items = role.listitem(page);
  await assertions.toHaveCount(items, 3);
  await assertions.toHaveText(items, ['Item 1', 'Item 2', 'Item 3']);
});

Then('byText, byPlaceholder, byLabel, byTestId and byRole find the same login elements', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toBeVisible(locators.byText(page, 'Login'));
  await assertions.toBeVisible(locators.byPlaceholder(page, 'Username'));
  await assertions.toBeVisible(locators.byLabel(page, 'Password'));
  await assertions.toBeVisible(locators.byTestId(page, 'login-button'));
  await assertions.toBeVisible(locators.byRole(page, 'button', { name: 'Log in' }));
});

Then('the login button carries the expected id, attribute, role and accessible name', async ({ uiScenario }) => {
  const loginButton = role.button(uiScenario.page, 'Log in');
  await assertions.toHaveId(loginButton, 'login-button');
  await assertions.toHaveAttribute(loginButton, 'data-testid', 'login-button');
  await assertions.toHaveAttribute(loginButton, 'id');
  await assertions.toHaveRole(loginButton, 'button');
  await assertions.toHaveAccessibleName(loginButton, 'Log in');
});

Then('the page title and URL assertions hold, including the negated title', async ({ uiScenario }) => {
  const page = uiScenario.page;
  await assertions.toHaveTitle(page, 'Framework Demo Fixture');
  await assertions.toHaveURL(page, /fixture\.html$/);
  await assertions.not.toHaveTitle(page, 'Some Other Title');
});

Then('a genuine locator failure is reported as a readable assertion error', async ({ uiScenario }) => {
  await expect(assertions.toBeVisible(role.heading(uiScenario.page, 'A heading that does not exist'), { timeout: 500 })).rejects.toThrow(/toBeVisible/);
});
