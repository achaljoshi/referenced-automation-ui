#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { convertCodegen, type ParamRule } from '../codegen';

const USAGE = `ui-codegen-to-playwright - turn a Playwright recording into a Gherkin feature written in this framework's BDD steps

Record with Playwright's own tool, then convert. Inside this repo (after npm run build; note the -- before the arguments):

  npx playwright codegen https://app.example.com --output recordings/login.spec.ts
  npm run codegen-to-tests -- recordings/login.spec.ts
  node dist/cli/codegenToTests.js recordings/login.spec.ts          (the same, without npm)

From a project that depends on this package, the command is linked into its node_modules/.bin, so there:

  npx ui-codegen-to-playwright recordings/login.spec.ts

(Inside this repo that npx form fails: a package's own bin is not linked into its own node_modules/.bin.)

Usage:
  ui-codegen-to-playwright <recording.ts | folder | -> [options]

  Understands the "playwright-test" output (test('...', async ({ page }) => ...)) and the "library" one
  ((async () => { const browser = await chromium.launch(); ... })()).

  The output is a .feature file: one scenario per recorded test, written in the package's BDD step vocabulary
  (registerUiSteps) plus the small recorded-steps vocabulary for elements those steps cannot name (test ids,
  CSS selectors, frames). Anything with no step equivalent is kept as a # TODO(converter) comment in the
  scenario and counted in the notes below the run.

Options:
  --out <file.feature|folder>
                           Where to write the feature(s). Default: features/<name>.feature
  --stdout                 Print the converted feature instead of writing a file.
  --test-import <module>   Accepted for compatibility with the old spec output; features use the project's
                           existing BDD steps, so this no longer changes the output.
  --ui-import <module>     Module the generated page object (with --page-objects) imports locators from.
                           Default: @automation/referenced-automation-ui.
  --tag <tag>              Tag added to each scenario. Default: @ui.
  --keep-host              Keep scheme and host in goto() URLs. Default: paths only, the host comes from BASE_URL.
  --param <regex>=<ENV_VAR>
                           Read the value typed into any field whose locator text matches from an environment variable
                           instead of writing it into the feature. Repeatable. Passwords, tokens, secrets, PINs and API keys
                           are handled without this.
  --inline                 Accepted for compatibility; feature output always writes values in the scenarios
                           (there is no CONSTANTS / LOCATORS block in Gherkin).
  --page-objects           Also write the page object built from the recording's CONSTANTS and LOCATORS objects,
                           in pages/<Name>Page.ts next to the feature, for the project's step definitions to
                           resolve elements through. The scenarios themselves are the same either way: in BDD
                           the page-object indirection lives in the step layer, not in the scenario text.
  --data                   Make every typed literal a column of the scenario's Examples table and run the
                           scenario once per row (a Scenario Outline). The recorded row is also written to
                           <name>.data.csv next to the feature, as before.
  --name <text>            Base name for the feature title, page object and data file. Default: the recording's file name.
  --strict                 Exit with an error if anything was kept as a TODO comment or removed.
  -h, --help
`;

interface Options {
  input: string;
  out: string;
  stdout: boolean;
  testImport?: string;
  uiImport?: string;
  tag?: string;
  keepHost: boolean;
  params: ParamRule[];
  pageObjects: boolean;
  inline: boolean;
  data: boolean;
  name?: string;
  strict: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { input: '', out: '', stdout: false, keepHost: false, params: [], pageObjects: false, inline: false, data: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === '-h' || arg === '--help') {
      process.stdout.write(USAGE);
      process.exit(0);
    } else if (arg === '--out') opts.out = value();
    else if (arg === '--stdout') opts.stdout = true;
    else if (arg === '--test-import') opts.testImport = value();
    else if (arg === '--ui-import') opts.uiImport = value();
    else if (arg === '--tag') opts.tag = value();
    else if (arg === '--keep-host') opts.keepHost = true;
    else if (arg === '--page-objects') opts.pageObjects = true;
    else if (arg === '--inline') opts.inline = true;
    else if (arg === '--data') opts.data = true;
    else if (arg === '--name') opts.name = value();
    else if (arg === '--strict') opts.strict = true;
    else if (arg === '--param') {
      const spec = value();
      const eq = spec.lastIndexOf('=');
      if (eq < 1 || eq === spec.length - 1) throw new Error(`--param needs <regex>=<ENV_VAR>, got "${spec}"`);
      opts.params.push({ pattern: new RegExp(spec.slice(0, eq), 'i'), envVar: spec.slice(eq + 1) });
    } else if (arg.startsWith('-') && arg !== '-') throw new Error(`Unknown option ${arg} (see --help)`);
    else if (!opts.input) opts.input = arg;
    else throw new Error(`Unexpected argument ${arg}`);
  }
  if (!opts.input) throw new Error('Give a recording, a folder of them, or - for standard input (see --help)');
  return opts;
}

