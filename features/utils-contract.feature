@ui @regression
Feature: The utils contract
  Converted from tests/utilsMethods.spec.ts (1 test). A thin import check, not a re-test of utils:
  the pieces this package builds on must resolve from the installed utils package and still behave
  as its code expects, so a broken or mismatched install fails here with a clear name.

  Scenario: the logger, config reader, placeholders and Playwright config factory resolve
    Then the utils logger, env loader, placeholders and Playwright config factory resolve
