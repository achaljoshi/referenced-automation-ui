import type { Locator, Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { actions, assertions, locators } from '../../src';
import { test } from './fixtures';

// The recorded-steps vocabulary: the steps `ui-codegen-to-playwright` emits for elements the package's own
// BDD steps (registerUiSteps) cannot name - elements found by test id, CSS, label, placeholder, alt text or
// title, elements inside frames, and the first of a role. A project that converts recordings into features
// copies this file (or its own version of it) next to its other step definitions; the converter's generated
// features only ever use these wordings plus the package steps.
const { When, Then } = createBdd(test);

type Scope = Page | ReturnType<typeof actions.frame>;

/** The element a "found by" step means: `testid`, `css`, `xpath`, `label`, `placeholder`, `alt` or `title`. */
function foundBy(scope: Scope, word: string, value: string): Locator {
  switch (word) {
    case 'testid':
      return locators.byTestId(scope as Page, value);
    case 'css':
      return locators.byCss(scope, value);
    case 'xpath':
      return locators.byXpath(scope, value);
    case 'label':
      return locators.byLabel(scope as Page, value);
    case 'placeholder':
      return locators.byPlaceholder(scope as Page, value);
    case 'alt':
      return locators.byAltText(scope as Page, value);
    case 'title':
      return locators.byTitle(scope as Page, value);
    default:
      throw new Error(`Cannot find an element by "${word}". Use one of: testid, css, xpath, label, placeholder, alt, title`);
  }
}

When('I click the element found by {word} {string}', async ({ uiScenario, vars }, word: string, value: string) => {
  await actions.click(foundBy(uiScenario.page, word, vars.interpolate(value)));
});

When('I fill in the element found by {word} {string} with {string}', async ({ uiScenario, vars }, word: string, value: string, text: string) => {
  await actions.fill(foundBy(uiScenario.page, word, vars.interpolate(value)), vars.interpolate(text), {
    secret: /\{\{\s*env:/i.test(text) ? true : undefined,
  });
});

When('I right-click the element found by {word} {string}', async ({ uiScenario, vars }, word: string, value: string) => {
  await actions.rightClick(foundBy(uiScenario.page, word, vars.interpolate(value)));
});

When('I right-click the {word} {string}', async ({ uiScenario, vars }, role: string, name: string) => {
  const make = (locators.role as unknown as Record<string, ((scope: Page, name?: string) => Locator) | undefined>)[role.toLowerCase()];
  if (!make) throw new Error(`"${role}" is not an ARIA role. Use one of: ${locators.ARIA_ROLES.join(', ')}`);
  await actions.rightClick(make(uiScenario.page, vars.interpolate(name)));
});

When('I click an element with the role {string}', async ({ uiScenario, vars }, role: string) => {
  await actions.click(locators.byRole(uiScenario.page, vars.interpolate(role) as locators.AriaRole).first());
});

When('I click the first element with the role {string}', async ({ uiScenario, vars }, role: string) => {
  await actions.click(locators.byRole(uiScenario.page, vars.interpolate(role) as locators.AriaRole).first());
});

When('I select the option {string} from the field {string}', async ({ uiScenario, vars }, option: string, field: string) => {
  // a plain string, the way the recording had it: Playwright matches the option by value or by label
  await actions.selectOption(locators.byLabel(uiScenario.page, vars.interpolate(field)), vars.interpolate(option));
});

When('I click the {word} {string} inside the frame matching {string}', async ({ uiScenario, vars }, role: string, name: string, frameSelector: string) => {
  const make = (locators.role as unknown as Record<string, ((scope: Scope, name?: string) => Locator) | undefined>)[role.toLowerCase()];
  if (!make) throw new Error(`"${role}" is not an ARIA role. Use one of: ${locators.ARIA_ROLES.join(', ')}`);
  await actions.click(make(actions.frame(uiScenario.page, vars.interpolate(frameSelector)), vars.interpolate(name)));
});

Then('the element found by {word} {string} should be visible', async ({ uiScenario, vars }, word: string, value: string) => {
  await assertions.toBeVisible(foundBy(uiScenario.page, word, vars.interpolate(value)));
});

Then('the element found by {word} {string} should not be visible', async ({ uiScenario, vars }, word: string, value: string) => {
  await assertions.not.toBeVisible(foundBy(uiScenario.page, word, vars.interpolate(value)));
});

Then('the element found by {word} {string} has the text {string}', async ({ uiScenario, vars }, word: string, value: string, text: string) => {
  await assertions.toHaveText(foundBy(uiScenario.page, word, vars.interpolate(value)), vars.interpolate(text));
});

Then('the element found by {word} {string} contains the text {string}', async ({ uiScenario, vars }, word: string, value: string, text: string) => {
  await assertions.toContainText(foundBy(uiScenario.page, word, vars.interpolate(value)), vars.interpolate(text));
});

Then('the first element with the role {string} has the text {string}', async ({ uiScenario, vars }, role: string, text: string) => {
  await assertions.toHaveText(locators.byRole(uiScenario.page, vars.interpolate(role) as locators.AriaRole).first(), vars.interpolate(text));
});

Then('the first element with the role {string} contains the text {string}', async ({ uiScenario, vars }, role: string, text: string) => {
  await assertions.toContainText(locators.byRole(uiScenario.page, vars.interpolate(role) as locators.AriaRole).first(), vars.interpolate(text));
});

Then('the element {string} inside the frame matching {string} has the text {string}', async ({ uiScenario, vars }, selector: string, frameSelector: string, text: string) => {
  const frame = actions.frame(uiScenario.page, vars.interpolate(frameSelector));
  await assertions.toHaveText(locators.byCss(frame, vars.interpolate(selector)), vars.interpolate(text));
});

Then('the element {string} inside the frame matching {string} contains the text {string}', async ({ uiScenario, vars }, selector: string, frameSelector: string, text: string) => {
  const frame = actions.frame(uiScenario.page, vars.interpolate(frameSelector));
  await assertions.toContainText(locators.byCss(frame, vars.interpolate(selector)), vars.interpolate(text));
});
