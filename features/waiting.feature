@ui @smoke
Feature: No explicit waits
  Converted from tests/noWaits.spec.ts (10 tests): code written with this framework needs no
  waitForTimeout, no sleeps and no hand-written wait conditions, however late the page renders.
  Internal steps (features/steps/internal-actions.ts) measure and assert the same elapsed bounds
  the old spec asserted.

  Background:
    Given the late-rendering page is open

  Scenario: actions wait for the element to be ready: fill a field that is disabled at first, click a button that is disabled at first
    Then actions wait for the element to be ready with no explicit wait

  Scenario: state reads wait for the state to arrive and then answer true / the real count / the real text
    Then state reads wait for the state to arrive and then answer the real values

  Scenario: a state read that is already true answers immediately - waiting costs nothing when there is nothing to wait for
    Then a state read that is already true answers immediately

  Scenario: an element that never appears answers false after the timeout you give it, not after an unbounded wait
    Then an element that never appears answers false after the given timeout, not an unbounded wait

  Scenario: { timeout: 0 } is the explicit opt-out: an instant snapshot that does not wait
    Then a zero timeout is an instant snapshot that does not wait

  Scenario: count and allText return 0 / [] for something that never appears, within the given timeout
    Then count and allText return empty results for something that never appears, within the given timeout

  Scenario: a locator matching several elements throws (strict mode) instead of answering false / 0
    Then a locator matching several elements throws strict mode instead of answering false or zero

  Scenario: a closed page throws instead of answering false
    Then a closed page throws instead of answering false

  Scenario: an invalid selector throws instead of answering false
    Then an invalid selector throws instead of answering false

  Scenario: "absent" is asserted web-first: assertions.not.* waits for the thing to go, a 1 ms snapshot passes too early
    Then absent is asserted web-first while a snapshot passes too early
