@ui @regression
Feature: The BDD "I should (not) see" steps
  The Gherkin steps are plain functions registered with a Given/When/Then of the BDD tool, so they are tested the
  way a BDD runner runs them: through their registration, on a real page, in a nested run (a failing step has to be
  observed as a failed test). Converted from tests/bddSteps.spec.ts via the nested-run harness
  (features/steps/nested.ts); the nested spec below is the old spec's SPEC, unchanged.

  Background:
    Given a new nested run
    And the nested run config fragment is "expect: { timeout: 1500 },"
    And a nested spec "bdd.spec.js":
      """
      const { test, expect, registerUiSteps } = require(__FRAMEWORK__);
      const steps = {};
      const register = (pattern, fn) => { steps[pattern] = fn; };
      registerUiSteps({ Given: register, When: register, Then: register });
      const PAGE = `<p style="display:none">Saved</p><p>Saved</p><p>Other</p>`;
      const run = (pattern, { uiScenario, vars }, ...args) => steps[pattern]({ uiScenario, vars }, ...args);

      test('should see: passes when a later match is visible although the first is hidden', async ({ page, vars, uiScenario }) => {
        await page.setContent(PAGE);
        await run('I should see {string}', { uiScenario, vars }, 'Saved');
      });

      test('should not see: FAILS while any match is visible, even if the first match is hidden', async ({ page, vars, uiScenario }) => {
        await page.setContent(PAGE);
        await run('I should not see {string}', { uiScenario, vars }, 'Saved');
      });

      test('should not see: passes when no match is visible', async ({ page, vars, uiScenario }) => {
        await page.setContent('<p style="display:none">Saved</p><p>Other</p>');
        await run('I should not see {string}', { uiScenario, vars }, 'Saved');
      });

      test('should not see: passes once the text disappears (it waits, like every assertion)', async ({ page, vars, uiScenario }) => {
        await page.setContent('<p id="x">Saved</p><script>setTimeout(() => x.remove(), 300)</script>');
        await run('I should not see {string}', { uiScenario, vars }, 'Saved');
      });

      test('should see: fails when no match is visible', async ({ page, vars, uiScenario }) => {
        await page.setContent('<p style="display:none">Saved</p>');
        await run('I should see {string}', { uiScenario, vars }, 'Saved');
      });
      """

  Scenario: "I should see" accepts a visible match that is not the first in the DOM
    When I run the nested specs
    Then the nested test "should see: passes when a later match is visible although the first is hidden" passed

  Scenario: "I should not see" fails while any match is visible - the old .first() passed on a hidden first match
    When I run the nested specs
    Then the nested test "should not see: FAILS while any match is visible, even if the first match is hidden" failed
    And the nested test "should not see: FAILS while any match is visible, even if the first match is hidden" errors match "toHaveCount|Expected: 0|count"

  Scenario: "I should not see" passes when nothing is visible, and waits for text to go
    When I run the nested specs
    Then the nested test "should not see: passes when no match is visible" passed
    And the nested test "should not see: passes once the text disappears (it waits, like every assertion)" passed

  Scenario: "I should see" fails when nothing is visible
    When I run the nested specs
    Then the nested test "should see: fails when no match is visible" failed
