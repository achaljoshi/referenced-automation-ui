@ui @browser-state
Feature: Browser state
  The browser's window size and clock can be set for a scenario

  Scenario: The tablet breakpoint sets the size of the browser window
    Given I open the page "/"
    And I use the tablet viewport
    Then the browser window is 768 by 1024

  Scenario: A fixed clock makes the date the page shows predictable
    Given the clock is fixed at "2024-02-02T10:00:00Z"
    When I open the page "/demo/clock"
    Then the status "Now" has the text "2024-02-02T10:00:00.000Z"

  # ---- storage, emulation and clock, converted from tests/browserState.spec.ts ----

  Scenario: cookies: add, read one, read all, clear by filter
    Given the sample app page is open for browser state checks
    Then cookies can be added, read one by one and all together, and cleared by filter

  Scenario: localStorage and sessionStorage: set, get, all, clear
    Given the sample app page is open for browser state checks
    Then localStorage and sessionStorage can be set, read, listed and cleared

  Scenario: saveStorageState + pageAs: a second user signed in from a saved state, in its own context
    Given the sample app page is open for browser state checks
    Then a saved storage state signs a second user in through pageAs, in its own context

  Scenario: sessionStorage survives into a new context with saveSessionStorage / restoreSessionStorage
    Given the sample app page is open for browser state checks
    Then sessionStorage survives into a new context via save and restore

  Scenario: emulateMedia: dark mode, reduced motion, print
    Given a plain page is served for media emulation
    Then emulateMedia switches dark mode, reduced motion and print

  Scenario: geolocation and permissions
    Given the sample app page is open for browser state checks
    Then geolocation and its permission can be set, cleared and granted

  Scenario: newPageWith fixes locale, timezone and device at context creation
    Then newPageWith fixes locale, timezone and device at context creation

  Scenario: an unknown device lists examples
    Then an unknown device name lists examples

  Scenario: install + fastForward: a five-minute session timeout without waiting five minutes
    Given the clock page is served with the clock installed at the start of February 2024
    Then fastForward runs past the five-minute session timeout

  Scenario: runClockFor fires every timer on the way; pauseClockAt freezes; resumeClock restarts
    Given the clock page is served with the clock installed at the start of February 2024
    Then runClockFor fires every timer on the way, pauseClockAt freezes and resumeClock restarts

  # ---- pageAs follows the project use options (nested run, via features/steps/nested.ts) ----
  # The old spec's PAGE_AS_SPEC, verbatim: a pageAs context must follow the project's use.video
  # (and baseURL), so a second user's half of a failed test still leaves a video.

  Scenario: the second user's video is attached per use.video "on"; baseURL applies
    Given a new nested run
    And the nested run config fragment is "use: { baseURL: 'https://app.test', video: 'on' },"
    And a nested spec "pageas.spec.js":
      """
      const fs = require('fs'), os = require('os'), path = require('path');
      const { test, expect } = require(__FRAMEWORK__);
      const state = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pageas-')), 'state.json');
      fs.writeFileSync(state, JSON.stringify({ cookies: [], origins: [] }));

      test('second user: baseURL applies', async ({ pageAs }) => {
        const second = await pageAs(state);
        await second.context().route('**/*', (route) => route.fulfill({ body: 'second user page' }));
        await second.goto('/dashboard');
        expect(second.url()).toBe('https://app.test/dashboard');
      });

      test('second user: a failing test keeps their video', async ({ pageAs }) => {
        const second = await pageAs(state);
        await second.context().route('**/*', (route) => route.fulfill({ body: 'x' }));
        await second.goto('/x');
        expect(1, 'forced failure').toBe(2);
      });
      """
    When I run the nested specs
    Then the nested test "second user: baseURL applies" passed
    And the nested test "second user: baseURL applies" has the attachment "pageAs-1-video"
    And the nested test "second user: a failing test keeps their video" has the attachment "pageAs-1-video"

  Scenario: retain-on-failure keeps the second user's video only for the failing test; off records nothing
    Given a new nested run
    And the nested run config fragment is "use: { baseURL: 'https://app.test', video: 'retain-on-failure' },"
    And a nested spec "pageas.spec.js":
      """
      const fs = require('fs'), os = require('os'), path = require('path');
      const { test, expect } = require(__FRAMEWORK__);
      const state = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pageas-')), 'state.json');
      fs.writeFileSync(state, JSON.stringify({ cookies: [], origins: [] }));

      test('second user: baseURL applies', async ({ pageAs }) => {
        const second = await pageAs(state);
        await second.context().route('**/*', (route) => route.fulfill({ body: 'second user page' }));
        await second.goto('/dashboard');
        expect(second.url()).toBe('https://app.test/dashboard');
      });

      test('second user: a failing test keeps their video', async ({ pageAs }) => {
        const second = await pageAs(state);
        await second.context().route('**/*', (route) => route.fulfill({ body: 'x' }));
        await second.goto('/x');
        expect(1, 'forced failure').toBe(2);
      });
      """
    When I run the nested specs
    Then the nested test "second user: baseURL applies" has no attachment starting with "pageAs"
    And the nested test "second user: a failing test keeps their video" has the attachment "pageAs-1-video"
    Given the nested run config fragment is "use: { baseURL: 'https://app.test', video: 'off' },"
    When I run the nested specs
    Then the nested test "second user: a failing test keeps their video" has no attachment starting with "pageAs"
