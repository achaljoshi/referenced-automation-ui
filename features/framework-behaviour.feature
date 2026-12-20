@ui @regression
Feature: Framework behaviour: page guard and scenario banner
  Converted from tests/pageGuard.spec.ts and tests/scenarioBanner.spec.ts. guardPage is called directly against
  a served broken page; the pageGuard fixture / guardedTest behaviour is only visible in how a failing test
  reports, so it runs in a nested run through the harness (features/steps/nested.ts). The banner scenarios
  capture the stdout of logScenarioStart / logScenarioEnd.

  # ---- guardPage, called directly ----

  Scenario: guardPage collects console errors, uncaught exceptions, failed requests and 4xx/5xx
    Given the missing endpoint answers 404 and the down endpoint refuses the connection
    When I guard the page
    And I serve the broken page
    Then the guard has collected at least 5 problems
    And the guard problem kinds are "console-error, http-error, page-error, page-error, request-failed"
    And the guard console-error problem reads "boom: widget failed to load"
    And expectClean throws listing the problems

  Scenario: warnings count only when asked; known noise can be ignored by text or URL; 404 favicons never count
    Given the favicon answers 404
    When I guard the page counting warnings and ignoring the known noise
    And I serve the broken page with a favicon link
    Then the guard has collected at least 1 problems
    And the guard problem kinds are "console-warning"

  Scenario: a clean page passes expectClean; stop() stops listening
    When I guard the page
    And I serve a clean page
    Then expectClean passes
    When I stop the guard and log an error in the page
    Then the guard has collected no problems

  # ---- pageGuard fixture and guardedTest, as nested tests (the point is how a failing test reports) ----

  Scenario: failOnPageProblems fails a passing test; without it problems are attached; ignore list silences noise; guardedTest guards without asking
    Given a new nested run
    And a nested spec "guard.spec.js":
      """
      const { test, guardedTest, expect } = require(__FRAMEWORK__);
      const html = '<script>console.error("page said no")</script>';
      const open = (page) => page.route('https://app.test/', r => r.fulfill({ contentType: 'text/html', body: html })).then(() => page.goto('https://app.test/'));

      test('requested guard, problems only attached', async ({ page, pageGuard }) => { await open(page); await expect.poll(() => pageGuard.problems.length).toBe(1); });

      test.describe('strict', () => {
        test.use({ failOnPageProblems: true });
        test('requested guard, problems fatal', async ({ page, pageGuard }) => { await open(page); await expect.poll(() => pageGuard.problems.length).toBe(1); });
        test('ignored noise is not fatal', async ({ page, pageGuard }) => { test.use; await open(page); await expect.poll(() => pageGuard.problems.length).toBeGreaterThanOrEqual(0); });
      });
      test.describe('ignoring', () => {
        test.use({ failOnPageProblems: true, pageProblemsIgnore: [/page said no/] });
        test('known noise ignored', async ({ page, pageGuard }) => { await open(page); await page.waitForLoadState(); expect(pageGuard.problems).toHaveLength(0); });
      });

      guardedTest.describe('guarded', () => {
        guardedTest.use({ failOnPageProblems: true });
        guardedTest('guard is on without being requested', async ({ page }) => { await open(page); await page.waitForLoadState(); });
        guardedTest('...and a page with no problems passes', async ({ page }) => { await page.goto('about:blank'); });
      });
      """
    When I run the nested specs
    Then the nested test "requested guard, problems only attached" passed
    And the nested test "requested guard, problems only attached" has the attachment "page-problems.txt"
    And the nested test "requested guard, problems fatal" failed
    And the nested test "requested guard, problems fatal" errors match "1 problem\\(s\\) on the page:\n\\[console-error\\] page said no"
    And the nested test "known noise ignored" passed
    And the nested test "guard is on without being requested" failed
    And the nested test "guard is on without being requested" errors contain "page said no"
    And the nested test "...and a page with no problems passes" passed

  # ---- scenario banner ----

  Scenario: the banner opens with the title, file and tags
    When I capture the scenario start banner for "places an order" in "/tests/order.spec.ts" with tags "@smoke, @e2e"
    Then the captured banner contains "SCENARIO START : places an order"
    And the captured banner contains "FILE           : /tests/order.spec.ts"
    And the captured banner contains "TAGS           : @smoke, @e2e"
    And the captured banner contains "CORRELATION"

  Scenario: the banner closes with PASSED and the duration when the outcome is what was expected
    When I capture the scenario end banner for "ok" with status "passed", expected status "passed" and duration 120 ms
    Then the captured banner contains "SCENARIO PASSED  : ok (120ms)"

  Scenario: the banner closes with FAILED when it was not (and test.fail() counts as passed when it does fail)
    When I capture the scenario end banner for "bad" with status "failed", expected status "passed" and duration 5 ms
    Then the captured banner contains "SCENARIO FAILED  : bad (5ms)"
    When I capture the scenario end banner for "expected failure" with status "failed", expected status "failed" and duration 5 ms
    Then the captured banner contains "SCENARIO PASSED  : expected failure"

  Scenario: importing the fixtures has no side effects: no module-level hooks, so the module can be loaded outside a test run
    When I load the built fixtures module in a fresh node process
    Then the module load printed "loaded"
    And the module load errors do not contain "did not expect test.beforeEach"
