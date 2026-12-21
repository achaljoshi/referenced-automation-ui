@ui @regression
Feature: Locators
  Converted from tests/advancedLocators.spec.ts (5 tests) and tests/locatorsAndAssertions.spec.ts
  (the role/getBy* describes; its assertion describes are scenarios in features/assertions.feature).
  Internal steps (features/steps/internal-locators.ts) call src/locators and src/assertions directly.

  Background:
    Given the products, orders and nested-frame page is served

  Scenario: byCss and byXpath
    Then byCss and byXpath find the products

  Scenario: filterBy: hasText, hasNotText, has, hasNot, visible
    Then filterBy narrows the items by text, contents and visibility

  Scenario: either / both / within / nth / all
    Then either, both, within, nth and all compose locators

  Scenario: frameChain reaches an iframe inside an iframe; frameBy finds a Frame object and names the frames when it cannot
    Then frameChain reaches the deeply nested button and frameBy names the frames when it cannot find one

  Scenario: tables: rowWithText, cellInRow, readTable
    Then the table helpers read the row, the cells and the whole table

  @smoke
  Scenario: role shorthands locate real elements by ARIA role and accessible name
    Given the fixture page is open from its file URL
    Then the role shorthands locate the login elements by role and accessible name

  @smoke
  Scenario: role.textbox/checkbox/combobox/link locate real interactive elements after login
    Given the fixture page is open from its file URL
    When I log in on the fixture page
    Then the dashboard controls are located and driven after login

  @smoke
  Scenario: role.listitem locates dynamically-added items and toHaveCount/toHaveText confirm them
    Given the fixture page is open from its file URL
    When I log in on the fixture page
    Then the dynamically added list items are counted and read

  @smoke
  Scenario: each getBy* locator finds the same real elements the role shorthands do
    Given the fixture page is open from its file URL
    Then byText, byPlaceholder, byLabel, byTestId and byRole find the same login elements
