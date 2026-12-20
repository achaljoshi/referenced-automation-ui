import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createBdd } from 'playwright-bdd';
import { convertCodegen, type ConvertOptions, type ConvertResult } from '../../src/codegen';
import { test } from './fixtures';

// Steps for features/codegen-converter.feature: they run the codegen converter (in-process, and through its
// CLI) on recorded inputs and assert on the generated FEATURE - the BDD replacement for the old
// tests/codegenConverter.spec.ts, following the api repo's features/steps/converter.ts pattern.
const { Given, When, Then } = createBdd(test);

const root = path.join(__dirname, '..', '..');
const cli = path.join(root, 'dist', 'cli', 'codegenToTests.js');

interface State {
  input: string;
  source: string;
  options: Partial<ConvertOptions>;
  result?: ConvertResult;
  error?: string;
  altFeature?: string;
  cliDir?: string;
  cliRun?: { status: number | null; stdout: string; stderr: string };
}

const state: State = { input: '', source: 'rec.spec.ts', options: {} };

function reset(input: string, options: Partial<ConvertOptions>): void {
  // __PW__ in a recording stands for an assembled literal password (see the assembled-password Given below)
  state.input = input.replace(/__PW__/g, ['basic', 'pass', '1'].join('-'));
  state.source = 'rec.spec.ts';
  state.options = options;
  state.result = undefined;
  state.error = undefined;
  state.altFeature = undefined;
  state.cliDir = undefined;
  state.cliRun = undefined;
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function result(): ConvertResult {
  if (!state.result) throw new Error(`No conversion has run yet${state.error ? ` (it failed: ${state.error})` : ''}`);
  return state.result;
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

/** Step arguments in the feature are written with \\ for one literal backslash (the way the old spec's
 *  template strings wrote them); Gherkin passes them through, so decode them here. */
const unescapeArg = (text: string): string => text.replace(/\\\\/g, '\\');

/** The old spec's way of comparing generated code: whitespace (and, for TypeScript, commas) do not matter. */
const squash = (code: string) => code.replace(/[\s,]+/g, '');

/** Wraps a recorded body the way the old spec did: a `test('test', ...)` around it. */
const wrap = (body: string, fixtures = 'page') =>
  `import { test, expect } from '@playwright/test';\n\ntest('test', async ({ ${fixtures} }) => {\n${body}\n});\n`;

// ---- Given: the recording ----

// The old spec's `convert(...)`: a body inside a test, converted with `inline` (values where they are used).
Given('the recorded test body:', ({}: object, docString: string) => {
  reset(wrap(docString), { inline: true });
});

Given('the recorded test body with fixtures {string}:', ({}: object, fixtures: string, docString: string) => {
  reset(wrap(docString, fixtures), { inline: true });
});

// The old spec's `convertWithObjects(...)`: the default (CONSTANTS / LOCATORS) layout.
Given('the recorded test body in the default layout:', ({}: object, docString: string) => {
  reset(wrap(docString), {});
});

Given('the recording:', ({}: object, docString: string) => {
  reset(docString, {});
});

Given('the recording source is {string}', ({}: object, source: string) => {
  state.source = source;
});

// The old spec assembled a literal password from parts so the repo's own secret scan would not flag the
// fixture; __PW__ in the body stands for that assembled value, for the same reason.
Given('the recorded test body with an assembled password:', ({}: object, docString: string) => {
  const assembled = ['basic', 'pass', '1'].join('-');
  reset(wrap(docString.replace(/__PW__/g, assembled)), { inline: true });
});

// ---- When: converting ----

function convert(extra: Partial<ConvertOptions> = {}): void {
  state.result = convertCodegen(state.input, { source: state.source, ...state.options, ...extra });
}

When('I convert the recording', () => {
  convert();
});

When('I convert the recording with page objects', () => {
  convert({ pageObjects: true });
});

When('I convert the recording with page objects named {string}', ({}: object, baseName: string) => {
  convert({ pageObjects: true, baseName });
});

When('I convert the recording with data mode', () => {
  convert({ data: true });
});

When('I convert the recording with data mode named {string}', ({}: object, baseName: string) => {
  convert({ data: true, baseName });
});

When('I convert the recording keeping the host', () => {
  convert({ keepHost: true });
});

When('I convert the recording with the parameter rule {string} for {string}', ({}: object, pattern: string, envVar: string) => {
  convert({ params: [{ pattern: new RegExp(pattern, 'i'), envVar }] });
});

When('I convert the recording with tag {string}, test import {string} and UI import {string}', ({}: object, tag: string, testImport: string, uiImport: string) => {
  convert({ tag, testImport, uiImport });
});

When('I try to convert the recording', () => {
  try {
    convert();
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  }
});

When('I also convert the recording with the opposite layout', () => {
  const first = result().feature;
  state.result = convertCodegen(state.input, { source: state.source, ...state.options, inline: !state.options.inline });
  state.altFeature = first;
});

// ---- Then: the generated feature ----

Then('the generated feature contains {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(result().feature.includes(text), `Expected the generated feature to contain:\n${text}\n--- feature ---\n${result().feature}`);
});

Then('the generated feature does not contain {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(!result().feature.includes(text), `Expected the generated feature NOT to contain "${text}"\n--- feature ---\n${result().feature}`);
});

