import { createBdd } from 'playwright-bdd';
import { looksSecret } from '../../src/base/secrets';
import { everythingSeen, nestedResult, registerNestedSpec } from './nested';
import { test } from './fixtures';

// Steps for features/secret-masking.feature (the old tests/secrets.spec.ts). The nested spec's secret VALUES are
// built here, at run time, exactly as the old spec built them - never as literals in the feature file or in this
// file, so the repo's own secret scan has nothing to flag. The feature's docstring carries the tokens __TYPED__,
// __FROM_ENV__, __VISIBLE__ and __TYPED_LENGTH__ where the old spec interpolated its built values.
const { Given, Then } = createBdd(test);

const TYPED = ['S3cr3t', 'Value', 'ZXQ!'].join('-');
const FROM_ENV = ['Env', 'P@ss', '9981'].join('-');
const VISIBLE = 'ada-visible-name';

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

Given('the nested secrets spec {string} with runtime-built secret values:', ({}, name: string, source: string) => {
  registerNestedSpec(
    name,
    source
      .replace(/__TYPED_LENGTH__/g, String(TYPED.length))
      .replace(/__TYPED__/g, JSON.stringify(TYPED))
      .replace(/__FROM_ENV__/g, JSON.stringify(FROM_ENV))
      .replace(/__VISIBLE__/g, JSON.stringify(VISIBLE)),
  );
});

Then('the nested test {string} passed and nothing it reported contains the typed secret', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.status === 'passed', `Expected the nested test "${title}" to pass, but it was ${result.status}:\n${result.errors.join('\n')}`);
  check(!everythingSeen(result).includes(TYPED), `The typed secret reached something the nested test "${title}" reported (step titles, stdout or errors)`);
});

Then('the nested test {string} failed and nothing it reported contains the typed secret', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.status === 'failed', `Expected the nested test "${title}" to fail, but it was ${result.status}`);
  check(!everythingSeen(result).includes(TYPED), `The typed secret reached something the nested test "${title}" reported (step titles, stdout or errors)`);
});

Then('the nested test {string} shows the mask in its step titles and its log', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.steps.join('\n').includes('Fill "***"'), `Expected a masked Fill step for "${title}", but the steps were:\n${result.steps.join('\n')}`);
  check(result.stdout.includes('Fill "***"'), `Expected the log of "${title}" to show the masked Fill, but it was:\n${result.stdout}`);
});

Then('the nested test {string} shows the plain name in its step titles and its log', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.steps.join('\n').includes(`Fill "${VISIBLE}"`), `Expected the plain value in a Fill step for "${title}", but the steps were:\n${result.steps.join('\n')}`);
  check(result.stdout.includes(`Fill "${VISIBLE}"`), `Expected the log of "${title}" to show the plain Fill, but it was:\n${result.stdout}`);
});

Then('the nested test {string} step titles show typing the plain name on the page', ({}, title: string) => {
  const steps = nestedResult(title).steps.join('\n');
  check(steps.includes(`Type "${VISIBLE}" on the page`), `Expected the steps of "${title}" to show the plain typed value, but they were:\n${steps}`);
});

Then('the nested test {string} passed, the env secret is masked and the plain value is not', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.status === 'passed', `Expected the nested test "${title}" to pass, but it was ${result.status}:\n${result.errors.join('\n')}`);
  check(!everythingSeen(result).includes(FROM_ENV), `The env secret reached something the nested test "${title}" reported (step titles, stdout or errors)`);
  const steps = result.steps.join('\n');
  check(steps.includes('Fill "***" -> '), `Expected a masked Fill step for "${title}", but the steps were:\n${steps}`);
  check(steps.includes(`Fill "${VISIBLE}"`), `Expected the plain value in a Fill step for "${title}", but the steps were:\n${steps}`);
});

// ---- looksSecret, called directly (the old spec's second describe) ----

Then('the field name {string} looks secret', ({}, name: string) => {
  check(looksSecret(name), `Expected looksSecret("${name}") to be true`);
});

Then('the field name {string} does not look secret', ({}, name: string) => {
  check(!looksSecret(name), `Expected looksSecret("${name}") to be false`);
});
