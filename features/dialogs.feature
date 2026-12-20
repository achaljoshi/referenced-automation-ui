@ui @dialogs
Feature: Browser dialogs
  A dialog is answered on purpose, and what it asked is part of the check

  Background:
    Given I open the page "/demo/dialogs"

  Scenario: Accepting a confirmation goes ahead with the action
    Given I accept all dialogs
    When I click the button "Confirm"
    Then I saw the confirm dialog "Delete this order?" and it was accepted
    And the status "Result" has the text "deleted"

  Scenario: Dismissing a confirmation is a real answer: the action is not taken
    Given I dismiss all dialogs
    When I click the button "Confirm"
    Then I saw the confirm dialog "Delete this order?" and it was dismissed
    And the status "Result" has the text "kept"

  Scenario: An alert is accepted and the page carries on
    Given I accept all dialogs
    When I click the button "Alert"
    Then I saw the alert dialog "Saved!" and it was accepted
    And the status "Result" has the text "after alert"

  # ---- Category E gaps from tests/dialogs.spec.ts (line-by-line check in docs/BDD_CONVERSION.md) ----
  # The three scenarios above already covered accept-confirm, dismiss-confirm and alert-accept.
  # Everything below was NOT covered by them; internal steps: features/steps/internal-dialogs.ts.

  Scenario: a prompt is answered with text and shows its default
    Given the dialog playground page is served
    Then a prompt is answered with text and shows its default

  Scenario: recordDialogs answers every dialog and records them in order
    Given the dialog playground page is served
    Then recordDialogs answers every dialog and records them in order, and expectMessages checks them

  Scenario: a dialog that was expected but never raised fails with a clear message
    Given the dialog playground page is served
    Then a dialog that was expected but never raised fails with a clear message

  Scenario: a handleDialogDuring that times out leaves other dialog listeners alone: recordDialogs keeps recording
    Given the dialog playground page is served
    Then a timed-out handleDialogDuring leaves the recorder listener alone and recording keeps working

  Scenario: handleDialogDuring and recordDialogs can be active together: the first answer stands, nothing fails
    Given the dialog playground page is served
    Then when recorder and handleDialogDuring are both active the first-registered answer stands

  Scenario: a failed action removes its own listener, so it does not answer a later dialog
    Given the dialog playground page is served
    Then a failed action removes its own dialog listener

  Scenario: an action that fails after the dialog wait gave up does not become an unhandled rejection
    Given the dialog playground page is served
    Then an action that fails after the dialog wait gave up produces no unhandled rejection
