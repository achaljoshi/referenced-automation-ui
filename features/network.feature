@ui @network
Feature: A page whose dependency fails
  Against a real server, a failing or unreachable dependency shows up on the page

  Background:
    Given the sample app is running
    And I open the page "{{sampleApp}}"

  Scenario: A dependency that answers with an error
    Given the request to "**/api/items*" fails with status 503
    When I click the button "Load"
    Then the status "Status" has the text "error 503"

  Scenario: Going offline fails the request and coming back online works again
    Given I am offline
    When I click the button "Load"
    Then the status "Status" has the text "failed"
    Given I am back online
    When I click the button "Load"
    Then the status "Status" has the text "loaded real"

  # ---- converted from tests/network.spec.ts (internal steps: features/steps/internal-network.ts) ----

  Scenario: waitForRequestMatching returns the request the click caused
    Then waitForRequestMatching returns the request the click caused

  Scenario: captureApiCall gives the request, the response and both parsed bodies
    Then captureApiCall gives the request, the response and both parsed bodies

  Scenario: mockJson answers with JSON; times limits it, so the next request reaches the real server; delayMs shows the loading state
    Then mockJson answers once with a delay, then the real server answers

  Scenario: mockJson restricted to another HTTP method leaves GET alone
    Then mockJson restricted to another HTTP method leaves GET alone

  Scenario: modifyJsonResponse edits the REAL response
    Then modifyJsonResponse edits the real response

  Scenario: modifyRequest adds a header to the request that goes out, keeping the ones the page set
    Then modifyRequest adds a header to the request that goes out, keeping the ones the page set

  Scenario: modifyRequest composes with a mock: the mock sees the edited request
    Then modifyRequest composes with a mock: the mock sees the edited request

  Scenario: blockResources aborts by type and by URL
    Then blockResources aborts by type and by URL

  Scenario: routeFromHar records real traffic, and later replays it without the server
    Then routeFromHar records real traffic and later replays it without the server

  Scenario: mockWebSocket is a fake server: greeting, then an answer to each message
    Then mockWebSocket greets and then answers each message

  Scenario: setExtraHeaders adds headers to every request of the context
    Then setExtraHeaders adds headers to every request of the context

  Scenario: throttleNetwork (Chromium) adds latency to a real request
    Then throttleNetwork adds latency to a real request on Chromium and is skipped elsewhere

  Scenario: trackNetwork records requests, failures and 4xx/5xx; find and expectNoErrors name each problem; waitUntilQuiet settles
    Then trackNetwork records requests, failures and error responses, and names each problem

  Scenario: trackNetwork.find: a string is the exact URL unless it has a *
    Then trackNetwork find treats a plain string as the exact URL unless it has a star

  Scenario: recording warns about the credentials a HAR keeps, and sanitizeHar masks them
    Then recording warns about the credentials a HAR keeps, and sanitizeHar masks them
