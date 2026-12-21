@ui @regression
Feature: Visual comparison and performance
  Converted from tests/visualAndPerformance.spec.ts (10 tests). Internal steps
  (features/steps/internal-visual.ts) call src/visual, src/performance and src/assertions directly.
  Solid colours only: no text in the screenshot scenarios, so the baselines are identical everywhere.

  Background:
    Given the swatches page is served at 400 by 300

  Scenario: an element matches its baseline
    Then the red element matches its screenshot baseline

  Scenario: the page matches its baseline; a masked element may change between runs
    Then the page matches its screenshot baseline with the clock masked

  Scenario: a changed page does NOT match: the failure is a failure
    Then a changed element does not match its own baseline

  Scenario: toMatchAriaSnapshot checks structure and ignores what the template leaves out
    Then toMatchAriaSnapshot checks structure and rejects a wrong template

  Scenario: ariaSnapshot reads the tree back as the YAML a template is written from
    Then ariaSnapshot reads the tree back as YAML

  Scenario: capture saves a screenshot of a page or an element; savePdf prints (Chromium)
    Then capture saves page and element screenshots and savePdf prints on Chromium

  Scenario: stabilizeForScreenshot freezes animations
    Then stabilizeForScreenshot freezes animations

  Scenario: navigationTiming and webVitals read the browser's own measurements
    Given the sample app page is open for performance checks
    Then navigationTiming and webVitals read the browser measurements

  Scenario: expectWithinBudget passes inside the budget and names every metric that is over
    Given the sample app page is open for performance checks
    Then expectWithinBudget passes inside the budget and names every metric that is over

  Scenario: a budget on a metric the browser did not report FAILS instead of passing unchecked
    Then a budget on an unreported metric fails instead of passing unchecked