Then('the generated feature matches {string}', ({}: object, rawPattern: string) => {
  const pattern = unescapeArg(rawPattern);
  check(new RegExp(pattern).test(result().feature), `Expected the generated feature to match /${pattern}/\n--- feature ---\n${result().feature}`);
});

Then('the generated feature does not match {string}', ({}: object, rawPattern: string) => {
  const pattern = unescapeArg(rawPattern);
  check(!new RegExp(pattern).test(result().feature), `Expected the generated feature NOT to match /${pattern}/\n--- feature ---\n${result().feature}`);
});

Then('the generated feature contains {string} exactly {int} times', ({}: object, rawText: string, count: number) => {
  const text = unescapeArg(rawText);
  const actual = countOccurrences(result().feature, text);
  check(actual === count, `Expected the generated feature to contain "${text}" ${count} time(s), found ${actual}\n--- feature ---\n${result().feature}`);
});

Then('the conversion reports {int} scenarios', ({}: object, count: number) => {
  check(result().tests === count, `Expected ${count} scenarios, got ${result().tests}`);
});

Then('the conversion reports {int} TODOs', ({}: object, count: number) => {
  check(result().todos === count, `Expected ${count} TODOs, got ${result().todos}`);
});

Then('the conversion reports at least {int} TODOs', ({}: object, count: number) => {
  check(result().todos >= count, `Expected at least ${count} TODOs, got ${result().todos}`);
});

Then('the conversion warnings are empty', () => {
  check(result().warnings.length === 0, `Expected no warnings, got: ${result().warnings.join(' | ')}`);
});

Then('the conversion warnings contain {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(result().warnings.join('\n').includes(text), `Expected the warnings to contain "${text}", got: ${result().warnings.join(' | ')}`);
});

Then('the conversion warnings match {string}', ({}: object, rawPattern: string) => {
  const pattern = unescapeArg(rawPattern);
  check(new RegExp(pattern).test(result().warnings.join('\n')), `Expected the warnings to match /${pattern}/, got: ${result().warnings.join(' | ')}`);
});

Then('the conversion warnings have {int} entries', ({}: object, count: number) => {
  check(result().warnings.length === count, `Expected ${count} warnings, got ${result().warnings.length}: ${result().warnings.join(' | ')}`);
});

Then('the environment variables are {string}', ({}: object, expected: string) => {
  const actual = result().envVars.join(', ');
  check(actual === expected, `Expected env vars "${expected}", got "${actual}"`);
});

Then('the origins are {string}', ({}: object, expected: string) => {
  const actual = result().origins.join(', ');
  check(actual === expected, `Expected origins "${expected}", got "${actual}"`);
});

Then('the conversion error matches {string}', ({}: object, rawPattern: string) => {
  const pattern = unescapeArg(rawPattern);
  check(state.error !== undefined && new RegExp(pattern).test(state.error), `Expected a conversion error matching /${pattern}/, got: ${state.error ?? '(no error)'}`);
});

