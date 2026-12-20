@ui @regression
Feature: Soft assertions, eventually and download reading
  Converted from tests/softAndEventually.spec.ts. The 'softly' behaviour is only visible in how a FAILING test
  reports, so it runs in a nested run through the harness (features/steps/nested.ts); 'eventually / pollValue'
  and 'download reading' are called directly (features/steps/assertions-internal.ts).

  Scenario: hard assertions stop at the first failure; softly collects every one and the test continues; the scope does not leak
    Given a new nested run
    And the nested environment variable "REACHED_MARKER" points at a file that does not exist yet
    And the nested environment variable "SHOULD_NOT_EXIST" points at a file that does not exist yet
    And a nested spec "soft.spec.js":
      """
      const { test, assertions } = require(__FRAMEWORK__);
      const html = '<h1 id="h">Real title</h1><p id="p">Real paragraph</p><span id="s">Real span</span>';
      const open = (page) => page.route('https://app.test/', r => r.fulfill({ contentType: 'text/html', body: html })).then(() => page.goto('https://app.test/'));
      const opts = { timeout: 300 };

      test('hard stops at the first failure', async ({ page }) => {
        await open(page);
        await assertions.toHaveText(page.locator('#h'), 'Wrong 1', opts);
        await assertions.toHaveText(page.locator('#p'), 'Wrong 2', opts);
      });

      test('softly reports all of them and carries on', async ({ page }) => {
        await open(page);
        await assertions.softly(async () => {
          await assertions.toHaveText(page.locator('#h'), 'Wrong 1', opts);
          await assertions.toHaveText(page.locator('#p'), 'Wrong 2', opts);
          await assertions.toHaveText(page.locator('#s'), 'Real span', opts);
        });
        require('fs').writeFileSync(process.env.REACHED_MARKER, 'reached');
      });

      test('softly returns the block value and a passing block is just a passing test', async ({ page }) => {
        await open(page);
        const value = await assertions.softly(async () => { await assertions.toHaveText(page.locator('#h'), 'Real title'); return 42; });
        if (value !== 42) throw new Error('softly lost the return value');
      });

      test('the soft scope ends with the block: later assertions are hard again', async ({ page }) => {
        await open(page);
        await assertions.softly(async () => { await assertions.toHaveText(page.locator('#h'), 'Real title'); });
        await assertions.toHaveText(page.locator('#h'), 'Wrong after', opts);
        require('fs').writeFileSync(process.env.SHOULD_NOT_EXIST, 'oops');
      });
      """
    When I run the nested specs
    Then the nested test "hard stops at the first failure" failed with 1 error
    And the nested test "softly reports all of them and carries on" failed with 2 errors
    And the nested test "softly reports all of them and carries on" errors match "Wrong 1[\s\S]*Wrong 2"
    And the file for the nested environment variable "REACHED_MARKER" exists
    And the nested test "softly returns the block value and a passing block is just a passing test" passed
    And the nested test "the soft scope ends with the block: later assertions are hard again" failed
    And the file for the nested environment variable "SHOULD_NOT_EXIST" does not exist

  Scenario: eventually retries the whole block until it passes
    When I open a page whose rows and total build up over time
    Then eventually the rows and the total agree

  Scenario: eventually gives up with the block's last failure
    Then eventually gives up with the block's last failure

  Scenario: pollValue waits for a value to become what is expected (deep equality)
    Then pollValue waits for a value to become what is expected and reports a timeout with its message

  Scenario: downloadAndRead saves the file, names it as the server did, and reads it as text, json or bytes
    Given the sample app is running
    When I open the sample app and add a link to its report download
    And I download and read the report into a fresh folder
    Then the downloaded file is named as the server named it and sits in that folder
    And the downloaded file reads as the report text, JSON and bytes

  # ---- locator/page assertions, converted from tests/locatorsAndAssertions.spec.ts ----

  @smoke
  Scenario: locator-level assertions against real DOM state
    Given the fixture page is open from its file URL
    Then the login button carries the expected id, attribute, role and accessible name

  @smoke
  Scenario: page-level assertions against the real page
    Given the fixture page is open from its file URL
    Then the page title and URL assertions hold, including the negated title

  @smoke
  Scenario: a genuine failure is reported with a readable Playwright assertion error
    Given the fixture page is open from its file URL
    Then a genuine locator failure is reported as a readable assertion error
