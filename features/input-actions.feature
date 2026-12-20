@ui @regression
Feature: Input actions
  Converted from tests/inputActions.spec.ts (11 tests). Internal steps
  (features/steps/internal-actions.ts) call src/actions directly against the old spec's page,
  served with servePage.

  Background:
    Given the form playground page is served

  Scenario: setChecked is idempotent in both directions
    Then setChecked is idempotent in both directions

  Scenario: selectText selects an input's content, so the next typing replaces it
    Then selectText selects the input content so the next typing replaces it

  Scenario: scrollIntoView, scrollPageTo, scrollWheel
    Then scrollIntoView, scrollPageTo and scrollWheel move the page as asked

  Scenario: dispatchEvent fires a DOM event with data; blur fires blur
    Then dispatchEvent fires a DOM event with data and blur fires blur

  Scenario: clickWithModifiers and clickAt
    Then clickWithModifiers and clickAt hit the asked place with the asked keys

  Scenario: canClick is a dry run: true when it could be clicked, false when something covers it - and it clicks nothing
    Then canClick is a dry run that clicks nothing

  Scenario: uploadFromMemory, clearFiles and chooseFiles (a chooser created on demand)
    Then uploadFromMemory, clearFiles and chooseFiles manage the file inputs

  Scenario: typeOnPage and pressOnPage send keys to whatever has focus
    Then typeOnPage and pressOnPage send keys to whatever has focus

  Scenario: dragBy drags a slider thumb with the mouse; moveMouse / moveMouseAway
    Then dragBy drags the slider thumb and the mouse can be moved away

  Scenario: fillForm fills text, selects, multi-selects, checkboxes, radios and textareas by label
    Then fillForm fills text, selects, multi-selects, checkboxes, radios and textareas by label

  Scenario: fillForm names the label it could not find, or found more than once
    Then fillForm names the label it could not find, or found more than once
