@ui @regression
Feature: Evaluate and browser-API mocks
  Converted from tests/tabsAndEvaluate.spec.ts (the evaluate describe, 5 tests; its tabs test is a
  scenario in features/tabs.feature). Internal steps (features/steps/internal-misc.ts) call
  src/evaluate directly against servePage pages, as the old spec did.

  Scenario: evaluate passes values in and returns results; waitForPageFunction returns the moment the condition holds
    Then evaluate passes values in and returns results, and waitForPageFunction returns when the condition holds

  Scenario: addInitScript runs before the page scripts; exposeFunction lets the page call back into the test
    Then addInitScript runs before the page scripts and exposeFunction lets the page call back

  Scenario: mockNavigatorProperty replaces a navigator value before the page reads it
    Then mockNavigatorProperty replaces a navigator value before the page reads it

  Scenario: stubWindowOpen records what the page tried to open and opens nothing
    Then stubWindowOpen records what the page tried to open and opens nothing

  Scenario: mockClipboard: the page copies, the test reads it back - no permissions needed
    Then mockClipboard lets the page copy and the test read it back