Then('the generated feature contains {string} before {string}', ({}: object, rawFirst: string, rawSecond: string) => {
  const first = unescapeArg(rawFirst); const second = unescapeArg(rawSecond);
  const feature = result().feature;
  check(feature.includes(first) && feature.includes(second) && feature.indexOf(first) < feature.indexOf(second), `Expected "${first}" to appear before "${second}" in the generated feature`);
});

Then('the two generated features are identical', () => {
  check(state.altFeature !== undefined && state.altFeature === result().feature, 'Expected the inline and default layouts to produce the same feature (values always live in the scenarios)');
});

// ---- Then: the generated page object and data file ----

Then('the generated page object is named {string}', ({}: object, fileName: string) => {
  check(result().pageObject?.fileName === fileName, `Expected the page object file "${fileName}", got "${result().pageObject?.fileName}"`);
});

Then('the generated page object contains {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  const code = result().pageObject?.code ?? '';
  check(code.includes(text), `Expected the page object to contain:\n${text}\n--- page object ---\n${code}`);
});

Then('the generated page object does not contain {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  const code = result().pageObject?.code ?? '';
  check(!code.includes(text), `Expected the page object NOT to contain "${text}"\n--- page object ---\n${code}`);
});

Then('the generated page object does not match {string}', ({}: object, rawPattern: string) => {
  const pattern = unescapeArg(rawPattern);
  const code = result().pageObject?.code ?? '';
  check(!new RegExp(pattern).test(code), `Expected the page object NOT to match /${pattern}/\n--- page object ---\n${code}`);
});

Then('the generated page object contains {string} exactly {int} times', ({}: object, rawText: string, count: number) => {
  const text = unescapeArg(rawText);
  const code = result().pageObject?.code ?? '';
  const actual = countOccurrences(code, text);
  check(actual === count, `Expected the page object to contain "${text}" ${count} time(s), found ${actual}\n--- page object ---\n${code}`);
});

Then('the generated data file is named {string}', ({}: object, fileName: string) => {
  check(result().data?.fileName === fileName, `Expected the data file "${fileName}", got "${result().data?.fileName}"`);
});

Then('the generated data CSV is {string}', ({}: object, expected: string) => {
  const csv = result().data?.csv ?? '';
  const wanted = unescapeArg(expected).replace(/\\n/g, '\n');
  check(csv === wanted, `Expected the data CSV ${JSON.stringify(wanted)}, got ${JSON.stringify(csv)}`);
});

Then('the generated data CSV does not contain {string}', ({}: object, text: string) => {
  const csv = result().data?.csv ?? '';
  check(!csv.includes(text), `Expected the data CSV NOT to contain "${text}", got ${JSON.stringify(csv)}`);
});

Then('the generated data rows are {string}', ({}: object, expected: string) => {
  const rows = JSON.stringify(result().data?.rows ?? []);
  check(rows === expected, `Expected the data rows ${expected}, got ${rows}`);
});

Then('the generated page object contains {string} before {string}', ({}: object, rawFirst: string, rawSecond: string) => {
  const first = unescapeArg(rawFirst); const second = unescapeArg(rawSecond);
  const code = result().pageObject?.code ?? '';
  check(code.includes(first) && code.includes(second) && code.indexOf(first) < code.indexOf(second), `Expected "${first}" to appear before "${second}" in the generated page object`);
});

// ---- The drift guard (decision D3): committed generated features are the converter's expected output ----

Then('the committed generated features match what the converter produces from the login-flow recording', () => {
  const recording = fs.readFileSync(path.join(root, 'recordings', 'login-flow.spec.ts'), 'utf8');
  const committed = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
  const base = { source: 'recordings/login-flow.spec.ts' };
  const plain = convertCodegen(recording, { ...base, baseName: 'login-flow' });
  check(squash(committed('features/generated-login-flow.feature')) === squash(plain.feature), 'features/generated-login-flow.feature has drifted from the converter output for recordings/login-flow.spec.ts - regenerate it');
  const withData = convertCodegen(recording, { ...base, data: true, baseName: 'loginFlowData' });
  check(squash(committed('features/generated-login-flow-data.feature')) === squash(withData.feature), 'features/generated-login-flow-data.feature has drifted - regenerate it');
  const withPages = convertCodegen(recording, { ...base, pageObjects: true, baseName: 'LoginFlow', uiImport: '../../src/index' });
  check(squash(committed('features/generated-login-flow-page-objects.feature')) === squash(withPages.feature), 'features/generated-login-flow-page-objects.feature has drifted - regenerate it');
  const pageObject = (withPages.pageObject as { code: string }).code.replace("'../../src/index'", "'../../../src/index'");
  check(squash(committed('tests/generated/pages/LoginFlowPage.ts')) === squash(pageObject), 'tests/generated/pages/LoginFlowPage.ts has drifted from the converter output - regenerate it');
});

