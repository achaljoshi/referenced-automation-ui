@ui @regression
Feature: Codegen converter
  ui-codegen-to-playwright turning Playwright codegen recordings into Gherkin features, and the
  behaviour of its command line. The BDD replacement for the old tests/codegenConverter.spec.ts:
  every scenario asserts on the generated FEATURE the way the old tests asserted on the generated
  spec. Where the old spec asserted TypeScript layout that Gherkin does not have (the CONSTANTS /
  LOCATORS objects in the spec, imports, test.use), the scenario asserts the feature equivalent -
  the same values, in the scenarios - and the difference is named in the scenario.

  # ---- locators (4 tests in the old spec) ----

  Scenario: getByRole becomes a role step: name, exact, other options, regex names, no name
    Given the recorded test body:
      """
        await page.getByRole('button', { name: 'Save' }).click();
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await page.getByRole('heading', { name: /orders \d+/i, level: 1 }).click();
        await page.getByRole('checkbox', { checked: true }).click();
        await page.getByRole('listitem').click();
        await page.getByRole('menuitem', { name: `Item ${n}` }).click();
      """
    When I convert the recording
    Then the generated feature contains "When I click the button \"Save\""
    And the generated feature contains "# await actions.click(role.button(page, 'Save', { exact: true }));"
    And the generated feature contains "# await actions.click(role.heading(page, /orders \\d+/i, { level: 1 }));"
    And the generated feature contains "# await actions.click(role.checkbox(page, undefined, { checked: true }));"
    And the generated feature contains "When I click an element with the role \"listitem\""
    And the generated feature contains "# await actions.click(role.menuitem(page, `Item ${n}`));"
    And the conversion reports 4 TODOs

  Scenario: An unknown or computed role is kept as a marked comment; a nonsense role still names the role
    Given the recorded test body:
      """
        await page.getByRole(roleName, { name: 'x' }).click();
        await page.getByRole('nonsense').click();
      """
    When I convert the recording
    Then the generated feature contains "# await actions.click(locators.byRole(page, roleName, { name: 'x' }));"
    And the generated feature contains "When I click an element with the role \"nonsense\""

  Scenario: getByText / Label / Placeholder / AltText / Title / TestId
    Given the recorded test body:
      """
        await page.getByText('Welcome').click();
        await page.getByText('Exact', { exact: true }).click();
        await page.getByLabel('Password').click();
        await page.getByPlaceholder('Search').click();
        await page.getByAltText('Logo').click();
        await page.getByTitle('Close').click();
        await page.getByTestId('save').click();
      """
    When I convert the recording
    Then the generated feature contains "When I click on \"Welcome\""
    And the generated feature contains "# await actions.click(locators.byText(page, 'Exact', { exact: true }));"
    And the generated feature contains "When I click the element found by label \"Password\""
    And the generated feature contains "When I click the element found by placeholder \"Search\""
    And the generated feature contains "When I click the element found by alt \"Logo\""
    And the generated feature contains "When I click the element found by title \"Close\""
    And the generated feature contains "When I click the element found by testid \"save\""

  Scenario: CSS and XPath selectors, first / last / nth / filter / and / or, nested getBy, frames
    Given the recorded test body:
      """
        await page.locator('#save').click();
        await page.locator('//div[@id="x"]').click();
        await page.locator('xpath=//a').click();
        await page.locator('css=.card').click();
        await page.getByRole('row').first().click();
        await page.getByRole('row').last().click();
        await page.getByRole('row').nth(2).click();
        await page.getByRole('listitem').filter({ hasText: 'Product 2' }).getByRole('button', { name: 'Add' }).click();
        await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'P1' }) }).click();
        await page.getByRole('button').and(page.getByTitle('Subscribe')).click();
        await page.getByText('a').or(page.getByText('b')).first().click();
        await page.frameLocator('#f').getByRole('button', { name: 'In frame' }).click();
        await page.locator('iframe[name="x"]').contentFrame().getByText('hi').click();
      """
    When I convert the recording
    Then the generated feature contains "When I click the element found by css \"#save\""
    And the generated feature contains "When I click the element found by xpath \"//a\""
    And the generated feature contains "When I click the element found by css \".card\""
    And the generated feature contains "When I click the first element with the role \"row\""
    And the generated feature contains "# await actions.click(role.row(page).last());"
    And the generated feature contains "# await actions.click(role.row(page).nth(2));"
    And the generated feature contains "# await actions.click(role.button(role.listitem(page).filter({ hasText: 'Product 2' }), 'Add'));"
    And the generated feature contains "# await actions.click(role.listitem(page).filter({ has: role.heading(page, 'P1') }));"
    And the generated feature contains "# await actions.click(role.button(page).and(locators.byTitle(page, 'Subscribe')));"
    And the generated feature contains "# await actions.click(locators.byText(page, 'a').or(locators.byText(page, 'b')).first());"
    And the generated feature contains "When I click the button \"In frame\" inside the frame matching \"#f\""
    And the generated feature contains "When I click on \"hi\" inside the frame matching \"iframe[name=\\\"x\\\"]\""

  # ---- actions (4 tests in the old spec) ----

  Scenario: Every locator action maps to its step, or is kept as a marked comment
    Given the recorded test body:
      """
        await page.locator('#e').click({ button: 'right' });
        await page.locator('#e').click({ modifiers: ['Shift'] });
        await page.locator('#e').dblclick();
        await page.locator('#e').fill('text');
        await page.locator('#e').pressSequentially('abc');
        await page.locator('#e').press('Enter');
        await page.locator('#e').check();
        await page.locator('#e').uncheck();
        await page.locator('#e').setChecked(true);
        await page.locator('#e').selectOption({ label: 'UK' });
        await page.locator('#e').hover();
        await page.locator('#e').clear();
        await page.locator('#e').focus();
        await page.locator('#e').blur();
        await page.locator('#e').tap();
        await page.locator('#e').selectText();
        await page.locator('#e').scrollIntoViewIfNeeded();
        await page.locator('#e').dispatchEvent('click');
        await page.locator('#e').setInputFiles('a.txt');
        await page.locator('#e').setInputFiles(['a.txt', 'b.txt']);
        await page.locator('#e').setInputFiles([]);
        await page.locator('#e').dragTo(page.locator('#t'));
      """
    When I convert the recording
    Then the generated feature contains "When I right-click the element found by css \"#e\""
    And the generated feature contains "# await actions.click(locators.byCss(page, '#e'), { modifiers: ['Shift'] });"
    And the generated feature contains "When I double-click the element found by css \"#e\""
    And the generated feature contains "When I fill in the element found by css \"#e\" with \"text\""
    And the generated feature contains "When I fill in the element found by css \"#e\" with \"abc\""
    And the generated feature contains "# await actions.pressKey(locators.byCss(page, '#e'), 'Enter');"
    And the generated feature contains "When I check the element found by css \"#e\""
    And the generated feature contains "When I uncheck the element found by css \"#e\""
    And the generated feature contains "When I select the option \"UK\" from the element found by css \"#e\""
    And the generated feature contains "When I hover over the element found by css \"#e\""
    And the generated feature contains "When I clear the element found by css \"#e\""
    And the generated feature contains "# await actions.focus(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.blur(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.tap(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.selectText(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.scrollIntoView(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.dispatchEvent(locators.byCss(page, '#e'), 'click');"
    And the generated feature contains "When I upload the file \"a.txt\" to the element found by css \"#e\""
    And the generated feature contains "# await actions.uploadFile(locators.byCss(page, '#e'), ['a.txt', 'b.txt']);"
    And the generated feature contains "# await actions.clearFiles(locators.byCss(page, '#e'));"
    And the generated feature contains "# await actions.dragAndDrop(locators.byCss(page, '#e'), locators.byCss(page, '#t'));"
    And the conversion reports 11 TODOs

  Scenario: Page-level calls: navigation, load state, URL waits, viewport, keyboard, mouse
    Given the recorded test body:
      """
        await page.goto('https://app.test/orders?id=7');
        await page.reload();
        await page.goBack();
        await page.goForward();
        await page.waitForLoadState('domcontentloaded');
        await page.waitForURL('**/done');
        await page.setViewportSize({ width: 800, height: 600 });
        await page.keyboard.press('Escape');
        await page.keyboard.type('hello');
        await page.mouse.wheel(0, 300);
        await page.mouse.move(10, 20);
        await page.bringToFront();
      """
    When I convert the recording
    Then the generated feature contains "Given I open the page \"/orders?id=7\""
    And the generated feature contains "When I reload the page"
    And the generated feature contains "When I go back in the browser"
    And the generated feature contains "# TODO(converter): actions.goForward() on the page has no step equivalent"
    And the generated feature contains "# waitForLoadState('domcontentloaded') is not a step"
    And the generated feature contains "Then the URL contains \"/done\""
    And the generated feature contains "Given the viewport is 800 by 600"
    And the generated feature contains "When I press the key \"Escape\""
    And the generated feature contains "When I type \"hello\" into the page"
    And the generated feature contains "# await actions.scrollWheel(page, 0, 300);"
    And the generated feature contains "# await actions.moveMouse(page, 10, 20);"
    And the generated feature contains "# (the recording brought that page to the front; it already is)"

  Scenario: Fixed waits are removed - and said so; networkidle too; pause and close are dropped
    Given the recorded test body:
      """
        await page.waitForTimeout(3000);
        await page.waitForLoadState('networkidle');
        await page.pause();
        await page.close();
      """
    When I convert the recording
    Then the generated feature does not match "waitForTimeout\\(3000\\)\\s*;"
    And the generated feature contains "# removed: page.waitForTimeout(3000)"
    And the generated feature contains "# removed: waitForLoadState(networkidle)"
    And the generated feature contains "# removed: page.pause()"
    And the conversion warnings match "waitForTimeout\\(3000\\) was removed: a fixed wait is a guess"
    And the conversion warnings match "networkidle.*never settles"
    And the conversion warnings match "page.pause\\(\\) was removed"

  Scenario: goto: paths are kept (host from BASE_URL)
    Given the recorded test body:
      """
        await page.goto('https://app.test/a?b=1#h');
      """
    When I convert the recording
    Then the generated feature contains "Given I open the page \"/a?b=1#h\""
    Given the recorded test body:
      """
        await page.goto('https://app.test');
      """
    When I convert the recording
    Then the generated feature contains "Given I open the page \"/\""

  Scenario: goto: --keep-host keeps the host
    Given the recorded test body:
      """
        await page.goto('https://app.test/a');
      """
    When I convert the recording keeping the host
    Then the generated feature contains "Given I open the page \"https://app.test/a\""

  Scenario: goto: several origins are flagged
    Given the recorded test body:
      """
        await page.goto('https://one.test/a');
        await page.goto('https://two.test/b');
      """
    When I convert the recording
    Then the origins are "https://one.test, https://two.test"
    And the conversion warnings match "2 different origins"

  Scenario: goto: a dynamic URL or goto options have no step equivalent
    Given the recorded test body:
      """
        await page.goto(url);
      """
    When I convert the recording
    Then the conversion reports 1 TODOs
    Given the recorded test body:
      """
        await page.goto('https://app.test/a', { waitUntil: 'commit' });
      """
    When I convert the recording
    Then the conversion reports 1 TODOs

  # ---- assertions (1 test in the old spec) ----

  Scenario: Positive, negated, page-level and options assertions map to steps; unsupported ones are kept as marked comments
    Given the recorded test body:
      """
        await expect(page.getByText('x')).toBeVisible();
        await expect(page.getByText('x')).toBeVisible({ timeout: 2000 });
        await expect(page.getByText('x')).not.toBeVisible();
        await expect(page.getByRole('textbox')).toHaveValue('v');
        await expect(page.getByRole('listitem')).toHaveCount(3);
        await expect(page.getByRole('link')).toHaveAttribute('href', /x/);
        await expect(page.getByText('x')).not.toContainText('y');
        await expect(page).toHaveURL(/done/);
        await expect(page).toHaveTitle('T');
        await expect(page.getByRole('main')).toMatchAriaSnapshot(`- heading "A"`);
        await expect(page.getByText('x')).not.toHaveJSProperty('a', 1);
        await expect(page.getByText('x'), 'custom message').toBeVisible();
      """
    When I convert the recording
    Then the generated feature contains "Then I should see \"x\""
    And the generated feature contains "# (the recorded assertion options { timeout: 2000 } are not part of the step)"
    And the generated feature contains "Then I should not see \"x\""
    And the generated feature contains "# await assertions.toHaveValue(role.textbox(page), 'v');"
    And the generated feature contains "Then I should see 3 elements with the role \"listitem\""
    And the generated feature contains "# await assertions.toHaveAttribute(role.link(page), 'href', /x/);"
    And the generated feature contains "# await assertions.not.toContainText(locators.byText(page, 'x'), 'y');"
    And the generated feature contains "Then the URL contains \"done\""
    And the generated feature contains "Then the page title is \"T\""
    And the generated feature contains "# await assertions.toMatchAriaSnapshot(role.main(page), `- heading \"A\"`);"
    And the generated feature contains "# TODO(converter): not.toHaveJSProperty has no framework wrapper for this target"
    And the generated feature contains "# TODO(converter): toBeVisible has no framework wrapper for this target"
    And the conversion reports 6 TODOs

  # ---- popups, downloads, dialogs, file choosers, responses (7 tests in the old spec) ----

  Scenario: A popup: the promise/click/await trio becomes a tab switch, and the popup is a page afterwards
    Given the recorded test body:
      """
        const page1Promise = page.waitForEvent('popup');
        await page.getByRole('link', { name: 'Open' }).click();
        const page1 = await page1Promise;
        await page1.getByRole('button', { name: 'Accept' }).click();
        await expect(page1.getByText('Welcome')).toBeVisible();
        await page.getByText('Back home').click();
      """
    When I convert the recording
    Then the generated feature contains "When I click the link \"Open\" and switch to the new tab"
    And the generated feature contains "When I click the button \"Accept\""
    And the generated feature contains "Then I should see \"Welcome\""
    And the generated feature contains "When I switch back to the first tab"
    And the generated feature contains "When I click on \"Back home\""

  Scenario: A download becomes a download step; a response / request wait is kept as a marked comment around its steps
    Given the recorded test body:
      """
        const downloadPromise = page.waitForEvent('download');
        await page.getByText('Export').click();
        const download = await downloadPromise;
        console.log(download.suggestedFilename());
        const responsePromise = page.waitForResponse('**/api/orders');
        await page.getByText('Load').click();
        const response = await responsePromise;
        console.log(response.status());
        const requestPromise = page.waitForRequest(/api\/save/);
        await page.getByText('Save').click();
        const request = await requestPromise;
        console.log(request.url());
      """
    When I convert the recording
    Then the generated feature contains "When I download the file by clicking on \"Export\""
    And the generated feature contains "# TODO(converter): a call the converter does not model"
    And the generated feature contains "the recording waited for a response matching '**/api/orders' around the steps above"
    And the generated feature contains "the recording waited for a request matching /api\\/save/ around the steps above"

  Scenario: A popup, download or response the recording never uses afterwards is not bound to a variable
    Given the recorded test body:
      """
        const page1Promise = page.waitForEvent('popup');
        await page.getByText('Open').click();
        const page1 = await page1Promise;
        const downloadPromise = page.waitForEvent('download');
        await page.getByText('Export').click();
        const download = await downloadPromise;
        const responsePromise = page.waitForResponse('**/api/x');
        await page.getByText('Load').click();
        const response = await responsePromise;
      """
    When I convert the recording
    Then the generated feature contains "When I click on \"Open\""
    And the generated feature does not contain "switch to the new tab"
    And the generated feature contains "When I download the file by clicking on \"Export\""
    And the generated feature contains "the recording waited for a response matching '**/api/x' around the steps above"

  Scenario: Dialogs: dismiss, accept, accept with text wrap the click that raises them
    Given the recorded test body:
      """
        page.once('dialog', dialog => {
          console.log(`Dialog message: ${dialog.message()}`);
          dialog.dismiss().catch(() => {});
        });
        await page.getByRole('button', { name: 'Delete' }).click();
        page.once('dialog', dialog => dialog.accept());
        await page.getByRole('button', { name: 'Confirm' }).click();
        page.once('dialog', dialog => dialog.accept('Ada'));
        await page.getByRole('button', { name: 'Rename' }).click();
      """
    When I convert the recording
    Then the generated feature contains "Given I dismiss all dialogs"
    And the generated feature contains "When I click the button \"Delete\""
    And the generated feature contains "Given I accept all dialogs" exactly 2 times
    And the generated feature contains "When I click the button \"Confirm\""
    And the generated feature contains "When I click the button \"Rename\""
    And the generated feature contains "the prompt was answered with 'Ada' - the accept-all step cannot type an answer"

  Scenario: A file chooser is answered with the files the recording chose - kept as a marked comment
    Given the recorded test body:
      """
        const fileChooserPromise = page.waitForEvent('filechooser');
        await page.getByText('Browse').click();
        const fileChooser = await fileChooserPromise;
        await fileChooser.setFiles('data/a.csv');
      """
    When I convert the recording
    Then the generated feature contains "When I click on \"Browse\""
    And the generated feature contains "the file chooser opened by the steps above was answered with data/a.csv"
    And the generated feature does not contain "setFiles"

  Scenario: A new tab of the context (the library recording style) uses a tab switch
    Given the recorded test body with fixtures "page, context":
      """
        const pagePromise = context.waitForEvent('page');
        await page.getByText('Open').click();
        const newPage = await pagePromise;
        await newPage.getByText('x').click();
      """
    When I convert the recording
    Then the generated feature contains "When I click on \"Open\" and switch to the new tab"
    And the generated feature contains "When I click on \"x\""

  Scenario: A wait that is never awaited is said so in the warnings
    Given the recorded test body:
      """
        const p = page.waitForEvent('popup');
        await page.getByText('x').click();
      """
    When I convert the recording
    Then the conversion warnings match "never awaited"

  Scenario: A wait with no wrapper is kept as a marked comment
    Given the recorded test body:
      """
        const workerPromise = page.waitForEvent('worker');
        await page.getByText('x').click();
        const worker = await workerPromise;
      """
    When I convert the recording
    Then the conversion reports at least 1 TODOs
    And the generated feature contains "# TODO(converter): no framework wrapper for this wait"
    And the generated feature contains "page.waitForEvent('worker')"

  # ---- secrets, parameters and the rest of the file (7 tests in the old spec) ----

  Scenario: Anything typed into a password / token / secret field is read from the environment - the value never appears
    Given the recorded test body:
      """
        await page.getByLabel('Password').fill('hunter2');
        await page.getByRole('textbox', { name: 'API token' }).fill('tok-123');
        await page.getByPlaceholder('Enter PIN').fill('4321');
        await page.getByLabel('Username').fill('ada');
      """
    When I convert the recording
    Then the generated feature does not match "hunter2|tok-123|4321"
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""
    And the generated feature contains "When I fill in \"API token\" with \"{{env:UI_API_TOKEN}}\""
    And the generated feature contains "When I fill in the placeholder \"Enter PIN\" with \"{{env:UI_ENTER_PIN}}\""
    And the generated feature contains "When I fill in \"Username\" with \"ada\""
    And the generated feature contains "# Set: UI_API_TOKEN, UI_ENTER_PIN, UI_PASSWORD"
    And the environment variables are "UI_API_TOKEN, UI_ENTER_PIN, UI_PASSWORD"

  Scenario: --param marks more fields by their locator text
    Given the recorded test body:
      """
        await page.getByLabel('Account number').fill('12345678');
        await page.getByLabel('Nickname').fill('mine');
      """
    When I convert the recording with the parameter rule "account" for "ACCOUNT"
    Then the generated feature contains "When I fill in \"Account number\" with \"{{env:ACCOUNT}}\""
    And the generated feature does not contain "12345678"
    And the generated feature contains "When I fill in \"Nickname\" with \"mine\""

  Scenario: test.use, describe-nested tests and several tests are kept - the setup as a header comment, the tests as scenarios
    Given the recording:
      """
      import { test, expect } from '@playwright/test';
      test.use({ viewport: { width: 1280, height: 720 }, locale: 'de-DE' });
      test.describe('group', () => {
        test('first', async ({ page }) => { await page.goto('https://app.test/a'); });
        test('second', async ({ page }) => { await page.goto('https://app.test/b'); });
      });
      test('third', async ({ page }) => { await page.goto('https://app.test/c'); });
      """
    When I convert the recording
    Then the conversion reports 3 scenarios
    And the generated feature contains "# test.use({ viewport: { width: 1280, height: 720 }, locale: 'de-DE' });"
    And the generated feature contains "Scenario: first"
    And the generated feature contains "Scenario: second"
    And the generated feature contains "Scenario: third"

  Scenario: Title defaults to the file name for codegen's "test"; the tag is configurable; imports no longer apply to a feature
    Given the recording:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('/');
      });
      """
    And the recording source is "recordings/checkout-flow.spec.ts"
    When I convert the recording with tag "@smoke", test import "./base" and UI import "./framework"
    Then the generated feature contains "Feature: Checkout flow"
    And the generated feature contains "@smoke"
    And the generated feature contains "Scenario: checkout-flow"
    And the generated feature does not match "import \\{"

  Scenario: The library output ((async () => {...})()) is understood: its browser scaffolding is dropped
    Given the recording:
      """
      const { chromium } = require('playwright');
      (async () => {
        const browser = await chromium.launch({ headless: false });
        const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
        const page = await context.newPage();
        await page.goto('https://app.test/');
        await page.getByRole('button', { name: 'Go' }).click();
        await context.close();
        await browser.close();
      })();
      """
    And the recording source is "lib.js"
    When I convert the recording
    Then the conversion reports 1 scenarios
    And the generated feature contains "Given I open the page \"/\""
    And the generated feature contains "When I click the button \"Go\""
    And the generated feature does not match "chromium|browser\\.|context\\.close|launch"
    And the conversion warnings match "newContext\\(\\.\\.\\.\\) options were not carried over"

  Scenario: Anything the converter does not model is kept as a marked comment, and counted
    Given the recorded test body:
      """
        console.log('hello');
        const title = await page.title();
        await page.evaluate(() => 1);
        await page.locator('#x').boundingBox();
      """
    When I convert the recording
    Then the conversion reports 4 TODOs
    And the generated feature contains "# TODO(converter)" exactly 4 times
    And the generated feature contains "# console.log('hello');"
    And the conversion warnings have 4 entries

  Scenario: No test in the file, or one that is not a recording, is an error that says what is expected
    Given the recording:
      """
      const x = 1;
      """
    When I try to convert the recording
    Then the conversion error matches "No Playwright test found in rec.spec.ts.*npx playwright codegen"

  # ---- page objects and data-driven mode (3 tests in the old spec) ----

  Scenario: --page-objects names every locator once in the page object; the feature uses the same steps either way
    Given the recorded test body:
      """
        await page.goto('https://app.test/');
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('secret');
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByRole('listitem').first().click();
        await page.locator('#fileName').click();
        await page.getByText('Welcome back, Ada Lovelace of London').click();
        await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
      """
    When I convert the recording with page objects named "login"
    Then the generated feature contains "When I fill in \"Username\" with \"ada\""
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""
    And the generated feature does not match "'ada'|env\\.get"
    And the generated feature contains "When I click the button \"Log in\"" exactly 2 times
    And the generated feature contains "When I click the first element with the role \"listitem\""
    And the generated feature contains "When I click the element found by css \"#fileName\""
    And the generated feature contains "When I click on \"Welcome back, Ada Lovelace of London\""
    And the generated feature contains "Then I should see the heading \"Dashboard\""
    And the generated feature does not match "locators|CONSTANTS|LOCATORS"
    And the generated page object is named "LoginPage.ts"
    And the generated page object contains "export interface LoginPage {"
    And the generated page object contains "usernameTextbox: (scope: Page) => role.textbox(scope, 'Username'),"
    And the generated page object contains "logInButton: (scope: Page) => role.button(scope, 'Log in'),"
    And the generated page object contains "logInButton: LOCATORS.logInButton(page),"
    And the generated page object contains "logInButton" exactly 4 times
    And the generated page object contains "export const CONSTANTS = {"
    And the generated page object contains "export const LOCATORS = {"

  Scenario: Page-object members never collide: the same name gets a number, and a popup uses the same member on itself
    Given the recorded test body:
      """
        await page.getByRole('button', { name: 'Save' }).click();
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        const p1Promise = page.waitForEvent('popup');
        await page.getByText('Open').click();
        const p1 = await p1Promise;
        await p1.getByRole('button', { name: 'Save' }).click();
      """
    When I convert the recording with page objects
    Then the generated page object contains "saveButton:"
    And the generated page object contains "saveButton2:"
    And the generated feature contains "When I click on \"Open\" and switch to the new tab"
    And the generated feature contains "When I click the button \"Save\""

  Scenario: --data turns typed literals into Examples columns, one run per row; secrets never reach the feature or the file
    Given the recorded test body:
      """
        await page.goto('https://app.test/');
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('secret');
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByRole('listitem').first().click();
        await page.locator('#fileName').click();
        await page.getByText('Welcome back, Ada Lovelace of London').click();
        await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
      """
    When I convert the recording with data mode named "login"
    Then the generated feature contains "Scenario Outline: login"
    And the generated feature contains "When I fill in \"Username\" with \"<usernameTextbox>\""
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""
    And the generated feature contains "| ada |"
    And the generated data file is named "login.data.csv"
    And the generated data CSV is "usernameTextbox\\nada\\n"
    And the generated data CSV does not contain "secret"
    And the generated data rows are "[{\"usernameTextbox\":\"ada\"}]"

  # ---- the default layout (9 tests in the old spec): in a feature the values live in the scenarios ----

  Scenario: The default layout: every value the recording visited, typed and expected is in the steps, named by what it is
    Given the recorded test body in the default layout:
      """
        await page.goto('https://app.test/orders.html?x=1');
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('hunter2');
        await page.getByLabel('Country').selectOption('uk');
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByRole('button', { name: 'Log in' }).click();
        await page.getByLabel('Upload').setInputFiles('data/a.csv');
        await page.keyboard.type('hello');
        await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'P1' }) }).click();
        await expect(page.getByRole('heading', { name: 'Dashboard' })).toHaveText('Dashboard');
        await expect(page.getByRole('listitem')).toHaveCount(3);
        await expect(page.getByRole('link')).toHaveAttribute('href', /orders/);
        await expect(page.getByText('x')).not.toBeVisible();
        await expect(page).toHaveURL(/done/);
        await expect(page).toHaveTitle('Orders');
        await expect(page.getByRole('main')).toMatchAriaSnapshot(`- heading "A"`);
        await page.getByLabel('Note').fill('');
      """
    When I convert the recording
    Then the generated feature does not contain "const CONSTANTS = {"
    And the generated feature does not contain "const LOCATORS = {"
    And the generated feature contains "Given I open the page \"/orders.html?x=1\""
    And the generated feature contains "When I fill in \"Username\" with \"ada\""
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""
    And the generated feature does not contain "hunter2"
    And the generated feature contains "When I select the option \"uk\" from the field \"Country\""
    And the generated feature contains "When I upload the file \"data/a.csv\" to \"Upload\""
    And the generated feature contains "When I type \"hello\" into the page"
    And the generated feature contains "Then the heading \"Dashboard\" has the text \"Dashboard\""
    And the generated feature contains "Then I should see 3 elements with the role \"listitem\""
    And the generated feature contains "# await assertions.toHaveAttribute(LOCATORS.link(page), 'href', CONSTANTS.expected.linkAttribute);"
    And the generated feature contains "Then I should not see \"x\""
    And the generated feature contains "Then the URL contains \"done\""
    And the generated feature contains "Then the page title is \"Orders\""

  Scenario: Values that are not worth naming stay literal in the step: empty strings and ARIA templates
    Given the recorded test body in the default layout:
      """
        await page.getByLabel('Note').fill('');
        await expect(page.getByRole('main')).toMatchAriaSnapshot(`- heading "A"`);
      """
    When I convert the recording
    Then the generated feature contains "When I fill in \"Note\" with \"\""
    And the generated feature contains "# await assertions.toMatchAriaSnapshot(LOCATORS.main(page), `- heading \"A\"`);"

  Scenario: One element, however often it is used, is one step wording; a second page uses the same wording after a switch
    Given the recorded test body in the default layout:
      """
        await page.getByRole('button', { name: 'Save' }).click();
        const p1Promise = page.waitForEvent('popup');
        await page.getByText('Open').click();
        const p1 = await p1Promise;
        await p1.getByRole('button', { name: 'Save' }).click();
      """
    When I convert the recording
    Then the generated feature contains "When I click the button \"Save\"" exactly 2 times
    And the generated feature contains "When I click on \"Open\" and switch to the new tab"

  Scenario: --inline changes nothing in feature output: values are always in the scenarios
    Given the recorded test body in the default layout:
      """
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('hunter2');
      """
    When I convert the recording
    And I also convert the recording with the opposite layout
    Then the two generated features are identical
    And the generated feature contains "When I fill in \"Username\" with \"ada\""
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""

  Scenario: --data with the default layout: typed values come from the Examples, the rest stays in the steps; secrets are still placeholders
    Given the recorded test body in the default layout:
      """
        await page.goto('https://app.test/orders.html?x=1');
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('hunter2');
        await expect(page.getByRole('listitem')).toHaveCount(3);
      """
    When I convert the recording with data mode named "orders"
    Then the generated feature does not contain "\"ada\""
    And the generated feature contains "When I fill in \"Username\" with \"<usernameTextbox>\""
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""
    And the generated feature contains "Given I open the page \"/orders.html?x=1\""
    And the generated feature contains "Then I should see 3 elements with the role \"listitem\""
    And the generated data CSV does not contain "hunter2"

  Scenario: --page-objects with the default layout: both objects start the page object file (exported), the factory is built from LOCATORS
    Given the recorded test body in the default layout:
      """
        await page.goto('https://app.test/orders.html?x=1');
        await page.getByRole('textbox', { name: 'Username' }).fill('ada');
        await page.getByLabel('Password').fill('hunter2');
      """
    When I convert the recording with page objects named "orders"
    Then the generated page object contains "export const CONSTANTS" before "export const LOCATORS"
    And the generated page object contains "export const LOCATORS" before "export interface OrdersPage"
    And the generated page object contains "const env = loadEnv();"
    And the generated page object contains "usernameTextbox: LOCATORS.usernameTextbox(page),"
    And the generated feature does not match "loadEnv|env\\.get|CONSTANTS|LOCATORS"

  Scenario: Colliding names: two different values for the same field are two steps, the same value repeats the step
    Given the recorded test body in the default layout:
      """
        await page.getByLabel('Name').fill('Ada');
        await page.getByLabel('Name').fill('Grace');
        await page.getByLabel('Name').fill('Ada');
      """
    When I convert the recording
    Then the generated feature contains "When I fill in \"Name\" with \"Ada\"" exactly 2 times
    And the generated feature contains "When I fill in \"Name\" with \"Grace\""

  # ---- committed examples + the drift guard (1 test in the old spec, decision D3) ----

  Scenario: The committed generated features are exactly what the converter produces from recordings/login-flow.spec.ts
    Given the recorded test body:
      """
        await page.goto('https://app.test/');
      """
    Then the committed generated features match what the converter produces from the login-flow recording

  # ---- the command (3 tests in the old spec) ----

  Scenario: The CLI writes the feature, the page object and the data file next to each other, and says what to set
    Given a temporary folder with the recording "checkout.spec.ts":
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('https://app.test/x');
        await page.getByLabel('Password').fill('pw');
        await page.getByRole('button', { name: 'Go' }).click();
      });
      """
    When I run the converter CLI with arguments "checkout.spec.ts --out out --page-objects --data"
    Then the CLI exit code is 0
    And the temporary folder contains the file "out/checkout.feature"
    And the temporary folder contains the file "out/pages/CheckoutPage.ts"
    And the temporary folder contains the file "out/checkout.data.csv"
    And the CLI stderr contains "UI_PASSWORD"
    And the CLI stderr contains "BASE_URL should be https://app.test"
    And the file "out/checkout.feature" in the temporary folder does not contain "\"pw\""

  Scenario: The CLI: --stdout, standard input and a folder of recordings
    When I run the converter CLI with arguments "- --stdout" and standard input:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('https://app.test/x');
        await page.getByLabel('Password').fill('pw');
        await page.getByRole('button', { name: 'Go' }).click();
      });
      """
    Then the CLI exit code is 0
    And the CLI stdout contains "Given I open the page \"/x\""
    When I run the converter CLI with arguments "- --stdout --inline" and standard input:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('https://app.test/x');
        await page.getByLabel('Password').fill('pw');
        await page.getByRole('button', { name: 'Go' }).click();
      });
      """
    Then the CLI stdout contains "Given I open the page \"/x\""
    Given a temporary folder with two copies of the recording:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('https://app.test/x');
        await page.getByLabel('Password').fill('pw');
        await page.getByRole('button', { name: 'Go' }).click();
      });
      """
    When I run the converter CLI with arguments ". --out out"
    Then the CLI exit code is 0
    And the temporary folder contains exactly the files "a.feature, b.feature"

  Scenario: The CLI: --strict fails when something was kept as a comment or removed; usage errors say what is wrong
    When I run the converter CLI with arguments "- --stdout --strict" and standard input:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.waitForTimeout(500);
      });
      """
    Then the CLI exit code is 1
    And the CLI stderr contains "--strict"
    When I run the converter CLI with arguments "- --stdout --strict" and standard input:
      """
      import { test, expect } from '@playwright/test';

      test('test', async ({ page }) => {
        await page.goto('https://app.test/x');
        await page.getByLabel('Password').fill('pw');
        await page.getByRole('button', { name: 'Go' }).click();
      });
      """
    Then the CLI exit code is 0
    When I run the converter CLI with arguments ""
    Then the CLI stderr contains "Give a recording"
    When I run the converter CLI with arguments "x.ts --nope"
    Then the CLI stderr contains "Unknown option --nope"
    When I run the converter CLI with arguments "x.ts --param broken"
    Then the CLI stderr contains "--param needs <regex>=<ENV_VAR>"
    When I run the converter CLI with arguments "/no/such/recording.ts"
    Then the CLI exit code is 1
    When I run the converter CLI with arguments "--help"
    Then the CLI stdout contains "ui-codegen-to-playwright"
    When I run the converter CLI with arguments "- --stdout" and standard input:
      """
      const x = 1;
      """
    Then the CLI stderr contains "No Playwright test found"

  # ---- credentials in every literal sink (10 tests in the old spec, SEC-05) ----

  Scenario: Keyboard typing and key-by-key presses into a password field are one value from the environment
    Given the recorded test body:
      """
        await page.getByLabel('Password').click();
        await page.keyboard.type('hunter2-pw');
        await page.getByLabel('Search').click();
        await page.keyboard.type('plain search text');
      """
    When I convert the recording
    Then the generated feature does not contain "hunter2-pw"
    And the generated feature contains "When I type \"{{env:UI_PASSWORD}}\" into the page"
    And the generated feature contains "When I type \"plain search text\" into the page"
    And the environment variables are "UI_PASSWORD"
    Given the recorded test body:
      """
        await page.getByLabel('Password').click();
        await page.keyboard.press('h');
        await page.keyboard.press('u');
        await page.keyboard.press('n');
        await page.keyboard.press('Shift+T');
        await page.keyboard.press('Enter');
      """
    When I convert the recording
    Then the generated feature contains "When I type \"{{env:UI_PASSWORD}}\" into the page" exactly 1 times
    And the generated feature contains "When I press the key \"Enter\""
    And the generated feature does not match "press the key \"(h|u|n)\""
    Given the recorded test body:
      """
        await page.getByLabel('Password').press('h');
        await page.getByLabel('Password').press('u');
      """
    When I convert the recording
    Then the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\"" exactly 1 times

  Scenario: pressSequentially into a password field reads the environment
    Given the recorded test body:
      """
        await page.getByLabel('Password').pressSequentially('hunter2-pw');
      """
    When I convert the recording
    Then the generated feature does not contain "hunter2-pw"
    And the generated feature contains "When I fill in \"Password\" with \"{{env:UI_PASSWORD}}\""

  Scenario: Cookies, extra headers and credentials in browser options are replaced; harmless values stay
    Given the recorded test body with fixtures "page, context":
      """
        await context.addCookies([{ name: 'session', value: 'sess-cookie-9X', domain: 'app.test', path: '/' }, { name: 'theme', value: 'dark', url: 'https://app.test' }]);
        await context.setExtraHTTPHeaders({ Authorization: 'Bearer-abcdef123456', 'X-Feature': 'on', 'x-api-key': 'jwt-body-secret' });
        await page.route('**/api', (route) => route.continue({ headers: { ...route.request().headers(), Cookie: 'sid=sess-cookie-9X' } }));
      """
    When I convert the recording
    Then the generated feature does not match "sess-cookie-9X|Bearer-abcdef123456|jwt-body-secret"
    And the generated feature contains "value: env.get('UI_COOKIE_SESSION')"
    And the generated feature contains "Authorization: env.get('UI_AUTHORIZATION')"
    And the generated feature contains "'x-api-key': env.get('UI_X_API_KEY')"
    And the generated feature contains "'X-Feature': 'on'"
    And the generated feature contains "value: env.get('UI_COOKIE_THEME')"
    And the environment variables are "UI_AUTHORIZATION, UI_COOKIE, UI_COOKIE_SESSION, UI_COOKIE_THEME, UI_X_API_KEY"
    And the conversion warnings match "cookie \"session\""

  Scenario: Tokens in URLs (goto, expected URL) are read from the environment
    Given the recorded test body:
      """
        await page.goto('https://app.test/cb?lang=en&token=tok-URL-77&next=%2Fhome');
        await expect(page).toHaveURL('https://app.test/done?access_token=tok-URL-77');
        await expect(page).toHaveURL(/done\?api_key=tok-URL-77/);
      """
    When I convert the recording
    Then the generated feature does not contain "tok-URL-77"
    And the generated feature contains "Given I open the page \"/cb?lang=en&token={{env:UI_URL_TOKEN}}&next=%2Fhome\""
    And the generated feature contains "lang=en"
    And the generated feature contains "Then the URL contains \"/done?access_token={{env:UI_URL_ACCESS_TOKEN}}\""
    And the generated feature contains "api_key=[^&#]+"

  Scenario: Credentials in the userinfo part of a URL are not kept
    Given the recorded test body with an assembled password:
      """
        await page.goto('https://ada:__PW__@app.test/admin');
      """
    When I convert the recording
    Then the generated feature does not contain "basic-pass-1"
    And the origins are "https://app.test"
    And the generated feature contains "Given I open the page \"/admin\""
    And the conversion warnings match "credentials in the URL were removed"
    When I convert the recording keeping the host
    Then the generated feature does not contain "basic-pass-1"

  Scenario: Evaluated code and storage writes with an obvious secret are replaced; ordinary evaluate is untouched
    Given the recorded test body:
      """
        await page.evaluate(() => localStorage.setItem('token', 'jwt-body-secret'));
        await page.evaluate("localStorage.setItem('access_token', 'jwt-body-secret')");
        await page.evaluate("document.cookie = 'session=sess-cookie-9X; path=/'");
        await page.evaluate(() => document.title);
        await page.fill('#password', 'hunter2-pw');
        await page.frameLocator('iframe').getByLabel('PIN').fill('pin-1234-xyz');
      """
    When I convert the recording
    Then the generated feature does not match "jwt-body-secret|sess-cookie-9X|hunter2-pw|pin-1234-xyz"
    And the generated feature contains "page.evaluate((secrets) => localStorage.setItem('token', secrets.UI_TOKEN), { UI_TOKEN: env.get('UI_TOKEN') })"
    And the generated feature contains "setItem('access_token', '${env.get('UI_ACCESS_TOKEN')}')"
    And the generated feature contains "document.cookie = 'session=${env.get('UI_COOKIE_SESSION')}; path=/'"
    And the generated feature contains "document.title"
    And the generated feature contains "page.fill('#password', env.get('UI_PASSWORD'))"
    And the generated feature contains "When I fill in \"PIN\" with \"{{env:UI_PIN}}\" inside the frame matching \"iframe\""

  Scenario: Credentials inside browser-side code that cannot be handed in as an argument are masked, never written
    Given the recorded test body:
      """
        await page.evaluate((id) => { sessionStorage.setItem('auth_token', 'jwt-body-secret'); return id; }, 'x');
      """
    When I convert the recording
    Then the generated feature does not contain "jwt-body-secret"
    And the generated feature contains "sessionStorage.setItem('auth_token', '***')"
    And the conversion warnings match "runs in the browser and was masked"

  Scenario: newContext options in a library recording are scrubbed
    Given the recording:
      """
      const { chromium } = require('playwright');
      (async () => {
        const browser = await chromium.launch();
        const context = await browser.newContext({ httpCredentials: { username: 'ada', password: '__PW__' } });
        const page = await context.newPage();
        await context.addCookies([{ name: 'sid', value: 'sess-cookie-9X', url: 'https://app.test' }]);
        await page.goto('https://app.test/');
      })();
      """
    When I convert the recording
    Then the generated feature does not match "basic-pass-1|sess-cookie-9X"

  Scenario: test.use headers / httpCredentials in a recording are scrubbed, in the header comment
    Given the recording:
      """
      import { test } from '@playwright/test';
      test.use({ extraHTTPHeaders: { Authorization: 'Bearer-abcdef123456' }, httpCredentials: { username: 'ada', password: '__PW__' } });
      test('t', async ({ page }) => {
        await page.goto('https://app.test/');
      });
      """
    When I convert the recording
    Then the generated feature does not match "Bearer-abcdef123456|basic-pass-1"
    And the generated feature contains "password: env.get('UI_PASSWORD')"

  Scenario: The expected value of a password field is read from the environment
    Given the recorded test body:
      """
        await expect(page.getByLabel('Password')).toHaveValue('hunter2-pw');
      """
    When I convert the recording
    Then the generated feature does not contain "hunter2-pw"
    And the generated feature contains "Then the field \"Password\" has the value \"{{env:UI_PASSWORD}}\""

  Scenario: Page-object mode: a credential in the test body stays a comment with its own env read; the page object does not import loadEnv for it
    Given the recorded test body in the default layout:
      """
        await page.goto('https://app.test/');
        await context.setExtraHTTPHeaders({ Authorization: 'Bearer-abcdef123456' });
        await page.getByRole('button', { name: 'Go' }).click();
      """
    When I convert the recording with page objects named "Flow"
    Then the generated feature does not contain "Bearer-abcdef123456"
    And the generated feature contains "Authorization: env.get('UI_AUTHORIZATION')"
    And the generated page object does not contain "loadEnv"

  Scenario: The default layout: a URL token becomes a placeholder in the step and no literal remains
    Given the recorded test body in the default layout:
      """
        await page.goto('https://app.test/cb?token=tok-URL-77');
      """
    When I convert the recording
    Then the generated feature does not contain "tok-URL-77"
    And the generated feature contains "Given I open the page \"/cb?token={{env:UI_URL_TOKEN}}\""

  Scenario: The header comment says what is true: recognised secrets are replaced, others may remain
    Given the recorded test body:
      """
        await page.getByLabel('Password').fill('hunter2-pw');
      """
    When I convert the recording
    Then the generated feature does not match "never written"
    And the generated feature matches "Secrets the converter recognised are read from the environment .*review the file"
    And the generated feature contains "# Set: UI_PASSWORD"
    Given the recorded test body:
      """
        await page.getByText('x').click();
      """
    When I convert the recording
    Then the generated feature matches "review the file"

  # ---- annotations are preserved (4 tests in the old spec, SEC-05) ----

  Scenario: skip / fixme / only / fail annotations on the test itself
    Given the recording:
      """
      import { test, expect } from '@playwright/test';

      test.skip('skipped one', async ({ page }) => { await page.goto('https://app.test/a'); });
      test.fixme('broken one', async ({ page }) => { await page.goto('https://app.test/b'); });
      test.only('focused one', async ({ page }) => { await page.goto('https://app.test/c'); });
      test.fail('expected failure', async ({ page }) => { await page.goto('https://app.test/d'); });
      test('plain', async ({ page }) => { await page.goto('https://app.test/e'); });
      """
    When I convert the recording
    Then the generated feature contains "@ui @skip"
    And the generated feature contains "Scenario: skipped one"
    And the generated feature contains "# recorded as test.fixme: tagged @skip, like a skipped test"
    And the generated feature contains "Scenario: broken one"
    And the generated feature contains "# recorded as test.only"
    And the generated feature contains "Scenario: focused one"
    And the generated feature contains "# recorded as test.fail (expected to fail)"
    And the generated feature contains "Scenario: expected failure"
    And the generated feature contains "Scenario: plain"
    And the conversion warnings match "recorded as test.only"

  Scenario: Annotations inherited from the describe reach every test inside; an own annotation wins
    Given the recording:
      """
      import { test, expect } from '@playwright/test';

      test.describe.skip('group', () => {
        test('inside skipped group', async ({ page }) => { await page.goto('https://app.test/a'); });
        test.fixme('fixme in skipped group', async ({ page }) => { await page.goto('https://app.test/b'); });
      });
      test.describe.only('focused group', () => {
        test('inside focused group', async ({ page }) => { await page.goto('https://app.test/c'); });
        test.skip('skip in focused group', async ({ page }) => { await page.goto('https://app.test/d'); });
      });
      test.describe('open group', () => {
        test('inside open group', async ({ page }) => { await page.goto('https://app.test/e'); });
      });
      """
    When I convert the recording
    Then the generated feature contains "Scenario: inside skipped group"
    And the generated feature contains "Scenario: fixme in skipped group"
    And the generated feature contains "Scenario: inside focused group"
    And the generated feature contains "Scenario: skip in focused group"
    And the generated feature contains "Scenario: inside open group"
    And the generated feature contains "@skip" exactly 3 times
    And the generated feature contains "# recorded as test.only" exactly 1 times

  Scenario: A conditional skip is kept, at the top of the feature, as a comment
    Given the recording:
      """
      import { test, expect } from '@playwright/test';

      test.skip(({ browserName }) => browserName === 'webkit', 'not on webkit');
      test.describe('group', () => {
        test.fixme(true, 'known bug');
        test('t', async ({ page }) => { await page.goto('https://app.test/a'); });
      });
      """
    When I convert the recording
    Then the generated feature contains "# test.skip(({ browserName }) => browserName === 'webkit', 'not on webkit');"
    And the generated feature contains "# test.fixme(true, 'known bug');"
    And the generated feature contains "# test.fixme(true, 'known bug');" before "Scenario: t"
    And the conversion warnings match "inside a describe is kept at the top of the file"

  Scenario: Data mode keeps the annotation on the generated scenario outline
    Given the recording:
      """
      import { test, expect } from '@playwright/test';

      test.skip('skipped', async ({ page }) => { await page.getByLabel('Name').fill('Ada'); });
      """
    When I convert the recording with data mode
    Then the generated feature contains "@ui @skip"
    And the generated feature contains "Scenario Outline: skipped"
