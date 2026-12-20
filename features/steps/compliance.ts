import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createBdd } from 'playwright-bdd';
import * as ts from 'typescript';
import { convertCodegen } from '../../src/codegen';
import { test } from './fixtures';

// Doc-guard checks (Category C, decision D1): the helpers and assertions of the old tests/envDocs.spec.ts and
// tests/windowsDocs.spec.ts, moved into steps. Each scenario in features/framework-compliance.feature runs one
// of the old tests' checks against the repository files as committed; the negative controls run the same
// helpers on synthetic text, as before. The helper functions below are the old specs' exports, unchanged
// (nothing else imported them).
const { Given, Then } = createBdd(test);

Given('the repository files as committed', () => {});

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}
function checkEqual(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}


const root = path.join(__dirname, '..', '..');
const read = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string) => fs.existsSync(path.join(root, relative));
const filesUnder = (dir: string, extension: RegExp): string[] =>
  !exists(dir)
    ? []
    : fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
        const relative = path.posix.join(dir, entry.name);
        return entry.isDirectory() ? filesUnder(relative, extension) : extension.test(entry.name) ? [relative] : [];
      });

const NAME = /^[A-Z][A-Z0-9_]*$/;
const ENV_READERS = new Set(['get', 'getOptional', 'getInt', 'getBoolean', 'getList', 'has']);
/** The receivers of an `.get('X')` call that mean "the loaded environment": `env`, `this` (the reader itself), `loadEnv()`. */
const isEnvReader = (receiver: string) => /^(env|this|this\.env|loadEnv\([^)]*\))$/.test(receiver);

export interface EnvReads {
  /** Read through loadEnv(): a .env file or the real environment can supply it. */
  loadEnv: Set<string>;
  /** Read straight from process.env (or a script): only the real environment can supply it. */
  processEnv: Set<string>;
}

/** The variables a TypeScript / JavaScript source reads: env.get*('X'), process.env.X, process.env['X'], baseUrlKey: 'X'. Comments and strings that merely mention a name do not count. */
export function envReadsInCode(source: string, fileName = 'source.ts'): EnvReads {
  const reads: EnvReads = { loadEnv: new Set(), processEnv: new Set() };
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, fileName.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const literal = (node: ts.Node | undefined): string | undefined => (node && ts.isStringLiteralLike(node) && NAME.test(node.text) ? node.text : undefined);
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ENV_READERS.has(node.expression.name.text) && isEnvReader(node.expression.expression.getText(sf))) {
      const name = literal(node.arguments[0]);
      if (name) reads.loadEnv.add(name);
    }
    if (ts.isPropertyAccessExpression(node) && node.expression.getText(sf) === 'process.env' && NAME.test(node.name.text)) reads.processEnv.add(node.name.text);
    if (ts.isElementAccessExpression(node) && node.expression.getText(sf) === 'process.env') {
      const name = literal(node.argumentExpression);
      if (name) reads.processEnv.add(name);
    }
    // createPlaywrightConfig({ baseUrlKey: 'BASE_URL' }) and its own default: `options.baseUrlKey ?? 'BASE_URL'`
    if (ts.isPropertyAssignment(node) && node.name.getText(sf) === 'baseUrlKey') {
      const name = literal(node.initializer);
      if (name) reads.loadEnv.add(name);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && node.left.getText(sf).endsWith('baseUrlKey')) {
      const name = literal(node.right);
      if (name) reads.loadEnv.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return reads;
}

/** Windows variables a .bat file reads that nobody sets in it, and that are not configuration. */
const SYSTEM_VARIABLES = new Set(['ERRORLEVEL', 'RANDOM', 'TEMP', 'TMP', 'CD', 'DATE', 'TIME', 'PATH', 'HOME', 'PWD', 'USER', 'USERPROFILE']);