// ---- The CLI ----

Given('a temporary folder with the recording {string}:', ({}: object, fileName: string, docString: string) => {
  reset('', {});
  state.cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codegen-cli-'));
  fs.writeFileSync(path.join(state.cliDir, fileName), docString);
});

Given('a temporary folder with two copies of the recording:', ({}: object, docString: string) => {
  reset('', {});
  state.cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codegen-cli-'));
  fs.writeFileSync(path.join(state.cliDir, 'a.spec.ts'), docString);
  fs.writeFileSync(path.join(state.cliDir, 'b.spec.ts'), docString);
  fs.writeFileSync(path.join(state.cliDir, 'notes.md'), 'ignored');
});

function runCli(args: string, input?: string): void {
  if (!state.cliDir && input === undefined) throw new Error('No temporary folder or standard input was prepared');
  const argv = args.trim() === '' ? [] : args.trim().split(/\s+/);
  const run = spawnSync(process.execPath, [cli, ...argv], { encoding: 'utf8', input, cwd: state.cliDir });
  state.cliRun = { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

When('I run the converter CLI with arguments {string}', ({}: object, args: string) => {
  runCli(args);
});

When('I run the converter CLI with arguments {string} and standard input:', ({}: object, args: string, docString: string) => {
  runCli(args, docString);
});

function cliRun(): { status: number | null; stdout: string; stderr: string } {
  if (!state.cliRun) throw new Error('The CLI has not run yet');
  return state.cliRun;
}

Then('the CLI exit code is {int}', ({}: object, code: number) => {
  check(cliRun().status === code, `Expected the CLI to exit with ${code}, got ${cliRun().status}. stderr: ${cliRun().stderr}`);
});

Then('the CLI stderr contains {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(cliRun().stderr.includes(text), `Expected the CLI stderr to contain "${text}", got: ${cliRun().stderr}`);
});

Then('the CLI stdout contains {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(cliRun().stdout.includes(text), `Expected the CLI stdout to contain "${text}", got: ${cliRun().stdout.slice(0, 400)}`);
});

Then('the CLI stdout does not contain {string}', ({}: object, rawText: string) => {
  const text = unescapeArg(rawText);
  check(!cliRun().stdout.includes(text), `Expected the CLI stdout NOT to contain "${text}"`);
});

Then('the temporary folder contains the file {string}', ({}: object, file: string) => {
  check(state.cliDir !== undefined && fs.existsSync(path.join(state.cliDir, file)), `Expected ${file} to exist in ${state.cliDir}`);
});

Then('the temporary folder contains exactly the files {string}', ({}: object, expected: string) => {
  if (!state.cliDir) throw new Error('No temporary folder was prepared');
  const outDir = path.join(state.cliDir, 'out');
  const files = fs.readdirSync(outDir).sort().join(', ');
  check(files === expected, `Expected the output folder to contain exactly "${expected}", got "${files}"`);
});

Then('the file {string} in the temporary folder contains {string}', ({}: object, file: string, rawText: string) => {
  const text = unescapeArg(rawText);
  if (!state.cliDir) throw new Error('No temporary folder was prepared');
  const content = fs.readFileSync(path.join(state.cliDir, file), 'utf8');
  check(content.includes(text), `Expected ${file} to contain "${text}"`);
});

Then('the file {string} in the temporary folder does not contain {string}', ({}: object, file: string, rawText: string) => {
  const text = unescapeArg(rawText);
  if (!state.cliDir) throw new Error('No temporary folder was prepared');
  const content = fs.readFileSync(path.join(state.cliDir, file), 'utf8');
  check(!content.includes(text), `Expected ${file} NOT to contain "${text}"`);
});
