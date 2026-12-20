@ui @regression
Feature: Typed secrets never reach step titles, logs or errors
  SEC-01: a typed password must not reach step titles, the log or an error - and "step titles" means what the
  reporters show, which includes Playwright's own `Fill "<value>"` API step, not only this package's wrapper. So
  these scenarios run real tests in a nested Playwright run with a reporter that records every step, and look at
  everything it saw. Converted from tests/secrets.spec.ts via the nested-run harness (features/steps/nested.ts);
  the secret values are built at run time in features/steps/secret-masking.ts, never written as literals here.

  Background:
    Given a new nested run
    And the nested run config fragment is "use: { actionTimeout: 2000 }, expect: { timeout: 2000 },"
    And the nested secrets spec "secrets.spec.js" with runtime-built secret values:
      """
      const { test, expect, actions, registerUiSteps } = require(__FRAMEWORK__);
      process.env.UI_NESTED_PASSWORD = __FROM_ENV__;
      const PAGE = `
      <label>Username <input id="u"></label>
      <label>Password <input id="p" type="password"></label>
      <label>Recovery answer <input id="answer" type="password" autocomplete="off"></label>
      <label>API token <input id="t"></label>
      <label>Nickname <input id="n"></label>
      <label>Locked password <input id="locked" type="password" disabled></label>
      <label>Display name <input id="d" type="password"></label>
      `;
      test.beforeEach(async ({ page }) => page.setContent(PAGE));
      // Checked inside the page: an `expect(...).toHaveValue(secret)` would put the secret in the test's OWN step, which is not what is being tested.
      const valueIs = (page, selector, value) => page.evaluate(([s, v]) => document.querySelector(s).value === v, [selector, value]);

      test('visible: a normal field keeps its value in the title', async ({ page }) => {
        await actions.fill(page.getByLabel('Username'), __VISIBLE__);
        expect(await valueIs(page, '#u', __VISIBLE__)).toBe(true);
      });

      test('password input: masked, and the value still arrives', async ({ page }) => {
        await actions.fill(page.getByLabel('Password', { exact: true }), __TYPED__);
        expect(await valueIs(page, '#p', __TYPED__)).toBe(true);
      });

      test('label looks secret on a plain text input: masked', async ({ page }) => {
        await actions.fill(page.getByLabel('API token'), __TYPED__);
        expect(await valueIs(page, '#t', __TYPED__)).toBe(true);
      });

      test('secret: true on a plain field', async ({ page }) => {
        await actions.fill(page.getByLabel('Nickname'), __TYPED__, { secret: true });
        expect(await valueIs(page, '#n', __TYPED__)).toBe(true);
      });

      test('secret: false does not guess from the name, but a password input stays masked', async ({ page }) => {
        await actions.fill(page.getByLabel('Recovery answer'), __TYPED__, { secret: false });
        expect(await valueIs(page, '#answer', __TYPED__)).toBe(true);
      });

      test('type: masked, typed key by key, input events fire', async ({ page }) => {
        await page.evaluate(() => { window.__inputs = 0; document.getElementById('p').addEventListener('input', () => window.__inputs++); });
        await actions.type(page.getByLabel('Password', { exact: true }), __TYPED__);
        expect(await valueIs(page, '#p', __TYPED__)).toBe(true);
        expect(await page.evaluate(() => window.__inputs)).toBe(__TYPED_LENGTH__);
      });

      test('typeOnPage into the focused password input: masked', async ({ page }) => {
        await actions.focus(page.locator('#p'));
        await actions.typeOnPage(page, __TYPED__);
        expect(await valueIs(page, '#p', __TYPED__)).toBe(true);
      });

      test('typeOnPage into a normal field is shown', async ({ page }) => {
        await actions.focus(page.locator('#u'));
        await actions.typeOnPage(page, __VISIBLE__);
        expect(await valueIs(page, '#u', __VISIBLE__)).toBe(true);
      });

      test('fillForm: a password field is masked in its error and entered', async ({ page }) => {
        await actions.fillForm(page, { Username: __VISIBLE__, 'Display name': __TYPED__ });
        expect(await valueIs(page, '#d', __TYPED__)).toBe(true);
      });

      test('a failing secret fill: neither the error nor the log repeats the value', async ({ page }) => {
        await actions.fill(page.getByLabel('Locked password'), __TYPED__);
      });

      test('BDD: a value from {{env:...}} is masked even in a plain field', async ({ page, vars, uiScenario }) => {
        const handlers = {};
        const register = (kind) => (pattern, fn) => { handlers[pattern] = fn; };
        registerUiSteps({ Given: register('Given'), When: register('When'), Then: register('Then') });
        await handlers['I fill in {string} with {string}']({ uiScenario, vars }, 'Nickname', '{{env:UI_NESTED_PASSWORD}}');
        expect(await valueIs(page, '#n', __FROM_ENV__)).toBe(true);
        await handlers['I fill in {string} with {string}']({ uiScenario, vars }, 'Username', __VISIBLE__);
      });
      """

  Scenario: a password input is masked in titles, Playwright API steps and the log - and the value still arrives
    When I run the nested specs
    Then the nested test "password input: masked, and the value still arrives" passed and nothing it reported contains the typed secret
    And the nested test "password input: masked, and the value still arrives" shows the mask in its step titles and its log

  Scenario: a normal field is not masked: its value stays in the title, so reports remain useful
    When I run the nested specs
    Then the nested test "visible: a normal field keeps its value in the title" passed
    And the nested test "visible: a normal field keeps its value in the title" shows the plain name in its step titles and its log

  Scenario: every other masked fill variant passes and never leaks the typed secret
    When I run the nested specs
    Then the nested test "label looks secret on a plain text input: masked" passed and nothing it reported contains the typed secret
    And the nested test "secret: true on a plain field" passed and nothing it reported contains the typed secret
    And the nested test "secret: false does not guess from the name, but a password input stays masked" passed and nothing it reported contains the typed secret
    And the nested test "type: masked, typed key by key, input events fire" passed and nothing it reported contains the typed secret
    And the nested test "typeOnPage into the focused password input: masked" passed and nothing it reported contains the typed secret
    And the nested test "fillForm: a password field is masked in its error and entered" passed and nothing it reported contains the typed secret

  Scenario: typeOnPage into a normal field is shown
    When I run the nested specs
    Then the nested test "typeOnPage into a normal field is shown" passed
    And the nested test "typeOnPage into a normal field is shown" step titles show typing the plain name on the page

  Scenario: a failing secret fill reports the failure without the value
    When I run the nested specs
    Then the nested test "a failing secret fill: neither the error nor the log repeats the value" failed and nothing it reported contains the typed secret
    And the nested test "a failing secret fill: neither the error nor the log repeats the value" errors match "toBeEditable|disabled"

  Scenario: BDD: a value that came from {{env:...}} is masked even when the field is plain, other values are not
    When I run the nested specs
    Then the nested test "BDD: a value from {{env:...}} is masked even in a plain field" passed, the env secret is masked and the plain value is not

  Scenario Outline: looksSecret matches names that hold credentials, not words that merely contain "pin" - secret names
    Then the field name "<name>" looks secret

    Examples:
      | name                  |
      | Password              |
      | user_passwd           |
      | API key               |
      | api-key               |
      | apikey                |
      | Access token          |
      | client_secret         |
      | PIN                   |
      | Enter your pin code   |
      | one time otp          |
      | data-testid=login-pin |

  Scenario Outline: looksSecret matches names that hold credentials, not words that merely contain "pin" - plain names
    Then the field name "<name>" does not look secret

    Examples:
      | name            |
      | Username        |
      | Shipping address |
      | Spinner         |
      | Display name    |
      | Passenger count |
