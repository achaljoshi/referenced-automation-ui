@ui @regression @a11y
Feature: Accessibility negative control
  Converted from tests/accessibility.spec.ts. The positive cases ("the login form / the dashboard has no
  WCAG 2.1 AA violations") already live as scenarios in features/login.feature and features/dashboard.feature;
  this is the negative control: the helper must actually catch a real violation, not just pass on a clean page.

  Scenario: expectNoAccessibilityViolations throws with a readable message on a real violation
    Given the page shows a deliberately inaccessible image with no alt text
    Then the accessibility check rejects with a message matching "image-alt"