/** The environment variables a script or pipeline file reads (not the ones it assigns itself, not system variables, not GitLab's predefined CI_*). */
export function envReadsInShell(source: string, kind: 'sh' | 'bat' | 'yml'): Set<string> {
  const reads = new Set<string>();
  if (kind === 'bat') {
    const text = source.split('\n').filter((line) => !/^\s*(REM\b|::)/i.test(line)).join('\n');
    const assigned = new Set([...text.matchAll(/\bset\s+"?([A-Za-z][A-Za-z0-9_]*)=/gi)].map((m) => (m[1] as string).toUpperCase()));
    for (const m of [...text.matchAll(/%([A-Z][A-Z0-9_]*)%/g), ...text.matchAll(/\bdefined\s+([A-Z][A-Z0-9_]*)/gi)]) {
      const name = (m[1] as string).toUpperCase();
      if (!assigned.has(name) && !SYSTEM_VARIABLES.has(name)) reads.add(name);
    }
    return reads;
  }
  const text = source.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
  const assigned = new Set([...text.matchAll(/^\s*(?:export\s+|local\s+|readonly\s+)?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1] as string));
  for (const m of [...text.matchAll(/\$\{([A-Z][A-Z0-9_]*)(?=[:}#%/+\-=?])/g), ...text.matchAll(/\$([A-Z][A-Z0-9_]+)\b/g), ...text.matchAll(/\bexport\s+([A-Z][A-Z0-9_]*)\s*$/gm)]) {
    const name = m[1] as string;
    if (kind === 'sh' ? !assigned.has(name) && !SYSTEM_VARIABLES.has(name) : !name.startsWith('CI_')) reads.add(name);
  }
  return reads;
}

export interface Entry {
  name: string;
  /** The comment lines directly above the variable line. */
  block: string;
  secret: boolean;
  readFrom: string;
}

/** The documented variables of a .env.example text: the commented `# NAME=...` lines with the comment block above each. */
export function documentedVariables(text: string): Entry[] {
  const lines = text.split('\n');
  const entries: Entry[] = [];
  lines.forEach((line, index) => {
    const match = /^# ([A-Z][A-Z0-9_]*)=/.exec(line);
    if (!match) return;
    const block: string[] = [];
    for (let i = index - 1; i >= 0 && (lines[i] as string).startsWith('#'); i--) block.unshift(lines[i] as string);
    const joined = block.join('\n');
    entries.push({ name: match[1] as string, block: joined, secret: /\| Secret: YES\b/.test(joined), readFrom: /^# Read from: (.*)$/m.exec(joined)?.[1] ?? '' });
  });
  return entries;
}

/** Entries that lack a description or one of the metadata lines. */
export function missingMetadata(entries: Entry[]): string[] {
  const required: Array<[string, RegExp]> = [
    ['Read from:', /^# Read from: \S/m],
    ['Values:', /^# Values: \S/m],
    ['Default:', /^# Default: .+/m],
    ['Required:', /^# Default: .*\| Required: \S/m],
    ['Secret:', /^# Default: .*\| Secret: (no|YES)\b/m],
    ['Example:', /^# Example[^:\n]*: \S/m],
  ];
  const problems: string[] = [];
  for (const entry of entries) {
    if (!entry.block.split('\n').some((line) => !/^# (Read from|Values|Default|Example[^:]*):/.test(line) && /^# \S/.test(line))) problems.push(`${entry.name}: no description line`);
    for (const [label, pattern] of required) if (!pattern.test(entry.block)) problems.push(`${entry.name}: no "${label}" line`);
  }
  return problems;
}

/** Names that appear in `wanted` but not in `documented`. */
export const missingFrom = (wanted: Iterable<string>, documented: Iterable<string>): string[] => {
  const have = new Set(documented);
  return [...new Set(wanted)].filter((name) => !have.has(name)).sort();
};

/** Rows of the README "Configuration reference" tables: `| \`NAME\` | purpose | default | required | secret |`. */
export function referenceTableRows(readme: string): Array<{ name: string; secret: string; cells: number }> {
  const start = readme.indexOf('\n## Configuration reference');
  if (start < 0) return [];
  const rest = readme.slice(start + 1);
  const end = rest.indexOf('\n## ', 3);
  const section = end < 0 ? rest : rest.slice(0, end);
  return section
    .split('\n')
    .map((line) => ({ line, match: /^\| `([A-Z][A-Z0-9_]*)` \|/.exec(line) }))
    .filter((row) => row.match)
    .map(({ line, match }) => {
      const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
      return { name: (match as RegExpExecArray)[1] as string, secret: (cells[4] ?? '').trim(), cells: cells.length };
    });
}

/** Differences between the README table and the documented entries: names in only one of them, duplicates, a Secret column that disagrees. */
export function tableProblems(rows: Array<{ name: string; secret: string; cells: number }>, entries: Entry[]): string[] {
  const problems: string[] = [];
  const names = rows.map((r) => r.name);
  for (const name of missingFrom(entries.map((e) => e.name), names)) problems.push(`README table has no row for ${name}`);
  for (const name of missingFrom(names, entries.map((e) => e.name))) problems.push(`README table lists ${name}, which .env.example does not`);
  for (const name of names.filter((n, i) => names.indexOf(n) !== i)) problems.push(`README table lists ${name} twice`);
  for (const row of rows) {
    if (row.cells !== 5) problems.push(`${row.name}: the row has ${row.cells} cells, expected 5 (Name, Purpose, Default, Required, Secret)`);
    const entry = entries.find((e) => e.name === row.name);
    if (entry && (row.secret === 'YES') !== entry.secret) problems.push(`${row.name}: README Secret column says "${row.secret}", .env.example says ${entry.secret ? 'YES' : 'no'}`);
    if (entry && row.secret !== 'YES' && row.secret !== 'no') problems.push(`${row.name}: README Secret column must be "YES" or "no", got "${row.secret}"`);
  }
  return problems;
}

/** Problems with a .env.local.example: a secret without an entry, an entry that is not a secret, a value that looks real instead of a "<placeholder>". */
export function localExampleProblems(text: string, entries: Entry[]): string[] {
  const problems: string[] = [];
  const secrets = entries.filter((e) => e.secret).map((e) => e.name);
  const listed = [...text.matchAll(/^#? ?([A-Z][A-Z0-9_]*)=(.*)$/gm)].map((m) => ({ name: m[1] as string, value: (m[2] as string).trim() }));
  for (const name of missingFrom(secrets, listed.map((l) => l.name))) problems.push(`.env.local.example has no entry for the secret ${name}`);
  for (const { name, value } of listed) {
    if (!secrets.includes(name)) problems.push(`.env.local.example lists ${name}, which .env.example does not mark Secret: YES`);
    if (value !== '' && !/^"<[a-z0-9][a-z0-9 -]*>"$/.test(value)) problems.push(`${name}: the value must be a double-quoted <placeholder>, not a real-looking value`);
  }
  return problems;
}

/** Entries whose "Read from" contradicts how the code reads them. */
export function readFromProblems(entries: Entry[], viaLoadEnv: Set<string>, realOnly: Set<string>): string[] {
  const problems: string[] = [];
  for (const entry of entries) {
    const saysRealOnly = /^the real environment only/i.test(entry.readFrom);
    if (viaLoadEnv.has(entry.name) && saysRealOnly) problems.push(`${entry.name}: read through loadEnv(), but "Read from" says the real environment only`);
    if (!viaLoadEnv.has(entry.name) && realOnly.has(entry.name) && !saysRealOnly) problems.push(`${entry.name}: read only from the real environment, but "Read from" says "${entry.readFrom}"`);
  }
  return problems;
}

/** Internal links (`](#anchor)`) of a Markdown text that point at no heading (GitHub's slug rules). */
export function brokenAnchors(markdown: string): string[] {
  const slug = (heading: string) =>
    heading
      .replace(/`/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9 _-]/g, '')
      .trim()
      .replace(/ /g, '-');
  const slugs = new Set(markdown.split('\n').filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, ''))));
  return [...new Set([...markdown.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1] as string))].filter((anchor) => !slugs.has(anchor)).sort();
}

const TIP_TITLE = 'TIP - quoting values (dotenv rules)';
export const countOccurrences = (text: string, needle: string) => text.split(needle).length - 1;

// ---- what the code reads, computed once ---------------------------------------------------------------------------

const utilsDist = path.join(path.dirname(require.resolve('@automation/referenced-automation-utils')));
const readDist = (relative: string) => fs.readFileSync(path.join(utilsDist, relative), 'utf8');
const distFiles = (dir = ''): string[] =>
  fs.readdirSync(path.join(utilsDist, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(dir, entry.name);
    return entry.isDirectory() ? distFiles(relative) : entry.name.endsWith('.js') ? [relative] : [];
  });

/** Computes a value on first use and keeps it (parsing the whole utils package once is enough for every test). */
const once = <T>(compute: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= compute());
};

/** The keys createPlaywrightConfig, the logger, the random utilities and loadEnv read - from the BUILT utils package this repo runs. */
const sharedKeys = once((): EnvReads => {
  const merged: EnvReads = { loadEnv: new Set(), processEnv: new Set() };
  for (const file of ['playwright/config.js', 'logger/logger.js', 'random/randomUtils.js', 'config/env.js']) {
    const reads = envReadsInCode(readDist(file), file);
    // env.js: ENV / ENVIRONMENT choose the file, so they are real-environment only whatever env.get('ENV') answers afterwards
    if (file !== 'config/env.js') reads.loadEnv.forEach((n) => merged.loadEnv.add(n));
    reads.processEnv.forEach((n) => merged.processEnv.add(n));
  }
  return merged;
});

/** Everything any utils module reads (the REMOTE_*, mainframe ... keys too): a documented key may be read there. */
const everythingUtilsReads = once((): Set<string> => {
  const all = new Set<string>();
  for (const file of distFiles()) {
    const reads = envReadsInCode(readDist(file), file);
    reads.loadEnv.forEach((n) => all.add(n));
    reads.processEnv.forEach((n) => all.add(n));
  }
  return all;
});

const CODE_DIRS = ['src', 'tests/support', 'tests/generated', 'features/steps'];
const repoReads = once((): EnvReads & { shell: Set<string> } => {
  const reads = { loadEnv: new Set<string>(), processEnv: new Set<string>(), shell: new Set<string>() };
  const codeFiles = [...CODE_DIRS.flatMap((dir) => filesUnder(dir, /\.ts$/)), 'playwright.config.ts'];
  for (const file of codeFiles) {
    const found = envReadsInCode(read(file), file);
    found.loadEnv.forEach((n) => reads.loadEnv.add(n));
    found.processEnv.forEach((n) => reads.processEnv.add(n));
  }
  for (const file of filesUnder('scripts', /\.(sh|bat)$/)) envReadsInShell(read(file), file.endsWith('.bat') ? 'bat' : 'sh').forEach((n) => reads.shell.add(n));
  if (exists('.gitlab-ci.yml')) envReadsInShell(read('.gitlab-ci.yml'), 'yml').forEach((n) => reads.shell.add(n));
  return reads;
});

/** A recording that holds every kind of credential with a FIXED variable name; the converter's own answer says which names it writes. */
const converterVariables = once((): string[] => {
  const join = (...parts: string[]) => parts.join('');
  const recording = [
    "import { test } from '@playwright/test';",
    "test('probe', async ({ page }) => {",
    "  await page.getByLabel('Password').fill('typed-value');",
    `  await page.setExtraHTTPHeaders({ 'x-a': '${join('Bearer', ' ', 'abcdef', '123456')}' });`,
    `  await page.setExtraHTTPHeaders({ 'x-b': '${join('Basic', ' ', 'dXNlcjpwYXNz', 'd29yZA==')}' });`,
    `  await page.setExtraHTTPHeaders({ 'x-c': '${join('eyJhbGciOiJIUzI1NiJ9', '.', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'abcdef123456')}' });`,
    '});',
  ].join('\n');
  return convertCodegen(recording, { source: 'probe.spec.ts' }).envVars;
});

/** Keys that are documented although no code of this repo or the utils package reads them, each with the reason. */
const PASS_THROUGH: Record<string, string> = {
  TZ: 'read by Node itself (Date, Intl), from the real environment only - no code here or in utils mentions it',
};

const documented = documentedVariables(read('.env.example'));
const documentedNames = documented.map((e) => e.name);

// ---- Windows documentation helpers (from the old tests/windowsDocs.spec.ts) ----

const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string>; bin: Record<string, string> };

/** Everything a person copies commands from: README, docs/, CONTRIBUTING, the CLI usage text, the helper scripts, the pipeline. (CHANGELOG is history, not instructions.) */
const DOC_FILES = ['README.md', 'CONTRIBUTING.md', ...filesUnder('docs', /\.md$/), ...filesUnder('src/cli', /\.ts$/), ...filesUnder('scripts', /./), '.gitlab-ci.yml'].filter(exists);

const EXPLANATION = /depends on this package|dependent project/i;

/** Lines that run `npx <one of this package's own commands>` without saying, on the same line or in the 8 lines above, that it is for a project that depends on this package. */
export function npxOwnBinProblems(text: string, bins: string[], window = 8): string[] {
  const lines = text.split('\n');
  const problems: string[] = [];
  lines.forEach((line, index) => {
    for (const bin of bins) {
      if (!new RegExp(`\\bnpx\\s+(?:--?\\S+\\s+)*${bin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(line)) continue;
      const context = lines.slice(Math.max(0, index - window), index + 1).join('\n');
      if (!EXPLANATION.test(context)) problems.push(`line ${index + 1}: "${line.trim().slice(0, 80)}" runs npx ${bin} without saying it is for a project that depends on this package`);
    }
  });
  return problems;
}

/** `playwright test` followed by a path that contains a backslash (it finds no tests: Playwright matches the pattern, not the path). */
export function backslashTestPaths(text: string): string[] {
  return text.split('\n').flatMap((line, index) => (/\bplaywright test\b[^\n]*?\s[^\s"'`|;&]*\\[^\s]*/.test(line) ? [`line ${index + 1}: ${line.trim().slice(0, 100)}`] : []));
}

/** npm aliases that must exist so a package's own bin can be run inside its own repo: for each bin, a script `node <the bin's path>`. */
export function binAliasProblems(scripts: Record<string, string>, bin: Record<string, string>): string[] {
  const commands = Object.entries(scripts);
  return Object.entries(bin).flatMap(([name, file]) => {
    const command = `node ${file.replace(/^\.\//, '')}`;
    return commands.some(([, value]) => value === command) ? [] : [`bin "${name}" has no npm script whose command is "${command}"`];
  });
}

interface Fence {
  lang: string;
  start: number;
  end: number;
  body: string[];
}
const fences = (markdown: string): Fence[] => {
  const lines = markdown.split('\n');
  const found: Fence[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*```(\w*)\s*$/.exec(lines[i] as string);
    if (!open) continue;
    let end = i + 1;
    while (end < lines.length && !/^\s*```\s*$/.test(lines[end] as string)) end++;
    found.push({ lang: open[1] as string, start: i, end, body: lines.slice(i + 1, end) });
    i = end;
  }
  return found;
};

/** A bash block that sets an environment variable for a command (`NAME=value npx ...`, `export NAME=`) or uses a `(cd x && y)` subshell must be followed, within 3 lines, by a PowerShell block. */
export function posixOnlyExamples(markdown: string): string[] {
  const blocks = fences(markdown);
  const posix = /^\s*(?:export\s+[A-Z][A-Z0-9_]*=|[A-Z][A-Z0-9_]*=\S*(?:\s+[A-Z][A-Z0-9_]*=\S*)*\s+(?:npx|npm|node)\b|\(cd [^)]*&&)/;
  return blocks.flatMap((block, index) => {
    if (!['bash', 'sh', 'shell', ''].includes(block.lang) || !block.body.some((line) => posix.test(line))) return [];
    const next = blocks[index + 1];
    return next && next.lang === 'powershell' && next.start - block.end <= 3 ? [] : [`line ${block.start + 1}: a bash example that needs a PowerShell equivalent right after it`];
  });
}

/** An echoed `set BROWSER=... && ...` hint (cmd only) must be followed within 2 lines by the PowerShell form. */
export function cmdOnlyBrowserHints(text: string): string[] {
  const lines = text.split('\n');
  return lines.flatMap((line, index) => (/\bset BROWSER=\w+/i.test(line) && !lines.slice(index, index + 3).some((l) => l.includes('$env:BROWSER')) ? [`line ${index + 1}: ${line.trim()}`] : []));
}

/** The "Windows first run" section of the README. */
export function windowsSection(readme: string): string {
  const start = readme.indexOf('\n## Windows first run');
  if (start < 0) return '';
  const rest = readme.slice(start + 1);
  const end = rest.indexOf('\n## ', 3);
  return end < 0 ? rest : rest.slice(0, end);
}

// ---- .env.example is the complete, consistent configuration reference (the old envDocs tests) ----

Then('the configuration discovery is not vacuous', () => {
  const shared = sharedKeys();
  const sharedAll = new Set([...shared.loadEnv, ...shared.processEnv]);
  check(sharedAll.size >= 30, `shared keys found in the built utils package: expected at least 30, got ${sharedAll.size}`);
  for (const name of ['BROWSER', 'HEADLESS', 'BASE_URL', 'WORKERS', 'RETRIES', 'TEST_TIMEOUT_MS', 'TEST_ID_ATTRIBUTE', 'LOG_LEVEL', 'LOG_FILE', 'RANDOM_SEED', 'ENV', 'ENVIRONMENT', 'CI', 'TEST_WORKER_INDEX', 'NO_COLOR', 'FORCE_COLOR'])
    check(sharedAll.has(name), `${name} is read by the shared utils code but was not found`);
  const repo = repoReads();
  const repoAll = new Set([...repo.loadEnv, ...repo.processEnv, ...repo.shell]);
  check(repoAll.size >= 6, `keys this repo reads itself: expected at least 6, got ${repoAll.size}`);
  for (const name of ['BASE_URL', 'UI_PASSWORD', 'NPM_REGISTRY_URL', 'USE_LOCAL_PACKAGES', 'PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD', 'PLAYWRIGHT_DOWNLOAD_HOST', 'AUDIT_RUN_GATES'])
    check(repoAll.has(name), `${name} is read by this repo but was not found`);
  check(documentedNames.length >= 40, `variables documented in .env.example: expected at least 40, got ${documentedNames.length}`);
  check(new Set(documentedNames).size === documentedNames.length, 'a variable is documented twice in .env.example');
  check(everythingUtilsReads().size > sharedAll.size, 'the whole utils package should read more keys than the shared subset');
  for (const name of ['UI_PASSWORD', 'UI_BEARER_TOKEN', 'UI_BASIC_CREDENTIAL', 'UI_JWT'])
    check(converterVariables().includes(name), `the converter probe should find the fixed credential name ${name}`);
});

Then('every variable this repo reads is documented in .env.example', () => {
  const repo = repoReads();
  checkEqual(missingFrom([...repo.loadEnv, ...repo.processEnv, ...repo.shell], documentedNames), [], 'read by src/, playwright.config.ts, scripts/, tests/support, tests/generated, features/steps or .gitlab-ci.yml but missing from .env.example');
});

Then('every variable the shared utils code reads is documented in .env.example', () => {
  const shared = sharedKeys();
  checkEqual(missingFrom([...shared.loadEnv, ...shared.processEnv], documentedNames), [], 'read by the built utils package but missing from .env.example');
});

Then('every converter key is documented and .env.example documents nothing that nothing reads', () => {
  const converter = converterVariables();
  checkEqual(missingFrom(converter, documentedNames), [], 'written by the converter but missing from .env.example');
  const repo = repoReads();
  const shared = sharedKeys();
  const readSomewhere = new Set([...repo.loadEnv, ...repo.processEnv, ...repo.shell, ...shared.loadEnv, ...shared.processEnv, ...everythingUtilsReads(), ...converter, ...Object.keys(PASS_THROUGH)]);
  checkEqual(missingFrom(documentedNames, readSomewhere), [], 'documented but read by no code (add it to PASS_THROUGH with a reason only if something outside the code reads it)');
});

Then('the pass-through list is not stale', () => {
  const repo = repoReads();
  const code = new Set([...repo.loadEnv, ...repo.processEnv, ...repo.shell, ...everythingUtilsReads(), ...converterVariables()]);
  for (const [name, reason] of Object.entries(PASS_THROUGH)) {
    check(documentedNames.includes(name), `${name} is in PASS_THROUGH but not documented`);
    check(reason.length > 20, `${name} needs a reason longer than 20 characters`);
    check(!code.has(name), `${name} is read by code, so it does not belong in PASS_THROUGH`);
  }
});

Then('every entry in .env.example has a description and all the metadata lines', () => {
  checkEqual(missingMetadata(documented), [], 'entries missing metadata');
});

Then('the Read from lines agree with how the code reads each variable', () => {
  const repo = repoReads();
  const shared = sharedKeys();
  const viaLoadEnv = new Set([...repo.loadEnv, ...shared.loadEnv, ...converterVariables()]);
  const realOnly = new Set([...repo.processEnv, ...repo.shell, ...shared.processEnv, ...Object.keys(PASS_THROUGH)]);
  checkEqual(readFromProblems(documented, viaLoadEnv, realOnly), [], 'Read from problems');
  for (const name of ['LOG_LEVEL', 'LOG_TO_FILE', 'LOG_FILE', 'LOG_FILE_PER_WORKER', 'NO_COLOR', 'FORCE_COLOR', 'RANDOM_SEED', 'CI', 'TZ', 'ENV', 'ENVIRONMENT', 'NPM_REGISTRY_URL'])
    check(/^the real environment only/i.test(documented.find((e) => e.name === name)?.readFrom ?? ''), `${name} is real environment only`);
  for (const name of ['BROWSER', 'HEADLESS', 'BASE_URL', 'WORKERS', 'UI_PASSWORD'])
    check(/^\.env files or the real environment/.test(documented.find((e) => e.name === name)?.readFrom ?? ''), `${name} may come from a .env file`);
});

Then('the quoting tip appears exactly once and the header explains the secret file name and the three shells', () => {
  const text = read('.env.example');
  check(countOccurrences(text, TIP_TITLE) === 1, `the quoting tip should appear exactly once, got ${countOccurrences(text, TIP_TITLE)}`);
  check(text.includes('.env.<ENV>.local'), 'the header should name .env.<ENV>.local');
  check(text.includes('NOT .env.local'), 'the header should warn against .env.local');
  for (const shell of ['bash / zsh :', 'PowerShell :', 'cmd.exe    :']) check(text.includes(shell), `the header should cover ${shell}`);
  check(text.includes('Copy-Item .env.local.example'), 'the header should show Copy-Item .env.local.example');
});

Then('the README configuration table lists exactly the documented variables with the same Secret marks', () => {
  const readme = read('README.md');
  const rows = referenceTableRows(readme);
  check(rows.length >= 40, `rows found in the README table: expected at least 40, got ${rows.length}`);
  checkEqual(tableProblems(rows, documented), [], 'README table problems');
  checkEqual(rows.filter((r) => r.secret === 'YES').map((r) => r.name).sort(), documented.filter((e) => e.secret).map((e) => e.name).sort(), 'secret rows');
});

Then('the README configuration section says which keys are shared and links the utils documentation', () => {
  const readme = read('README.md');
  const section = readme.slice(readme.indexOf('## Configuration reference'));
  for (const needle of ['Shared keys', 'Repo-specific keys', 'referenced-automation-utils/blob/master/.env.example', 'referenced-automation-utils#configuration-reference'])
    check(section.includes(needle), `the Configuration reference section should contain "${needle}"`);
});

Then('every internal link of the README points at a heading', () => {
  checkEqual(brokenAnchors(read('README.md')), [], 'broken README anchors');
});

Then('.env.local.example has an entry for every secret and only placeholder values', () => {
  check(exists('.env.local.example'), '.env.local.example should exist');
  check(documented.filter((e) => e.secret).length >= 1, 'at least one secret should be documented');
  checkEqual(localExampleProblems(read('.env.local.example'), documented), [], '.env.local.example problems');
});

Then('the secret template is not git-ignored while the real secret files are', () => {
  const ignore = read('.gitignore').split('\n').map((l) => l.trim());
  check(ignore.includes('.env.*.local'), '.gitignore should list .env.*.local');
  check(!ignore.includes('.env.local.example'), '.gitignore must not list the .env.local.example template');
  check(!ignore.includes('.env.example'), '.gitignore must not list .env.example');
});

// ---- envDocs negative controls: each checker must be able to fail ----

const ENV_SNIPPET = `
    import { loadEnv } from '@automation/referenced-automation-utils';
    const env = loadEnv();
    // env.get('COMMENTED_OUT') is only a comment and must not count
    const a = env.get('SOME_NEW_KEY');
    const b = env.getInt('ANOTHER_NEW_KEY', 5);
    const c = process.env.THIRD_NEW_KEY;
    const d = process.env['FOURTH_NEW_KEY'];
    const e = loadEnv().getBoolean('FIFTH_NEW_KEY', false);
    const f = process.env[dynamicName];
    const g = map.get('NOT_AN_ENV_READ');
    createPlaywrightConfig({ baseUrlKey: 'SIXTH_NEW_KEY' });
  `;
const EXAMPLE_WITHOUT_THEM = `# Which browser.\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: BROWSER=firefox\n# BROWSER=chromium\n`;

Then('the code-reads negative control reports exactly the synthetic keys', () => {
  const reads = envReadsInCode(ENV_SNIPPET);
  checkEqual([...reads.loadEnv].sort(), ['ANOTHER_NEW_KEY', 'FIFTH_NEW_KEY', 'SIXTH_NEW_KEY', 'SOME_NEW_KEY'], 'loadEnv reads of the snippet');
  checkEqual([...reads.processEnv].sort(), ['FOURTH_NEW_KEY', 'THIRD_NEW_KEY'], 'processEnv reads of the snippet');
});

Then('the missing-documentation negative control reports the synthetic keys', () => {
  const reads = envReadsInCode(ENV_SNIPPET);
  const wanted = [...reads.loadEnv, ...reads.processEnv];
  checkEqual(missingFrom(wanted, documentedVariables(EXAMPLE_WITHOUT_THEM).map((e) => e.name)), ['ANOTHER_NEW_KEY', 'FIFTH_NEW_KEY', 'FOURTH_NEW_KEY', 'SIXTH_NEW_KEY', 'SOME_NEW_KEY', 'THIRD_NEW_KEY'], 'undocumented reads');
  checkEqual(missingFrom(['BROWSER'], documentedVariables(EXAMPLE_WITHOUT_THEM).map((e) => e.name)), [], 'BROWSER is documented in the example');
});

Then('the shell-reads negative control reports exactly the synthetic keys', () => {
  checkEqual([...envReadsInShell('# ${COMMENTED:-}\nLOCAL=0\nif [ -n "${NPM_THING:-}" ]; then echo "$LOCAL"; fi\nexport PLAYWRIGHT_THING', 'sh')].sort(), ['NPM_THING', 'PLAYWRIGHT_THING'], 'sh reads');
  checkEqual([...envReadsInShell('REM %COMMENTED%\nset "LOCAL=1"\nif defined USE_THING echo %LOCAL% %TEMP%\nif "%OTHER_THING%"=="1" echo x', 'bat')].sort(), ['OTHER_THING', 'USE_THING'], 'bat reads');
  checkEqual([...envReadsInShell('  - if [ -n "${REG:-}" ]; then echo $CI_COMMIT_BRANCH; fi\n  - echo ${AUDIT:+--run}', 'yml')].sort(), ['AUDIT', 'REG'], 'yml reads');
});

Then('the metadata negative control reports each missing line by name', () => {
  const entries = documentedVariables(`# What it is for.\n# Read from: x\n# Default: 1 | Required: no | Secret: no\n# Example: A_KEY=1\n# A_KEY=1\n\n# Read from: x\n# Values: x\n# Default: 1 | Secret: no\n# Example: B_KEY=1\n# B_KEY=1\n`);
  checkEqual(entries.map((e) => e.name), ['A_KEY', 'B_KEY'], 'entries of the synthetic example');
  const problems = missingMetadata(entries);
  check(problems.includes('A_KEY: no "Values:" line'), `expected the A_KEY Values problem, got ${JSON.stringify(problems)}`);
  check(problems.includes('B_KEY: no description line'), `expected the B_KEY description problem, got ${JSON.stringify(problems)}`);
  check(problems.includes('B_KEY: no "Required:" line'), `expected the B_KEY Required problem, got ${JSON.stringify(problems)}`);
  check(problems.filter((p) => p.startsWith('A_KEY')).length === 1, `A_KEY should have exactly one problem, got ${JSON.stringify(problems)}`);
  checkEqual(missingMetadata(documented.slice(0, 1)), [], 'the first real entry is complete');
});

Then('the documented-but-unread negative control reports the stale key', () => {
  const documentedText = `${EXAMPLE_WITHOUT_THEM}\n# Stale.\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: STALE_KEY=1\n# STALE_KEY=1\n`;
  const names = documentedVariables(documentedText).map((e) => e.name);
  checkEqual(missingFrom(names, new Set(['BROWSER'])), ['STALE_KEY'], 'stale key reported');
  checkEqual(missingFrom(names, new Set(['BROWSER', 'STALE_KEY'])), [], 'no stale key when it is read');
});

Then('the Read from negative control reports a contradiction both ways', () => {
  const entries = documentedVariables(`# a\n# Read from: the real environment only\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: A=1\n# A=1\n\n# b\n# Read from: .env files or the real environment\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: B=1\n# B=1\n`);
  const problems = readFromProblems(entries, new Set(['A']), new Set(['B']));
  check(problems.length === 2, `expected 2 problems, got ${JSON.stringify(problems)}`);
  check((problems[0] as string).includes('A: read through loadEnv()'), `first problem should be about A, got ${problems[0]}`);
  check((problems[1] as string).includes('B: read only from the real environment'), `second problem should be about B, got ${problems[1]}`);
  checkEqual(readFromProblems(entries, new Set(['B']), new Set(['A'])), [], 'no problems when the claims agree');
});

Then('the table-difference negative control reports synthetic mismatches', () => {
  const entries = documentedVariables(`# a\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: YES - hide it\n# Example: SECRET_KEY=1\n# SECRET_KEY=1\n\n# b\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: PLAIN_KEY=1\n# PLAIN_KEY=1\n`);
  const table = (rows: string) => referenceTableRows(`intro\n## Configuration reference\n\n| Name | Purpose | Default | Required | Secret |\n|---|---|---|---|---|\n${rows}\n## Next\n| \`OUTSIDE\` | x | x | no | no |\n`);
  checkEqual(tableProblems(table('| `SECRET_KEY` | p | d | no | YES |\n| `PLAIN_KEY` | p | d | no | no |'), entries), [], 'a matching table');
  checkEqual(tableProblems(table('| `SECRET_KEY` | p | d | no | YES |'), entries), ['README table has no row for PLAIN_KEY'], 'a missing row');
  checkEqual(tableProblems(table('| `SECRET_KEY` | p | d | no | YES |\n| `PLAIN_KEY` | p | d | no | no |\n| `EXTRA_KEY` | p | d | no | no |'), entries), ['README table lists EXTRA_KEY, which .env.example does not'], 'an extra row');
  checkEqual(tableProblems(table('| `SECRET_KEY` | p | d | no | no |\n| `PLAIN_KEY` | p | d | no | no |'), entries), ['SECRET_KEY: README Secret column says "no", .env.example says YES'], 'a wrong Secret mark');
  check((tableProblems(table('| `SECRET_KEY` | p | d | no | YES |\n| `PLAIN_KEY` | p | no |'), entries)[0] as string).includes('PLAIN_KEY: the row has'), 'a short row is reported');
  checkEqual(table('| `A` | p | d | no | no |').map((r) => r.name), ['A'], 'rows after the next ## heading are not part of the section');
});

Then('the local-example negative control reports synthetic problems', () => {
  const entries = documentedVariables(`# a\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: YES - hide it\n# Example: SECRET_KEY=1\n# SECRET_KEY=\n\n# b\n# Read from: x\n# Values: x\n# Default: x | Required: no | Secret: no\n# Example: PLAIN_KEY=1\n# PLAIN_KEY=\n`);
  checkEqual(localExampleProblems('# SECRET_KEY="<secret-key>"\n', entries), [], 'a correct template');
  checkEqual(localExampleProblems('# note only\n', entries), ['.env.local.example has no entry for the secret SECRET_KEY'], 'a missing secret');
  check((localExampleProblems('# SECRET_KEY="<secret-key>"\n# PLAIN_KEY="<plain>"\n', entries)[0] as string).includes('PLAIN_KEY, which .env.example does not mark Secret: YES'), 'a non-secret listed');
  checkEqual(localExampleProblems('SECRET_KEY=hunter2\n', entries), ['SECRET_KEY: the value must be a double-quoted <placeholder>, not a real-looking value'], 'a real-looking value');
  const realLooking = ['Xk9', 'sjd8', 'fh2'].join(''); // assembled: a literal here would be flagged by the repo's own secret scan
  check((localExampleProblems(`# SECRET_KEY="${realLooking}"\n`, entries)[0] as string).includes('not a real-looking value'), 'a quoted real-looking value');
});

Then('the TIP-count and anchor negative controls can fail', () => {
  check(countOccurrences(`${TIP_TITLE}\nmore\n${TIP_TITLE}`, TIP_TITLE) === 2, 'two tips counted');
  check(countOccurrences('no tip here', TIP_TITLE) === 0, 'no tip counted');
  checkEqual(brokenAnchors('# Title\n\n## First part (`x`)\n\nsee [a](#first-part-x) and [b](#no-such-heading)'), ['no-such-heading'], 'a broken anchor reported');
  checkEqual(brokenAnchors('## Section: one, two\n[a](#section-one-two)'), [], 'a good anchor accepted');
});

// ---- working inside the repo on Windows (the old windowsDocs tests) ----

Then('package.json has the converter aliases and every bin has an npm script that runs it', () => {
  check(pkg.scripts['codegen-to-tests'] === 'node dist/cli/codegenToTests.js', `codegen-to-tests should run the converter, got "${pkg.scripts['codegen-to-tests']}"`);
  check(pkg.scripts['convert:codegen'] === 'node dist/cli/codegenToTests.js', 'the older name convert:codegen keeps working');
  check(Object.keys(pkg.bin).length > 0, 'package.json should declare at least one bin');
  checkEqual(binAliasProblems(pkg.scripts, pkg.bin), [], 'bins without an npm alias');
  check(pkg.scripts.clean === 'rimraf --glob dist "*.tgz"', 'the clean script expands *.tgz itself (a shell that does not fails with "Illegal characters in path")');
});

Then('the converter starts through its npm script and prints its usage', () => {
  check(exists('dist/cli/codegenToTests.js'), 'dist is built (pretest runs npm run build)');
  const run = spawnSync('npm run codegen-to-tests --silent -- --help', { shell: true, cwd: root, encoding: 'utf8' });
  check(run.status === 0, `the converter --help should exit 0, got ${run.status}: ${run.stderr}`);
  // Adapted for the BDD-only converter (Phase 1b chunk 1): the first line now says the output is a Gherkin feature.
  check(run.stdout.includes("ui-codegen-to-playwright - turn a Playwright recording into a Gherkin feature written in this framework's BDD steps"), `the usage first line should describe the feature output, got:\n${run.stdout.slice(0, 300)}`);
  check(run.stdout.includes('Usage:'), 'the usage should have a Usage: section');
  check(run.stdout.includes('--page-objects'), 'the usage should mention --page-objects');
});

Then('the usage text shows the in-repo forms and labels the npx form for dependent projects', () => {
  const usage = read('src/cli/codegenToTests.ts');
  check(usage.includes('npm run codegen-to-tests -- recordings/login.spec.ts'), 'the usage should show the npm run form');
  check(usage.includes('node dist/cli/codegenToTests.js recordings/login.spec.ts'), 'the usage should show the node form');
  check(usage.includes('npm run build'), 'the usage should mention npm run build');
  check(/From a project that depends on this package[^]*npx ui-codegen-to-playwright recordings\/login\.spec\.ts/.test(usage), 'the npx form should be labelled as the one for a project that depends on this package');
});

Then('no document runs npx of an own bin without saying it is for a dependent project', () => {
  for (const required of ['README.md', 'CONTRIBUTING.md', 'src/cli/codegenToTests.ts', '.gitlab-ci.yml', 'scripts/setup.bat'])
    check(DOC_FILES.includes(required), `DOC_FILES should include ${required}`);
  const bins = Object.keys(pkg.bin);
  for (const file of DOC_FILES) checkEqual(npxOwnBinProblems(read(file), bins), [], `npx own-bin problems in ${file}`);
  check(read('README.md').includes('**From a project that depends on this package**'), 'the README shows the npx form once, with the explanation');
});

Then('the generated features carry the header the converter writes', () => {
  // Adapted (Phase 1b): the old check compared tests/generated/*.spec.ts against converter output; the converter
  // now writes features/generated-*.feature, so the committed generated features must carry its header comment.
  const generated = filesUnder('features', /^generated-.*\.feature$/);
  check(generated.length > 0, 'there should be committed generated features to check');
  for (const file of generated) check(/^# Generated by ui-codegen-to-playwright from /m.test(read(file)), `${file} should carry the converter header`);
});

Then('the README has the Windows first run section with the promised contents', () => {
  const readme = read('README.md');
  const section = windowsSection(readme);
  check(section !== '', 'the heading "## Windows first run" should exist');
  for (const needle of [
    '.\\scripts\\setup.bat',
    '.\\scripts\\setup.bat --local',
    'npm run build',
    'npm run install:browsers',
    'npm test',
    // BDD-only: the dialogs tests are scenarios now, selected by title in the bdd project
    // (this needle was 'tests/dialogs.spec.ts' before the Phase 1b conversion).
    '--project=bdd -g "dialogs"',
    '-g "',
    '--project=',
    '$env:BROWSER = "msedge"',
    'Remove-Item Env:BROWSER',
    "'tsc' is not recognized",
    'Cannot find module',
    'No tests found',
    'Illegal characters in path',
    'rimraf --glob dist "*.tgz"',
    "'ui-codegen-to-playwright' is not recognized",
    'npm run codegen-to-tests --',
    "Executable doesn't exist",
    'npx playwright install',
    'PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD',
    '.env.qa.local',
    'LOG_LEVEL',
    'real environment',
  ])
    check(section.includes(needle), `the Windows first run section should contain "${needle}"`);
  check(!/JAVA_HOME|JDK/.test(readme), 'sap-only advice does not belong here');
});

Then('no document selects a Playwright test file with a backslash path', () => {
  for (const file of [...DOC_FILES, 'package.json']) checkEqual(backslashTestPaths(read(file)), [], `backslash test paths in ${file}`);
});

Then('every bash-only example in the README has a PowerShell form next to it', () => {
  const readme = read('README.md');
  check(fences(readme).filter((f) => f.lang === 'powershell').length >= 8, 'the README should have at least 8 PowerShell blocks');
  checkEqual(posixOnlyExamples(readme), [], 'bash examples without a PowerShell twin');
});

Then('the setup scripts show the PowerShell forms', () => {
  for (const file of filesUnder('scripts', /\.bat$/)) checkEqual(cmdOnlyBrowserHints(read(file)), [], `cmd-only browser hints in ${file}`);
  check(read('scripts/setup.bat').includes('.\\scripts\\setup.bat'), 'setup.bat should tell a PowerShell user how to call it');
  check(read('scripts/setup.bat').includes('$env:BROWSER = "msedge"; npm test'), 'setup.bat should show the PowerShell form of set BROWSER=...');
});

Then('the VS Code launch configuration works on Windows', () => {
  const launch = read('.vscode/launch.json');
  check(!launch.includes('${relativeFile}'), 'launch.json must not use ${relativeFile} (backslashes)');
  check(launch.includes('${fileBasename}'), 'launch.json should use ${fileBasename}');
  const programs = [...launch.matchAll(/"program":\s*"\$\{workspaceFolder\}\/([^"]+)"/g)].map((m) => m[1] as string);
  check(programs.length > 0, 'launch.json should declare at least one program');
  for (const program of programs) {
    check(program.endsWith('.js'), `${program}: node_modules/.bin entries are shell scripts on Windows`);
    check(exists(program), `${program} should exist`);
  }
});

// ---- windowsDocs negative controls: each checker must be able to fail ----

const WIN_BINS = ['ui-codegen-to-playwright'];

Then('the npx-of-own-bin negative control flags and accepts the synthetic lines', () => {
  check(npxOwnBinProblems('npx ui-codegen-to-playwright recordings/x.spec.ts', WIN_BINS).length === 1, 'flagged alone');
  checkEqual(npxOwnBinProblems('Run `npx ui-codegen-to-playwright x` (for a project that depends on this package).', WIN_BINS), [], 'accepted with the explanation on the same line');
  const good = ['From a project that depends on this package:', '', '```', 'npx ui-codegen-to-playwright x', '```'].join('\n');
  checkEqual(npxOwnBinProblems(good, WIN_BINS), [], 'accepted with the explanation within 8 lines above');
  const far = ['A dependent project may do this.', ...Array.from({ length: 9 }, () => 'filler'), 'npx ui-codegen-to-playwright x'].join('\n');
  check(npxOwnBinProblems(far, WIN_BINS).length === 1, 'flagged when the explanation is further away');
  const near = ['A dependent project may do this.', ...Array.from({ length: 7 }, () => 'filler'), 'npx ui-codegen-to-playwright x'].join('\n');
  checkEqual(npxOwnBinProblems(near, WIN_BINS), [], 'accepted within the window');
  checkEqual(npxOwnBinProblems('npx playwright test\nnpm run codegen-to-tests -- x\nnpx ui-codegen-to-playwright-other', WIN_BINS), [], 'other commands are not flagged');
  check(npxOwnBinProblems('npx -y ui-codegen-to-playwright x', WIN_BINS).length === 1, 'npx with a flag is flagged');
});

Then('the backslash-path negative control flags and accepts the synthetic lines', () => {
  check(backslashTestPaths('npx playwright test tests\\dialogs.spec.ts').length === 1, 'a backslash path is flagged');
  check(backslashTestPaths('npx playwright test --project=chromium tests\\dialogs.spec.ts --headed').length === 1, 'a backslash path after options is flagged');
  checkEqual(backslashTestPaths('npx playwright test tests/dialogs.spec.ts'), [], 'forward slashes are fine');
  checkEqual(backslashTestPaths('npx playwright test -g "logs in"'), [], 'a title is fine');
  checkEqual(backslashTestPaths('cd C:\\work\\repo\nnpx playwright test'), [], 'a cd line is fine');
});

Then('the bin-alias negative control detects a bin without an alias', () => {
  const bin = { 'my-tool': './dist/cli/tool.js' };
  checkEqual(binAliasProblems({ 'run-tool': 'node dist/cli/tool.js' }, bin), [], 'an alias that runs the same file');
  check(binAliasProblems({ build: 'tsc' }, bin).length === 1, 'no alias at all');
  check(binAliasProblems({ 'run-tool': 'node dist/cli/other.js' }, bin).length === 1, 'an alias that runs something else');
  checkEqual(binAliasProblems({ 'run-tool': 'node dist/cli/tool.js' }, { ...bin, second: './dist/cli/second.js' }), ['bin "second" has no npm script whose command is "node dist/cli/second.js"'], 'a second bin without an alias');
});

Then('the POSIX-only negative control flags and accepts the synthetic blocks', () => {
  const fence = (lang: string, body: string) => `\`\`\`${lang}\n${body}\n\`\`\``;
  check(posixOnlyExamples(fence('bash', 'ENV=stage BROWSER=firefox npx playwright test')).length === 1, 'an inline variable is flagged');
  check(posixOnlyExamples(fence('bash', 'export NPM_REGISTRY_URL="x"')).length === 1, 'an export is flagged');
  check(posixOnlyExamples(fence('bash', '(cd ../utils && ./scripts/create-package.sh --local)')).length === 1, 'a subshell is flagged');
  checkEqual(posixOnlyExamples(`${fence('bash', 'ENV=stage npx playwright test')}\n\n${fence('powershell', '$env:ENV = "stage"; npx playwright test')}`), [], 'a PowerShell twin right after is accepted');
  check(posixOnlyExamples(`${fence('bash', 'ENV=stage npx playwright test')}\n\nlots\nof\ntext\nbetween\n\n${fence('powershell', 'x')}`).length === 1, 'a PowerShell block too far below is flagged');
  checkEqual(posixOnlyExamples(fence('bash', 'npm test\nnpx playwright test tests/dialogs.spec.ts')), [], 'a plain bash block is fine');
  checkEqual(posixOnlyExamples(fence('powershell', '$env:ENV = "stage"; npx playwright test')), [], 'a PowerShell block is fine');
});

Then('the cmd-only browser hint negative control flags and accepts the synthetic lines', () => {
  check(cmdOnlyBrowserHints('echo   set BROWSER=msedge ^&^& npm test').length === 1, 'a cmd-only hint is flagged');
  checkEqual(cmdOnlyBrowserHints('echo   set BROWSER=msedge ^&^& npm test\necho   PowerShell: $env:BROWSER = "msedge"; npm test'), [], 'the PowerShell form next to it is accepted');
  checkEqual(cmdOnlyBrowserHints('echo nothing to see'), [], 'an unrelated echo is fine');
});

Then('the windows-section negative control finds the section and nothing when the heading is missing', () => {
  check(windowsSection('# T\n\n## Windows first run\nbody\n\n## Next\nother') === '## Windows first run\nbody\n', 'the section is found');
  check(windowsSection('# T\n\n## Something else\nbody') === '', 'no section when the heading is missing');
});