function inputs(input: string): Array<{ label: string; text: string; base: string }> {
  if (input === '-') return [{ label: 'standard input', text: fs.readFileSync(0, 'utf8'), base: 'recorded' }];
  const stat = fs.statSync(input);
  const files = stat.isDirectory()
    ? fs
        .readdirSync(input)
        .filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith('.d.ts'))
        .sort()
        .map((f) => path.join(input, f))
    : [input];
  if (files.length === 0) throw new Error(`No .ts / .js recordings in ${input}`);
  return files.map((file) => ({
    label: file.split(path.sep).join('/'),
    text: fs.readFileSync(file, 'utf8'),
    base: path.basename(file).replace(/\.[^.]+$/, '').replace(/\.spec$/, ''),
  }));
}

function write(target: string, content: string): void {
  fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
  fs.writeFileSync(target, content);
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const files = inputs(opts.input);
  let anyWarning = false;
  for (const file of files) {
    if (opts.out.endsWith('.ts')) throw new Error('--out now names a .feature file or a folder: the converter writes Gherkin features, not specs');
    const outDir = opts.out.endsWith('.feature') ? path.dirname(opts.out) : opts.out || 'features';
    const featurePath = opts.out.endsWith('.feature') && files.length === 1 ? opts.out : path.join(outDir, `${file.base}.feature`);
    const result = convertCodegen(file.text, {
      source: file.label,
      testImport: opts.testImport,
      uiImport: opts.uiImport,
      tag: opts.tag,
      keepHost: opts.keepHost,
      params: opts.params,
      pageObjects: opts.pageObjects,
      inline: opts.inline,
      data: opts.data,
      baseName: opts.name ?? file.base,
    });
    if (opts.stdout) {
      process.stdout.write(result.feature);
      if (result.pageObject) process.stdout.write(`\n# ---- ${result.pageObject.fileName} ----\n${result.pageObject.code}`);
      if (result.data) process.stdout.write(`\n# ---- ${result.data.fileName} ----\n${result.data.csv}`);
    } else {
      write(featurePath, result.feature);
      process.stderr.write(`wrote ${featurePath}  (${result.tests} scenario${result.tests === 1 ? '' : 's'})\n`);
      if (result.pageObject) {
        const pagePath = path.join(path.dirname(featurePath), 'pages', result.pageObject.fileName);
        write(pagePath, result.pageObject.code);
        process.stderr.write(`wrote ${pagePath}\n`);
      }
      if (result.data) {
        const dataPath = path.join(path.dirname(featurePath), result.data.fileName);
        write(dataPath, result.data.csv);
        process.stderr.write(`wrote ${dataPath}  (the recorded values are the feature's Examples row: add rows there to run more scenarios)\n`);
      }
    }
    for (const warning of result.warnings) process.stderr.write(`  note: ${warning}\n`);
    if (result.todos > 0) process.stderr.write(`  ${result.todos} statement(s) kept as TODO comments in the feature, marked TODO(converter)\n`);
    if (result.envVars.length > 0) process.stderr.write(`  set these environment variables: ${result.envVars.join(', ')}\n`);
    if (!opts.keepHost && result.origins.length > 0) process.stderr.write(`  BASE_URL should be ${result.origins[0]}\n`);
    if (result.warnings.length > 0 || result.todos > 0) anyWarning = true;
  }
  if (opts.strict && anyWarning) {
    process.stderr.write('--strict: something was kept as a TODO comment or removed (see above)\n');
    process.exit(1);
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
