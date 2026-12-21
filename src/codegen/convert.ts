import * as ts from 'typescript';
import * as path from 'node:path';

export interface ParamRule {
  /** Matches the locator's text (its role/name/label/selector) for a `fill()`. */
  pattern: RegExp;
  /** The environment variable the typed value is read from instead of being written into the test. */
  envVar: string;
}

export interface ConvertOptions {
  /** Shown in the header comment: the recording this came from. */
  source: string;
  /**
   * Accepted for compatibility with the old spec output; generated features use the project's existing BDD steps
   * (see `registerUiSteps` in `src/bdd`), so this no longer changes the feature output. It still names the module
   * the generated page object (page-objects mode) imports its locators from when `uiImport` is not given.
   */
  testImport?: string;
  /** Module the generated page object imports `locators` from. Default `@automation/referenced-automation-ui`. (Features themselves import nothing.) */
  uiImport?: string;
  /** Tag added to every test title. Default `@ui`. */
  tag?: string;
  /** Keep the scheme and host of every URL. By default only the path is kept and the host comes from BASE_URL. */
  keepHost?: boolean;
  /** Extra "this value must come from the environment" rules; passwords and tokens are always handled. */
  params?: ParamRule[];
  /**
   * Still generate the page object (`pages/<Name>Page.ts`: CONSTANTS + LOCATORS + a factory built from them) next to
   * the feature. The feature's scenarios are the same as without it - in BDD the page-object indirection lives in the
   * step definitions, not in the scenario text - so the page object is there for the step layer to resolve elements
   * through, exactly as a hand-written project's steps would use it.
   */
  pageObjects?: boolean;
  /**
   * Accepted for compatibility; feature output always writes values in the scenarios (there is no CONSTANTS / LOCATORS
   * block in Gherkin), so this no longer changes the output. It still decides how the analysis pipeline renders the
   * intermediate framework code the feature is translated from.
   */
  inline?: boolean;
  /**
   * Turn every typed literal into a column of a Scenario Outline's Examples table (one scenario run per row) instead of
   * writing the recorded value in the step. The recorded row is also returned as a CSV (`ConvertResult.data`), as before.
   */
  data?: boolean;
  /** Base name for the page object, data file and test title. Default: the source file name. */
  baseName?: string;
  /** Module path the spec imports the page object from. Default `./pages/<Name>Page`. */
  pageImport?: string;
}

export interface ConvertResult {
  /** The generated Gherkin feature source (the converter emits BDD only - there is no spec output any more). */
  feature: string;
  pageObject?: { fileName: string; code: string };
  data?: { fileName: string; csv: string; rows: Array<Record<string, string>> };
  warnings: string[];
  /** Environment variables the generated test reads. */
  envVars: string[];
  /** Origins the recording navigated to (BASE_URL should be the first unless `keepHost`). */
  origins: string[];
  tests: number;
  /** Statements that have no framework wrapper and were kept as plain Playwright code, marked TODO. */
  todos: number;
}

// ---------------------------------------------------------------------------------------------------------------------

const ARIA_ROLES = new Set(
  'alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img insertion link list listbox listitem log main marquee math meter menu menubar menuitem menuitemcheckbox menuitemradio navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem'.split(' '),
);

const TEXT_LOCATORS: Record<string, string> = {
  getByText: 'byText',
  getByLabel: 'byLabel',
  getByPlaceholder: 'byPlaceholder',
  getByAltText: 'byAltText',
  getByTitle: 'byTitle',
  getByTestId: 'byTestId',
};

/** Methods that build or narrow a locator. */
const LOCATOR_METHODS = new Set([
  'getByRole', 'getByText', 'getByLabel', 'getByPlaceholder', 'getByAltText', 'getByTitle', 'getByTestId',
  'locator', 'frameLocator', 'contentFrame', 'first', 'last', 'nth', 'filter', 'and', 'or', 'describe', 'owner', 'within',
]);

/** Locator method name -> the `actions.*` function that does the same, logged. `args` are passed through after the locator. */
const ACTIONS: Record<string, string> = {
  click: 'click', dblclick: 'dblClick', fill: 'fill', pressSequentially: 'type', press: 'pressKey', check: 'check', uncheck: 'uncheck',
  setChecked: 'setChecked', selectOption: 'selectOption', hover: 'hover', clear: 'clear', focus: 'focus', blur: 'blur', tap: 'tap',
  selectText: 'selectText', scrollIntoViewIfNeeded: 'scrollIntoView', dispatchEvent: 'dispatchEvent',
};

/** Assertions the framework wraps (same name, target first). */
const ASSERTIONS = new Set([
  'toBeAttached', 'toBeVisible', 'toBeHidden', 'toBeEnabled', 'toBeDisabled', 'toBeChecked', 'toBeEditable', 'toBeEmpty', 'toBeFocused', 'toBeInViewport',
  'toContainText', 'toHaveText', 'toHaveValue', 'toHaveValues', 'toHaveAttribute', 'toHaveClass', 'toContainClass', 'toHaveCSS', 'toHaveId',
  'toHaveJSProperty', 'toHaveCount', 'toHaveRole', 'toHaveAccessibleName', 'toHaveAccessibleDescription', 'toHaveAccessibleErrorMessage',
  'toHaveTitle', 'toHaveURL', 'toHaveScreenshot', 'toMatchAriaSnapshot',
]);
const NEGATED_ASSERTIONS = new Set([
  'toBeVisible', 'toBeHidden', 'toBeEnabled', 'toBeDisabled', 'toBeChecked', 'toBeAttached', 'toContainText', 'toHaveText', 'toHaveValue',
  'toHaveAttribute', 'toHaveClass', 'toHaveCount', 'toHaveTitle', 'toHaveURL',
]);

/** Name endings for the CONSTANTS.expected entries of each assertion. */
const EXPECTED_SUFFIX: Record<string, string> = {
  toHaveText: 'Text', toContainText: 'ContainsText', toHaveValue: 'Value', toHaveValues: 'Values', toHaveAttribute: 'Attribute',
  toHaveClass: 'Class', toContainClass: 'ContainsClass', toHaveCount: 'Count', toHaveURL: 'Url', toHaveTitle: 'Title', toHaveId: 'Id',
  toHaveCSS: 'Css', toHaveRole: 'Role', toHaveAccessibleName: 'AccessibleName', toHaveAccessibleDescription: 'AccessibleDescription',
};

const SECRET_HINT = /pass(word|code|wd)?|secret|token|api[\s_-]?key|\bpin\b|\botp\b|credential|passphrase/i;

/** Words that make a property / header / storage key a credential: `accessToken`, `x-api-key`, `Authorization`, `client_secret`. */
const SECRET_WORDS = new Set(['pass', 'password', 'passwd', 'pwd', 'passcode', 'passphrase', 'secret', 'token', 'apikey', 'pin', 'otp', 'credential', 'credentials', 'authorization', 'cookie', 'bearer', 'jwt']);
function isSecretKey(key: string): boolean {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((w, i) => SECRET_WORDS.has(w) || (w === 'key' && ['api', 'secret', 'private', 'access', 'auth'].includes(words[i - 1] ?? '')));
}

/** Literal parts of a string that are credentials; each match has the secret in group 2 (group 1 stays) and a name for its environment variable. */
const SECRET_IN_TEXT: Array<{ pattern: RegExp; name: (match: RegExpExecArray) => string }> = [
  // URL query / fragment parameters: ?token=..., &api_key=..., #access_token=...
  { pattern: /([?&#;](?:access_token|id_token|refresh_token|auth_token|token|api[_-]?key|apikey|password|passwd|pwd|secret|client_secret|signature|sig|session(?:id)?|sid)=)([^&#\s'"]+)/gi, name: (m) => `URL_${(m[1] as string).slice(1, -1)}` },
  // Authorization header values
  { pattern: /\b((?:Bearer|Basic)\s+)([A-Za-z0-9._~+/=-]{8,})/g, name: (m) => (/^bearer/i.test(m[1] as string) ? 'BEARER_TOKEN' : 'BASIC_CREDENTIAL') },
  // JWTs
  { pattern: /()(eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*)/g, name: () => 'JWT' },
  // code in a string (page.evaluate("localStorage.setItem('token', 'abc')")): a credential-looking key followed by a quoted value
  { pattern: /(\b[\w.-]*(?:password|passwd|pwd|passcode|secret|token|api[_-]?key|authorization)[\w.-]*['"]?\s*[,:=]\s*['"])([^'"]+)(?=['"])/gi, name: (m) => (/([\w.-]*(?:password|passwd|pwd|passcode|secret|token|api[_-]?key|authorization)[\w.-]*)/i.exec(m[1] as string)?.[1] ?? 'SECRET') },
  // document.cookie = 'session=abc; path=/'
  { pattern: /(\bcookie\s*=\s*['"]\s*[\w.-]+=)([^;'"]+)/gi, name: (m) => `COOKIE_${/([\w.-]+)=$/.exec(m[1] as string)?.[1] ?? 'VALUE'}` },
  // a cookie string on its own ('session=abc; path=/')
  { pattern: /^([\w.-]*(?:sess|sid|auth|token|jwt|login|csrf|xsrf)[\w.-]*=)([^;\s]+)/i, name: (m) => (m[1] as string).slice(0, -1) },
];

/** A key press that types a character (as opposed to Enter, Tab, Control+A ...): `a`, `Shift+A`, `KeyA`, `Digit5`. */
const SINGLE_KEY = /^(Shift\+)?([\x20-\x7e]|Key[A-Z]|Digit\d|Numpad\d)$/;

const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const camel = (text: string) => {
  const parts = text.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
};
const pascal = (text: string) => {
  const c = camel(text);
  return c.charAt(0).toUpperCase() + c.slice(1);
};
const snakeUpper = (text: string) => text.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();

// ---------------------------------------------------------------------------------------------------------------------

interface Link {
  name: string;
  args: ts.Expression[];
  call: boolean;
}

function strip(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current) || ts.isAwaitExpression(current) || ts.isNonNullExpression(current)) current = current.expression;
  return current;
}

/** `a.b(1).c.d(2)` -> root `a`, links [b(1), c, d(2)]. A root that is not a plain identifier (e.g. a call) is reported as undefined. */
function flatten(node: ts.Expression): { root?: ts.Identifier; links: Link[] } {
  let current = strip(node);
  const links: Link[] = [];
  for (;;) {
    if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
      links.unshift({ name: current.expression.name.text, args: [...current.arguments], call: true });
      current = strip(current.expression.expression);
    } else if (ts.isPropertyAccessExpression(current)) {
      links.unshift({ name: current.name.text, args: [], call: false });
      current = strip(current.expression);
    } else break;
  }
  return { root: ts.isIdentifier(current) ? current : undefined, links };
}

const isString = (node: ts.Node | undefined): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral => !!node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));

class Converter {
  readonly warnings: string[] = [];
  readonly envVars = new Set<string>();
  readonly origins = new Set<string>();
  readonly imports = new Set<string>();
  usesEnv = false;
  /** An `env.get(...)` written into the test body itself (raw statements, `test.use`) - the spec then needs `const env = loadEnv()` even when CONSTANTS live in a page object. */
  usesEnvInBody = false;
  usesRoleShorthand = false;
  usesExpect = false;
  usesContextFixture = false;
  todos = 0;

  /** Variables known to be pages (the fixture, popups, tabs). */
  pageVars = new Set<string>(['page']);
  /** Variables that are a browser context. */
  contextVars = new Set<string>(['context']);

  // LOCATORS object (and the page object's members): chain code written against a `scope` parameter -> its name
  readonly members = new Map<string, { name: string; code: string }>();
  readonly memberNames = new Set<string>();
  // CONSTANTS object: section -> entries
  readonly constants = new Map<string, Array<{ name: string; code: string; secret?: string }>>();
  /** The root of the locator chain being rendered (`scope` inside LOCATORS) - so locators nested in arguments agree with it. */
  private currentRoot: string | undefined;
  usesConstants = false;
  usesLocatorsObject = false;
  /** The last element the recording acted on, when it looked secret: what keyboard typing that follows goes into. */
  secretFocus: { hint: string; description: string } | undefined;
  /** The focus (its hint) whose secret keystrokes were already written as one typed value: the single-character presses after it are dropped. */
  secretTyped: string | undefined;
  /** Secret literal -> its environment variable, so a value used twice shares one and two different values never collide. */
  private readonly secretNames = new Map<string, string>();
  // data mode
  readonly columns: Array<{ name: string; value: string }> = [];
  readonly columnNames = new Set<string>();

  constructor(
    readonly sf: ts.SourceFile,
    readonly options: ConvertOptions,
  ) {}

  /** Locators and values go into the CONSTANTS / LOCATORS objects (always in page-object mode; otherwise unless `inline`). */
  get objects(): boolean {
    return !this.options.inline || !!this.options.pageObjects;
  }

  text(node: ts.Node): string {
    return node.getText(this.sf);
  }

  line(node: ts.Node): number {
    return this.sf.getLineAndCharacterOfPosition(node.getStart(this.sf)).line + 1;
  }

  warn(node: ts.Node, message: string): void {
    this.warnings.push(`line ${this.line(node)}: ${message}`);
  }

  use(name: string): string {
    this.imports.add(name);
    return name;
  }

  // ---- arguments ----

  /** An argument as source: locator chains inside it (a filter's `has`) are converted, everything else is kept as written. */
  arg(node: ts.Expression): string {
    const locator = this.locator(node, { register: false });
    if (locator) return locator.code;
    if (ts.isObjectLiteralExpression(node)) {
      const props = node.properties.map((p) => {
        if (ts.isPropertyAssignment(p)) return `${this.text(p.name)}: ${this.arg(p.initializer)}`;
        return this.text(p);
      });
      return props.length === 0 ? '{}' : `{ ${props.join(', ')} }`;
    }
    if (ts.isArrayLiteralExpression(node)) return `[${node.elements.map((e) => this.arg(e)).join(', ')}]`;
    return this.text(node);
  }

  args(nodes: readonly ts.Expression[]): string {
    return nodes.map((n) => this.arg(n)).join(', ');
  }

  // ---- locators ----

  /**
   * A locator chain rooted at a page variable, as framework code. Returns the code (a reference into the page object in
   * page-object mode), what is left of the chain after the locator part (the action), and a hint for naming.
   */
  locator(node: ts.Expression, opts: { register: boolean }): { code: string; rest: Link[]; scope: string; hint: string; description: string; chain: string } | undefined {
    const { root, links } = flatten(node);
    if (!root || !this.pageVars.has(root.text)) return undefined;
    let i = 0;
    while (i < links.length && LOCATOR_METHODS.has((links[i] as Link).name) && (links[i] as Link).call) i++;
    if (i === 0) return undefined;
    const used = links.slice(0, i);
    const first = used[0] as Link;
    if (!/^(getBy|locator$|frameLocator$)/.test(first.name)) return undefined;

    const importsBefore = new Set(this.imports);
    const roleBefore = this.usesRoleShorthand;
    const registering = opts.register && this.objects;
    // Inside LOCATORS (and inside anything nested in the chain) the page is the `scope` parameter.
    const rootName = registering ? 'scope' : (this.currentRoot ?? root.text);
    const outerRoot = this.currentRoot;
    this.currentRoot = rootName;
    let code: string = rootName;
    let description = '';
    for (const link of used) {
      const rendered = this.renderLink(code, link);
      code = rendered.code;
      if (rendered.description && !description) description = rendered.description;
    }
    this.currentRoot = outerRoot;
    const hint = this.nameHint(used);
    const scope = root.text;
    const chain = code;
    if (registering) {
      const name = this.member(chain, hint);
      if (this.options.pageObjects) {
        // the locator code lives in the page object file, so the spec does not need what built it
        this.imports.clear();
        importsBefore.forEach((n) => this.imports.add(n));
        this.usesRoleShorthand = roleBefore;
      }
      if (this.options.pageObjects && scope === 'page') code = `ui.${name}`;
      else {
        this.usesLocatorsObject = true;
        code = `LOCATORS.${name}(${scope})`;
      }
    }
    return { code, rest: links.slice(i), scope, hint, description: description || hint, chain };
  }

  private renderLink(scopeCode: string, link: Link): { code: string; description?: string } {
    const [a0, a1] = link.args;
    switch (link.name) {
      case 'getByRole': {
        const role = isString(a0) ? a0.text : undefined;
        if (role && ARIA_ROLES.has(role)) {
          const options = a1 && ts.isObjectLiteralExpression(a1) ? a1 : undefined;
          if (!a1) return { code: `${this.useRole()}.${role}(${scopeCode})`, description: role };
          if (options) {
            let name: string | undefined;
            const rest: string[] = [];
            for (const p of options.properties) {
              if (ts.isPropertyAssignment(p) && this.text(p.name) === 'name') name = this.arg(p.initializer);
              else rest.push(ts.isPropertyAssignment(p) ? `${this.text(p.name)}: ${this.arg(p.initializer)}` : this.text(p));
            }
            const description = options && name ? name.replace(/^['"`/]|['"`/gi]*$/g, '') : role;
            const parts = [scopeCode, ...(name !== undefined ? [name] : rest.length > 0 ? ['undefined'] : [])];
            if (rest.length > 0) parts.push(`{ ${rest.join(', ')} }`);
            return { code: `${this.useRole()}.${role}(${parts.join(', ')})`, description };
          }
        }
        return { code: `${this.useLocators()}.byRole(${scopeCode}, ${this.args(link.args)})`, description: role };
      }
      case 'getByText':
      case 'getByLabel':
      case 'getByPlaceholder':
      case 'getByAltText':
      case 'getByTitle':
      case 'getByTestId':
        return { code: `${this.useLocators()}.${TEXT_LOCATORS[link.name]}(${scopeCode}, ${this.args(link.args)})`, description: isString(a0) ? a0.text : a0 ? this.text(a0) : undefined };
      case 'locator': {
        if (isString(a0) && !a1) {
          const selector = a0.text;
          const isXpath = /^(xpath=|\/\/|\(\/\/)/.test(selector);
          const fn = isXpath ? 'byXpath' : 'byCss';
          return { code: `${this.useLocators()}.${fn}(${scopeCode}, ${quote(selector.replace(/^(xpath|css)=/, ''))})`, description: selector };
        }
        return { code: `${scopeCode}.locator(${this.args(link.args)})`, description: a0 ? this.text(a0) : undefined };
      }
      default:
        return { code: `${scopeCode}.${link.name}(${this.args(link.args)})` };
    }
  }

  useRole(): string {
    this.usesRoleShorthand = true;
    this.use('locators');
    return 'role';
  }

  useLocators(): string {
    this.use('locators');
    return 'locators';
  }

  /** A short readable name for a locator: role + accessible name, label, text ... */
  nameHint(links: Link[]): string {
    // After a frame switch, name the thing inside the frame, not the frame.
    let from = 0;
    links.forEach((l, index) => {
      if (l.name === 'contentFrame' || l.name === 'frameLocator') from = index + 1;
    });
    const base = links.slice(from).find((l) => /^(getBy|locator$)/.test(l.name)) ?? links.find((l) => /^(getBy|locator$)/.test(l.name));
    let hint = '';
    if (base) {
      const [a0, a1] = base.args;
      const literal = (n: ts.Expression | undefined) => (isString(n) ? n.text : n && ts.isRegularExpressionLiteral(n) ? n.text.replace(/^\/|\/[a-z]*$/g, '') : undefined);
      if (base.name === 'getByRole') {
        const role = literal(a0) ?? 'element';
        let name: string | undefined;
        if (a1 && ts.isObjectLiteralExpression(a1)) {
          for (const p of a1.properties) if (ts.isPropertyAssignment(p) && this.text(p.name) === 'name') name = literal(p.initializer);
        }
        const roleWord = role === 'textbox' ? 'Textbox' : pascal(role);
        hint = `${camel(name ?? '')}${name ? roleWord : camel(role)}`;
      } else if (base.name === 'getByLabel') hint = `${camel(literal(a0) ?? 'field')}Field`;
      else if (base.name === 'getByPlaceholder') hint = `${camel(literal(a0) ?? 'field')}Field`;
      else if (base.name === 'getByText') hint = `${camel((literal(a0) ?? 'text').split(/\s+/).slice(0, 4).join(' '))}Text`;
      else if (base.name === 'getByAltText') hint = `${camel(literal(a0) ?? 'image')}Image`;
      else if (base.name === 'getByTitle') hint = `${camel(literal(a0) ?? 'element')}Element`;
      else if (base.name === 'getByTestId') hint = `${camel(literal(a0) ?? 'element')}`;
      else hint = `${this.selectorHint(literal(a0) ?? 'element')}Element`;
    }
    for (const link of links) {
      if (link.name === 'first') hint += 'First';
      else if (link.name === 'last') hint += 'Last';
      else if (link.name === 'nth' && link.args[0]) hint += `Nth${Number(this.text(link.args[0])) + 1 || ''}`;
    }
    hint = hint.replace(/^[^A-Za-z_$]+/, '');
    return hint || 'element';
  }

  /** A readable word or two for a CSS/XPath selector: its id, else its class, else its tag and quoted value. */
  private selectorHint(selector: string): string {
    const id = /#([\w-]+)/.exec(selector)?.[1];
    if (id) return camel(id);
    const cls = /\.([\w-]+)/.exec(selector)?.[1];
    if (cls) return camel(cls);
    const tag = /^([a-z][\w-]*)/i.exec(selector)?.[1] ?? 'element';
    const quoted = /["']([^"']+)["']/.exec(selector)?.[1];
    return camel(`${tag} ${(quoted ?? '').split(/\s+/).slice(0, 2).join(' ')}`);
  }

  /** The LOCATORS entry for `chain` (reused when the same locator comes up again): its name. */
  private member(chain: string, hint: string): string {
    const existing = this.members.get(chain);
    if (existing) return existing.name;
    let name = IDENTIFIER.test(hint) ? hint : 'element';
    for (let n = 2; this.memberNames.has(name); n++) name = `${hint}${n}`;
    this.memberNames.add(name);
    this.members.set(chain, { name, code: chain });
    return name;
  }

  /** A CONSTANTS entry: returns the reference (`CONSTANTS.inputs.username`) - or, with `inline`, the code itself. */
  constant(section: 'urls' | 'inputs' | 'expected', hint: string, code: string, secret?: string): string {
    if (!this.objects) return code;
    const entries = this.constants.get(section) ?? [];
    this.constants.set(section, entries);
    this.usesConstants = true;
    const existing = entries.find((e) => e.code === code && e.secret === secret && (e.name === hint || e.name.startsWith(hint)));
    if (existing) return `CONSTANTS.${section}.${existing.name}`;
    const base = IDENTIFIER.test(hint) ? hint : `${section.slice(0, -1)}Value`;
    let name = base;
    for (let n = 2; entries.some((e) => e.name === name); n++) name = `${base}${n}`;
    entries.push({ name, code, secret });
    return `CONSTANTS.${section}.${name}`;
  }

  // ---- values: secrets and data columns ----

  /** The expression for a typed value: the environment for secrets, a CSV column in data mode, else the literal. */
  value(node: ts.Expression, locatorInfo: { hint: string; description: string }): string {
    if (!isString(node)) return this.arg(node);
    const literal = node.text;
    const hintText = `${locatorInfo.description} ${locatorInfo.hint}`;
    const rule = (this.options.params ?? []).find((r) => r.pattern.test(hintText));
    if (rule) return this.secret(locatorInfo.hint, rule.envVar);
    if (SECRET_HINT.test(hintText)) return this.secret(locatorInfo.hint, this.secretEnvName(locatorInfo));
    if (this.options.data && literal !== '') {
      let name = camel(locatorInfo.hint) || 'value';
      for (let n = 2; this.columnNames.has(name); n++) name = `${camel(locatorInfo.hint) || 'value'}${n}`;
      this.columnNames.add(name);
      this.columns.push({ name, value: literal });
      return `cell(row, ${quote(name)})`;
    }
    return literal === '' ? quote(literal) : this.constant('inputs', locatorInfo.hint, quote(literal));
  }

  /** The default environment variable for what is typed into this locator (the same rule `value()` uses). */
  secretEnvName(locatorInfo: { hint: string; description: string }): string {
    return `UI_${snakeUpper(locatorInfo.description && /[A-Za-z]/.test(locatorInfo.description) ? locatorInfo.description : locatorInfo.hint) || 'SECRET'}`;
  }

  /** A value that comes from the environment: in CONSTANTS as a getter (read when used, so a missing variable names itself), or inline. */
  secret(hint: string, envVar: string): string {
    this.usesEnv = true;
    this.envVars.add(envVar);
    return this.objects ? this.constant('inputs', hint, `env.get(${quote(envVar)})`, envVar) : this.env(envVar);
  }

  env(name: string): string {
    this.usesEnv = true;
    this.envVars.add(name);
    return `env.get(${quote(name)})`;
  }

  // ---- literals that are credentials: every sink (typed value, keystrokes, cookies, headers, URLs, evaluated code) ----

  /** The environment variable for a secret literal (the same literal gets the same name; a different literal under the same name gets a suffix). */
  private envName(base: string, literal: string): string {
    const name = base.startsWith('UI_') ? base : `UI_${snakeUpper(base) || 'SECRET'}`;
    const known = this.secretNames.get(`${name}\u0000${literal}`);
    if (known) return known;
    let unique = name;
    for (let n = 2; [...this.secretNames.values()].includes(unique); n++) unique = `${name}_${n}`;
    this.secretNames.set(`${name}\u0000${literal}`, unique);
    return unique;
  }

  /** `env.get('NAME')` for a secret literal written in the test body; notes the variable and warns where it came from. */
  private bodyEnv(node: ts.Node, base: string, literal: string, what: string): string {
    const name = this.envName(base, literal);
    this.envVars.add(name);
    this.usesEnvInBody = true;
    this.warn(node, `${what} replaced by ${name} (set it in the environment)`);
    return `env.get(${quote(name)})`;
  }

  /** A string literal's text with the credentials in it as environment reads: the template-literal code and the first variable, or undefined when it holds none. */
  scrubText(value: string, node?: ts.Node, mode: 'body' | 'constant' = 'body'): { code: string; first: string } | undefined {
    const parts: Array<string | { env: string }> = [value];
    let first: string | undefined;
    for (const rule of SECRET_IN_TEXT) {
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (typeof part !== 'string') continue;
        const next: Array<string | { env: string }> = [];
        let cursor = 0;
        rule.pattern.lastIndex = 0;
        for (let match = rule.pattern.exec(part); match; match = rule.pattern.global ? rule.pattern.exec(part) : null) {
          const secret = match[2] as string;
          const start = match.index + (match[1] as string).length;
          const env = this.envName(rule.name(match), secret);
          this.envVars.add(env);
          if (mode === 'constant') this.usesEnv = true;
          else this.usesEnvInBody = true;
          if (node) this.warn(node, `a credential in a string literal replaced by ${env} (set it in the environment)`);
          first ??= env;
          next.push(part.slice(cursor, start), { env });
          cursor = start + secret.length;
        }
        if (cursor > 0) {
          next.push(part.slice(cursor));
          parts.splice(i, 1, ...next);
          i += next.length - 1;
        }
      }
    }
    if (!first) return undefined;
    const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
    return { code: `\`${parts.filter((p) => p !== '').map((p) => (typeof p === 'string' ? escape(p) : `\${env.get(${quote(p.env)})}`)).join('')}\``, first };
  }

  /** Source text of a node with every credential literal inside it replaced by an environment read (cookies, auth headers, `{ password: ... }`, URL tokens, evaluated code). */
  scrubbed(node: ts.Node): string {
    const base = node.getStart(this.sf);
    const edits: Array<{ start: number; end: number; text: string }> = [];
    const replace = (target: ts.Node, text: string) => edits.push({ start: target.getStart(this.sf) - base, end: target.getEnd() - base, text });
    const propertyName = (p: ts.PropertyAssignment) => (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNoSubstitutionTemplateLiteral(p.name) ? p.name.text : undefined);

    // Code that runs in the BROWSER (the function of page.evaluate, addInitScript ...) cannot read this process's environment:
    // a credential in it is passed in as an argument of evaluate, or - where that is not possible - masked as '***'.
    type Context = { browser: false } | { browser: true; args?: Map<string, string> };
    let context: Context = { browser: false };
    const BROWSER_CALLS = new Set(['evaluate', 'evaluateHandle', 'addInitScript', 'waitForFunction', '$eval', '$$eval', 'evaluateAll']);
    const credential = (target: ts.Node, nameBase: string, literal: string, what: string) => {
      if (!context.browser) return replace(target, this.bodyEnv(target, nameBase, literal, what));
      const env = this.envName(nameBase, literal);
      if (context.args) {
        this.envVars.add(env);
        this.usesEnvInBody = true;
        context.args.set(env, env);
        this.warn(target, `${what} replaced by ${env}, passed to the browser as an argument of evaluate (set it in the environment)`);
        return replace(target, `secrets.${env}`);
      }
      this.warn(target, `${what} is inside code that runs in the browser and was masked as '***': pass the real value in as an argument`);
      replace(target, "'***'");
    };
    const visit = (n: ts.Node): void => {
      if (ts.isObjectLiteralExpression(n)) {
        const props = n.properties.filter(ts.isPropertyAssignment);
        const nameProp = props.find((p) => propertyName(p) === 'name');
        const cookieName = nameProp && isString(nameProp.initializer) && props.some((p) => propertyName(p) === 'value') && props.some((p) => ['domain', 'url', 'path', 'expires'].includes(propertyName(p) ?? '')) ? nameProp.initializer.text : undefined;
        for (const p of n.properties) {
          if (ts.isPropertyAssignment(p)) {
            const key = propertyName(p);
            if (key !== undefined && isString(p.initializer) && p.initializer.text !== '') {
              if (cookieName !== undefined && key === 'value') {
                credential(p.initializer, `COOKIE_${cookieName}`, p.initializer.text, `the value of cookie "${cookieName}"`);
                continue;
              }
              if (isSecretKey(key)) {
                credential(p.initializer, key, p.initializer.text, `the value of "${key}"`);
                continue;
              }
            }
            visit(p.initializer);
          } else visit(p);
        }
        return;
      }
      if (ts.isCallExpression(n)) {
        const [a0, a1] = n.arguments;
        // setItem('token', 'abc'), headers.set('Authorization', '...'), page.fill('#password', 'x'): a credential-named key and its literal
        if (a0 && a1 && isString(a0) && isString(a1) && a1.text !== '' && n.arguments.length <= 3 && isSecretKey(a0.text)) {
          credential(a1, a0.text.replace(/[^A-Za-z0-9]+/g, '_'), a1.text, `the value stored under "${a0.text}"`);
          visit(n.expression);
          return;
        }
        // frame.getByLabel('Password').fill('x'): typing into something that is named like a secret
        if (ts.isPropertyAccessExpression(n.expression) && ['fill', 'pressSequentially', 'type'].includes(n.expression.name.text) && a0 && isString(a0) && a0.text !== '' && n.arguments.length === 1) {
          const receiver = n.expression.expression.getText(this.sf);
          if (SECRET_HINT.test(receiver)) {
            const named = /['"`]([^'"`]+)['"`]/.exec(receiver)?.[1] ?? 'secret';
            credential(a0, named, a0.text, `the text typed into ${named}`);
            visit(n.expression);
            return;
          }
        }
        if (ts.isPropertyAccessExpression(n.expression) && BROWSER_CALLS.has(n.expression.name.text)) {
          visit(n.expression.expression);
          const outer = context;
          n.arguments.forEach((argument, index) => {
            const isFunction = ts.isArrowFunction(argument) || ts.isFunctionExpression(argument);
            if (!isFunction) return visit(argument);
            // page.evaluate(() => ...) with nothing else passed: the credentials become `secrets.NAME`, handed in as the argument
            const passable = index === 0 && n.arguments.length === 1 && argument.parameters.length === 0 && ['evaluate', 'evaluateHandle'].includes((n.expression as ts.PropertyAccessExpression).name.text);
            const args = passable ? new Map<string, string>() : undefined;
            const before = edits.length;
            context = { browser: true, args };
            visit(argument.body);
            context = outer;
            if (args && args.size > 0) {
              const headEnd = ts.isArrowFunction(argument) ? argument.equalsGreaterThanToken.getStart(this.sf) : argument.body.getStart(this.sf);
              const head = this.sf.text.slice(argument.getStart(this.sf), headEnd).replace(/\(\s*\)/, '(secrets)');
              edits.push({ start: argument.getStart(this.sf) - base, end: headEnd - base, text: head });
              edits.push({ start: argument.getEnd() - base, end: argument.getEnd() - base, text: `, { ${[...args.keys()].map((env) => `${env}: env.get(${quote(env)})`).join(', ')} }` });
            } else if (args) edits.splice(before, edits.length - before);
          });
          return;
        }
      }
      if (isString(n)) {
        // inside browser code a template with env reads would run in the browser too: only mask what is certainly a credential
        const scrubbed = context.browser ? undefined : this.scrubText(n.text, n);
        if (scrubbed) replace(n, scrubbed.code);
        else if (context.browser && SECRET_IN_TEXT.some((rule) => { rule.pattern.lastIndex = 0; const hit = rule.pattern.test(n.text); rule.pattern.lastIndex = 0; return hit; })) {
          this.warn(n, "a credential in a string inside code that runs in the browser was masked as '***': pass the real value in as an argument");
          replace(n, "'***'");
        }
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    let text = node.getText(this.sf);
    for (const edit of edits.sort((x, y) => y.start - x.start || y.end - x.end)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    return text;
  }

  /** An argument passed through to a framework call as written, with credentials replaced. Locators inside it are converted as usual. */
  safeArg(node: ts.Expression): string {
    const locator = this.locator(node, { register: false });
    if (locator) return locator.code;
    if (ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node)) return this.arg(node) === this.text(node) ? this.scrubbed(node) : this.arg(node);
    return this.scrubbed(node);
  }

  url(node: ts.Expression): string {
    if (!isString(node)) return this.arg(node);
    let raw = node.text;
    // credentials in the user-info part of the URL: not kept (HTTP credentials belong in `test.use({ httpCredentials })` from the environment)
    if (/^https?:\/\/[^/?#@]*@/i.test(raw)) {
      this.warn(node, 'credentials in the URL were removed; give the browser httpCredentials from the environment instead');
      raw = raw.replace(/^(https?:\/\/)[^/?#@]*@/i, '$1');
    }
    const origin = /^(https?:\/\/[^/?#]+)(.*)$/i.exec(raw);
    let target = raw;
    if (origin) {
      this.origins.add((origin[1] as string).toLowerCase());
      target = this.options.keepHost ? raw : ((origin[2] as string) || '/').replace(/^(?=[^/])/, '/');
    }
    const pathPart = (origin && this.options.keepHost ? (origin[2] as string) : target).split(/[?#]/)[0] ?? '';
    const hint = (camel(pathPart.replace(/\.[a-z0-9]+$/i, (m) => ` ${m.slice(1)}`)) || 'home').replace(/^[^A-Za-z_$]+/, '') || 'home';
    // ?token=..., &api_key=..., #access_token=...: read from the environment, like a typed password
    const secret = this.scrubText(target, node, this.objects ? 'constant' : 'body');
    if (secret) return this.constant('urls', hint, secret.code, secret.first);
    return this.constant('urls', hint, quote(target));
  }

  /** An expected value of an assertion (text, URL, count, pattern) as a CONSTANTS entry, or as written when inline. */
  expected(node: ts.Expression, hint: string): string {
    const plain = isString(node) ? node.text !== '' : ts.isRegularExpressionLiteral(node) || ts.isNumericLiteral(node);
    if (!plain) return this.arg(node);
    if (isString(node)) {
      const secret = this.scrubText(node.text, node, this.objects ? 'constant' : 'body');
      if (secret) return this.constant('expected', hint, secret.code, secret.first);
    }
    if (ts.isRegularExpressionLiteral(node) && SECRET_IN_TEXT[0]?.pattern.test(node.text)) {
      // a pattern cannot read the environment: the credential's value is matched by a wildcard instead
      SECRET_IN_TEXT[0].pattern.lastIndex = 0;
      this.warn(node, 'a credential in the expected URL pattern was replaced by a wildcard');
      return this.constant('expected', hint, node.text.replace(SECRET_IN_TEXT[0].pattern, '$1[^&#]+'));
    }
    return this.constant('expected', hint, isString(node) ? quote(node.text) : this.text(node));
  }
}

// ---------------------------------------------------------------------------------------------------------------------

type Lines = string[];

class StatementConverter {
  constructor(private readonly c: Converter) {}

  /** A block's statements, with the popup / download / dialog / response patterns folded into the framework's wrappers. */
  block(statements: readonly ts.Statement[]): Lines {
    const out: Lines = [];
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i] as ts.Statement;

      // const popupPromise = page.waitForEvent('popup'); <trigger...>; const popup = await popupPromise;
      const pending = this.pendingPromise(statement);
      if (pending) {
        const end = statements.findIndex((s, j) => j > i && this.awaitsPromise(s, pending.name));
        if (end !== -1) {
          out.push(...this.wrapped(pending, statements.slice(i + 1, end), statements[end] as ts.VariableStatement, statements[end + 1], statements.slice(end + 1)));
          // a file chooser's setFiles line right after is folded into the wrapper
          i = end + (pending.event === 'filechooser' && this.followsWithSetFiles(statements[end + 1], statements[end] as ts.VariableStatement) ? 1 : 0);
          continue;
        }
        this.c.warn(statement, `"${this.c.text(statement)}" is never awaited in the recording; kept as written`);
      }

      // page.once('dialog', dialog => { ...accept/dismiss... }); <the click that raises it>
      const dialog = this.dialogListener(statement);
      if (dialog && statements[i + 1]) {
        const trigger = this.statement(statements[i + 1] as ts.Statement);
        this.c.use('dialogs');
        const answer = dialog.accept ? (dialog.text !== undefined ? `{ accept: ${dialog.text} }` : "'accept'") : "'dismiss'";
        out.push(`await dialogs.handleDialogDuring(${dialog.page}, async () => {`, ...trigger.map((l) => `  ${l}`), `}, ${answer});`);
        i += 1;
        continue;
      }

      out.push(...this.statement(statement));
    }
    return out;
  }

  // ---- promise patterns ----

  private pendingPromise(statement: ts.Statement): { name: string; event: string; scopeVar: string; args: readonly ts.Expression[]; call: string } | undefined {
    if (!ts.isVariableStatement(statement)) return undefined;
    const declaration = statement.declarationList.declarations[0];
    if (!declaration || !ts.isIdentifier(declaration.name) || !declaration.initializer) return undefined;
    const init = declaration.initializer;
    if (ts.isAwaitExpression(init)) return undefined;
    const { root, links } = flatten(init);
    const last = links[links.length - 1];
    if (!root || links.length !== 1 || !last?.call) return undefined;
    const known = this.c.pageVars.has(root.text) || this.c.contextVars.has(root.text);
    if (!known) return undefined;
    if (!['waitForEvent', 'waitForResponse', 'waitForRequest'].includes(last.name)) return undefined;
    const event = last.name === 'waitForEvent' && isString(last.args[0]) ? last.args[0].text : last.name === 'waitForResponse' ? 'response' : last.name === 'waitForRequest' ? 'request' : '';
    return { name: declaration.name.text, event, scopeVar: root.text, args: last.args, call: last.name };
  }

  private awaitsPromise(statement: ts.Statement, name: string): boolean {
    if (!ts.isVariableStatement(statement)) return false;
    const declaration = statement.declarationList.declarations[0];
    const init = declaration?.initializer;
    return !!init && ts.isAwaitExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === name;
  }

  private followsWithSetFiles(next: ts.Statement | undefined, awaited: ts.VariableStatement): boolean {
    const variable = awaited.declarationList.declarations[0]?.name;
    if (!next || !ts.isExpressionStatement(next) || !variable || !ts.isIdentifier(variable)) return false;
    const { root, links } = flatten(next.expression);
    return root?.text === variable.text && links.length === 1 && links[0]?.name === 'setFiles';
  }

  private wrapped(
    pending: { name: string; event: string; scopeVar: string; args: readonly ts.Expression[]; call: string },
    trigger: readonly ts.Statement[],
    awaited: ts.VariableStatement,
    next: ts.Statement | undefined,
    after: readonly ts.Statement[],
  ): Lines {
    const variable = (awaited.declarationList.declarations[0] as ts.VariableDeclaration).name as ts.Identifier;
    const body = this.block(trigger);
    const action = ['async () => {', ...body.map((l) => `  ${l}`), '}'];
    const wrap = (head: string, tail: string): Lines => {
      const lines = [...action];
      lines[0] = `${head}${lines[0]}`;
      lines[lines.length - 1] = `${lines[lines.length - 1]}${tail}`;
      return lines;
    };
    const onContext = this.c.contextVars.has(pending.scopeVar);
    const target = pending.scopeVar;
    // Keep `const x = ` only when the rest of the recording uses x - no unused variables in the converted test.
    const referenced = after.some((s) => new RegExp(`\\b${variable.text}\\b`).test(this.c.text(s)));
    const bind = referenced ? `const ${variable.text} = ` : '';
    switch (pending.event) {
      case 'popup':
        this.c.pageVars.add(variable.text);
        this.c.use('actions');
        return wrap(`${bind}await actions.waitForNewTab(${target}, `, ');');
      case 'page':
        if (!onContext) break;
        this.c.pageVars.add(variable.text);
        this.c.use('tabs');
        this.c.usesContextFixture = true;
        return wrap(`${bind}await tabs.waitForNewPage(${target}, `, ');');
      case 'download':
        this.c.use('actions');
        return referenced
          ? wrap(`const ${variable.text} = (await actions.downloadAndRead(${target}, `, `, 'test-results/downloads')).download;`)
          : wrap(`await actions.downloadAndRead(${target}, `, `, 'test-results/downloads');`);
      case 'filechooser': {
        if (this.followsWithSetFiles(next, awaited)) {
          const files = flatten((next as ts.ExpressionStatement).expression).links[0]?.args[0];
          this.c.use('actions');
          return wrap(`await actions.chooseFiles(${target}, `, `, ${files ? this.c.arg(files) : "''"});`);
        }
        break;
      }
      case 'response': {
        const pattern = pending.args[0];
        if (pattern && (isString(pattern) || ts.isRegularExpressionLiteral(pattern))) {
          this.c.use('actions');
          return wrap(`${bind}await actions.waitForResponseMatching(${target}, ${this.c.text(pattern)}, `, ');');
        }
        break;
      }
      case 'request': {
        const pattern = pending.args[0];
        if (pattern && (isString(pattern) || ts.isRegularExpressionLiteral(pattern))) {
          this.c.use('network');
          return wrap(`${bind}await network.waitForRequestMatching(${target}, ${this.c.text(pattern)}, `, ');');
        }
        break;
      }
    }
    // No wrapper for this one: keep the recording's own shape.
    this.c.todos++;
    this.c.warn(awaited, `waitFor${pending.event ? `("${pending.event}")` : ''} has no framework wrapper; kept as Playwright code`);
    return [
      `// TODO(converter): no framework wrapper for this wait`,
      `const ${pending.name} = ${target}.${pending.call}(${this.c.args(pending.args)});`,
      ...body,
      `const ${variable.text} = await ${pending.name};`,
    ];
  }

  private dialogListener(statement: ts.Statement): { page: string; accept: boolean; text?: string } | undefined {
    if (!ts.isExpressionStatement(statement)) return undefined;
    const { root, links } = flatten(statement.expression);
    const last = links[links.length - 1];
    if (!root || !this.c.pageVars.has(root.text) || links.length !== 1 || !last?.call || !['once', 'on'].includes(last.name)) return undefined;
    if (!isString(last.args[0]) || last.args[0].text !== 'dialog') return undefined;
    const handler = last.args[1];
    const source = handler ? this.c.text(handler) : '';
    const accept = /\.accept\(/.test(source);
    const text = /\.accept\(\s*(['"`][^)]*)\)/.exec(source)?.[1];
    return { page: root.text, accept, text: text?.trim() };
  }

  // ---- one statement ----

  private statement(statement: ts.Statement): Lines {
    if (ts.isBlock(statement)) return this.block(statement.statements);
    if (ts.isVariableStatement(statement)) return this.variable(statement);
    if (ts.isExpressionStatement(statement)) return this.expression(statement, statement.expression);
    return this.raw(statement, 'a statement the converter does not model');
  }

  private variable(statement: ts.VariableStatement): Lines {
    const declaration = statement.declarationList.declarations[0];
    const init = declaration?.initializer;
    if (!declaration || !init) return this.raw(statement, 'a declaration without a value');
    const expr = strip(init);
    // const page1 = await context.newPage();  (library format) - becomes a known page
    const { root, links } = flatten(expr);
    if (root && this.c.contextVars.has(root.text) && links.length === 1 && links[0]?.name === 'newPage' && ts.isIdentifier(declaration.name)) {
      this.c.pageVars.add(declaration.name.text);
      this.c.use('tabs');
      this.c.usesContextFixture = true;
      return [`const ${declaration.name.text} = await tabs.openNewPage(${root.text});`];
    }
    return this.raw(statement, 'a declaration the converter does not model');
  }

  private expression(statement: ts.Statement, node: ts.Expression): Lines {
    const expr = strip(node);
    const expect = this.parseExpect(expr);
    if (expect) return this.assertion(statement, expect);

    const locator = this.c.locator(expr, { register: true });
    if (locator) return this.locatorAction(statement, locator);

    const { root, links } = flatten(expr);
    if (root && this.c.pageVars.has(root.text)) return this.pageCall(statement, root.text, links);
    if (root && this.c.contextVars.has(root.text)) return this.contextCall(statement, root.text, links);
    return this.raw(statement, 'a call the converter does not model');
  }

  // ---- locator actions ----

  private locatorAction(statement: ts.Statement, locator: { code: string; rest: Link[]; hint: string; description: string }): Lines {
    const [action, ...extra] = locator.rest;
    if (!action || extra.length > 0 || !action.call) return this.raw(statement, 'a locator chain with something after the action');
    const target = locator.code;
    const a = action.args;
    const wrapper = ACTIONS[action.name];
    this.c.use('actions');

    if (action.name === 'click' && a[0] && ts.isObjectLiteralExpression(a[0]) && a[0].properties.length === 1 && /button:\s*['"]right['"]/.test(this.c.text(a[0]))) {
      return [`await actions.rightClick(${target});`];
    }
    // Remember what the recording is working in: keystrokes typed at page level right after go into it.
    const secretLocator = SECRET_HINT.test(`${locator.description} ${locator.hint}`);
    const keystroke = action.name === 'press' && isString(a[0]) && SINGLE_KEY.test(a[0].text);
    this.c.secretFocus = secretLocator ? { hint: locator.hint, description: locator.description } : undefined;
    if (!(keystroke && secretLocator)) this.c.secretTyped = undefined;
    if ((action.name === 'fill' || action.name === 'pressSequentially') && a[0]) return [`await actions.${wrapper}(${target}, ${this.c.value(a[0], locator)});`];
    if (keystroke && secretLocator) {
      // a password typed one key press at a time: written once, as one value read from the environment
      if (this.c.secretTyped === locator.hint) return [];
      this.c.secretTyped = locator.hint;
      return [`await actions.type(${target}, ${this.c.secret(locator.hint, this.c.secretEnvName(locator))});`];
    }
    if (action.name === 'selectOption' && a[0] && isString(a[0])) return [`await actions.selectOption(${target}, ${this.c.value(a[0], locator)});`];
    if (action.name === 'setInputFiles' && a[0]) {
      if (ts.isArrayLiteralExpression(a[0]) && a[0].elements.length === 0) return [`await actions.clearFiles(${target});`];
      if (isString(a[0])) return [`await actions.uploadFile(${target}, ${this.c.constant('inputs', locator.hint, quote(a[0].text))});`];
      if (ts.isArrayLiteralExpression(a[0])) return [`await actions.uploadFile(${target}, ${this.c.constant('inputs', locator.hint, this.c.arg(a[0]))});`];
      return this.raw(statement, 'setInputFiles from memory (use actions.uploadFromMemory)');
    }
    if (action.name === 'dragTo' && a[0]) {
      const dest = this.c.locator(a[0], { register: true });
      return [`await actions.dragAndDrop(${target}, ${dest ? dest.code : this.c.arg(a[0])});`];
    }
    if (wrapper) return [`await actions.${wrapper}(${[target, ...a.map((n) => this.c.safeArg(n))].join(', ')});`];
    return this.raw(statement, `locator.${action.name}() has no framework wrapper`);
  }

  // ---- page / context level ----

  private pageCall(statement: ts.Statement, page: string, links: Link[]): Lines {
    const first = links[0];
    const second = links[1];
    const a = first?.args ?? [];
    if (!(first?.name === 'keyboard')) {
      this.c.secretFocus = undefined;
      this.c.secretTyped = undefined;
    }
    this.c.use('actions');
    if (!first) return this.raw(statement, 'a bare page reference');
    if (links.length === 1 && first.call) {
      switch (first.name) {
        case 'goto':
          if (a.length === 1 && a[0]) return [`await actions.goto(${page}, ${this.c.url(a[0])});`];
          return this.raw(statement, 'goto with options');
        case 'reload':
          return [`await actions.reload(${page});`];
        case 'goBack':
          return [`await actions.goBack(${page});`];
        case 'goForward':
          return [`await actions.goForward(${page});`];
        case 'waitForTimeout':
          this.c.warn(statement, `page.waitForTimeout(${a[0] ? this.c.text(a[0]) : ''}) was removed: a fixed wait is a guess - the actions and assertions after it already wait for what they need`);
          return [`// removed: page.waitForTimeout(${a[0] ? this.c.text(a[0]) : ''}) - actions and assertions wait for themselves`];
        case 'waitForLoadState':
          if (!a[0] || (isString(a[0]) && ['load', 'domcontentloaded'].includes(a[0].text))) return [`await actions.waitForLoadState(${page}${a[0] ? `, ${this.c.text(a[0])}` : ''});`];
          this.c.warn(statement, `page.waitForLoadState(${a[0] ? this.c.text(a[0]) : ''}) was removed: "networkidle" never settles on a page that polls - assert on what should be there instead`);
          return ['// removed: waitForLoadState(networkidle) - assert on the element or state you are waiting for'];
        case 'waitForURL':
          if (a.length === 1 && a[0]) {
            this.c.use('assertions');
            return [`await assertions.toHaveURL(${page}, ${this.c.expected(a[0], 'pageUrl')});`];
          }
          return this.raw(statement, 'waitForURL with options');
        case 'setViewportSize':
          if (a[0] && ts.isObjectLiteralExpression(a[0])) {
            const get = (key: string) => a[0] && ts.isObjectLiteralExpression(a[0]) ? a[0].properties.map((p) => (ts.isPropertyAssignment(p) && this.c.text(p.name) === key ? this.c.text(p.initializer) : undefined)).find(Boolean) : undefined;
            const [w, h] = [get('width'), get('height')];
            if (w && h) {
              this.c.use('emulation');
              return [`await emulation.setViewport(${page}, ${w}, ${h});`];
            }
          }
          return this.raw(statement, 'setViewportSize');
        case 'close':
          return [`// removed: ${page}.close() - the test fixture closes the page`];
        case 'pause':
          this.c.warn(statement, 'page.pause() was removed: it stops a run waiting for a person');
          return ['// removed: page.pause()'];
        case 'bringToFront':
          this.c.use('tabs');
          return [`await tabs.switchToTab(${page});`];
      }
    }
    if (links.length === 2 && first.name === 'keyboard' && !first.call && second?.call) {
      const b = second.args;
      const focus = this.c.secretFocus;
      if (second.name === 'press' && b[0]) {
        // keys pressed one by one into a secret field are its password: written once, as a value read from the environment
        if (focus && isString(b[0]) && SINGLE_KEY.test(b[0].text)) {
          if (this.c.secretTyped === focus.hint) return [];
          this.c.secretTyped = focus.hint;
          return [`await actions.typeOnPage(${page}, ${this.c.secret(focus.hint, this.c.secretEnvName(focus))});`];
        }
        this.c.secretTyped = undefined;
        return [`await actions.pressOnPage(${page}, ${this.c.safeArg(b[0])});`];
      }
      if (second.name === 'type' && b[0]) {
        if (isString(b[0]) && focus) return [`await actions.typeOnPage(${page}, ${this.c.secret(focus.hint, this.c.secretEnvName(focus))});`];
        return [`await actions.typeOnPage(${page}, ${isString(b[0]) ? this.c.constant('inputs', 'typedText', quote(b[0].text)) : this.c.safeArg(b[0])});`];
      }
    }
    if (links.length === 2 && first.name === 'mouse' && !first.call && second?.call) {
      const b = second.args;
      if (second.name === 'wheel' && b.length === 2) return [`await actions.scrollWheel(${page}, ${this.c.args(b)});`];
      if (second.name === 'move' && b.length >= 2) return [`await actions.moveMouse(${page}, ${this.c.text(b[0] as ts.Expression)}, ${this.c.text(b[1] as ts.Expression)});`];
    }
    return this.raw(statement, `${page}.${links.map((l) => l.name).join('.')}() has no framework wrapper`);
  }

  private contextCall(statement: ts.Statement, context: string, links: Link[]): Lines {
    const first = links[0];
    if (first?.name === 'close') return [`// removed: ${context}.close() - the test fixture closes the context`];
    this.c.usesContextFixture = true;
    return this.raw(statement, `${context}.${links.map((l) => l.name).join('.')}() has no framework wrapper`);
  }

  // ---- assertions ----

  private parseExpect(expr: ts.Expression): { target: ts.Expression; matcher: string; args: ts.Expression[]; negated: boolean; message?: ts.Expression } | undefined {
    if (!ts.isCallExpression(expr) || !ts.isPropertyAccessExpression(expr.expression)) return undefined;
    const matcher = expr.expression.name.text;
    let inner = strip(expr.expression.expression);
    let negated = false;
    if (ts.isPropertyAccessExpression(inner) && inner.name.text === 'not') {
      negated = true;
      inner = strip(inner.expression);
    }
    if (!ts.isCallExpression(inner) || !ts.isIdentifier(inner.expression) || inner.expression.text !== 'expect' || !inner.arguments[0]) return undefined;
    return { target: inner.arguments[0], matcher, args: [...expr.arguments], negated, message: inner.arguments[1] };
  }

  private assertion(statement: ts.Statement, e: { target: ts.Expression; matcher: string; args: ts.Expression[]; negated: boolean; message?: ts.Expression }): Lines {
    const locator = this.c.locator(e.target, { register: true });
    const strippedTarget = strip(e.target);
    const isPage = ts.isIdentifier(strippedTarget) && this.c.pageVars.has(strippedTarget.text);
    const supported = e.negated ? NEGATED_ASSERTIONS.has(e.matcher) : ASSERTIONS.has(e.matcher);
    const target = locator && locator.rest.length === 0 ? locator.code : isPage ? strippedTarget.getText(this.c.sf) : undefined;
    if (!supported || !target || e.message) {
      return this.raw(statement, `${e.negated ? 'not.' : ''}${e.matcher} has no framework wrapper for this target`);
    }
    this.c.use('assertions');
    // The values being compared (not options, not the attribute name) are named constants.
    const valueIndex = ['toHaveAttribute', 'toHaveCSS', 'toHaveJSProperty'].includes(e.matcher) ? 1 : 0;
    const subject = locator ? locator.hint : 'page';
    const suffix = EXPECTED_SUFFIX[e.matcher] ?? pascal(e.matcher.replace(/^toHave|^to/, ''));
    const hint = camel(`${subject} ${e.negated ? 'not ' : ''}${suffix}`);
    const skip = e.matcher === 'toMatchAriaSnapshot' || e.matcher === 'toHaveScreenshot';
    // what a password / token field is expected to contain is the secret itself: read from the environment, never written
    const secretValue = locator !== undefined && ['toHaveValue', 'toHaveValues'].includes(e.matcher) && SECRET_HINT.test(`${locator.description} ${locator.hint}`);
    const args = e.args.map((n, index) => {
      if (secretValue && index === 0 && isString(n)) return this.c.secret(locator.hint, this.c.secretEnvName(locator));
      return index === valueIndex && !skip ? this.c.expected(n, hint) : this.c.safeArg(n);
    });
    return [`await assertions.${e.negated ? 'not.' : ''}${e.matcher}(${[target, ...args].join(', ')});`];
  }

  // ---- fallback ----

  /** Keeps the recorded statement as Playwright code - its locators converted - marked so it is not forgotten. */
  private raw(statement: ts.Statement, why: string): Lines {
    this.c.todos++;
    this.c.warn(statement, `kept as Playwright code: ${why}`);
    this.c.usesExpect ||= /\bexpect\b/.test(this.c.text(statement));
    const source = this.c.scrubbed(statement);
    return [`// TODO(converter): ${why}`, ...source.split('\n')];
  }
}

// ---------------------------------------------------------------------------------------------------------------------

/** How a recorded test is marked: `test.skip(...)`, `test.fixme(...)`, `test.fail(...)`, `test.only(...)`. */
type Modifier = 'skip' | 'fixme' | 'fail' | 'only';
const MODIFIER_RANK: Modifier[] = ['skip', 'fixme', 'fail', 'only'];
/** The stronger of two modifiers (a skipped test inside `describe.only` stays skipped). */
const stronger = (a: Modifier | undefined, b: Modifier | undefined): Modifier | undefined =>
  a === undefined ? b : b === undefined ? a : (MODIFIER_RANK.indexOf(a) <= MODIFIER_RANK.indexOf(b) ? a : b);

interface FoundTest {
  title: string;
  statements: readonly ts.Statement[];
  fixtures: string[];
  node: ts.Node;
  /** skip / fixme / fail / only - from the test itself or an enclosing describe. Never dropped: a skipped test must not come back live. */
  modifier?: Modifier;
}

function findTests(sf: ts.SourceFile): { tests: FoundTest[]; uses: ts.Statement[]; library: boolean; warnings: string[] } {
  const tests: FoundTest[] = [];
  const uses: ts.Statement[] = [];
  const warnings: string[] = [];
  let library = false;
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const visit = (statement: ts.Statement, inherited: Modifier | undefined, depth: number) => {
    if (!ts.isExpressionStatement(statement)) return;
    const expr = statement.expression;
    if (ts.isCallExpression(expr)) {
      const callee = expr.expression;
      const calleeText = callee.getText(sf);
      if (calleeText === 'test.use') {
        uses.push(statement);
        return;
      }
      const testCall = /^test(?:\.(only|skip|fixme|fail|slow))?$/.exec(calleeText);
      if (testCall) {
        const fn = expr.arguments.find((a): a is ts.ArrowFunction | ts.FunctionExpression => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
        const title = isString(expr.arguments[0]) ? expr.arguments[0].text : 'test';
        // test.skip(title, body) defines a skipped test; test.skip(condition, reason) / test.skip(({ browserName }) => ...) skips what encloses it
        const defines = !!fn && isString(expr.arguments[0]);
        if (!defines && (testCall[1] === 'skip' || testCall[1] === 'fixme')) {
          uses.push(statement);
          if (depth > 0) warnings.push(`line ${lineOf(statement)}: "${calleeText}(...)" inside a describe is kept at the top of the file, so it applies to every converted test (more skipped, never fewer)`);
          return;
        }
        if (fn && ts.isBlock(fn.body)) {
          const fixtures: string[] = [];
          const first = fn.parameters[0]?.name;
          if (first && ts.isObjectBindingPattern(first)) for (const element of first.elements) fixtures.push(element.name.getText(sf));
          const own = testCall[1] && testCall[1] !== 'slow' ? (testCall[1] as Modifier) : undefined;
          tests.push({ title, statements: fn.body.statements, fixtures, node: statement, modifier: stronger(own, inherited) });
        }
        return;
      }
      const describe = /^test\.describe(?:\.(only|skip|fixme|fail|serial|parallel|configure))*$/.test(calleeText) ? calleeText.split('.').slice(2) : undefined;
      if (describe) {
        const fn = expr.arguments.find((a): a is ts.ArrowFunction | ts.FunctionExpression => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
        const own = describe.find((m): m is Modifier => ['only', 'skip', 'fixme', 'fail'].includes(m));
        if (fn && ts.isBlock(fn.body)) fn.body.statements.forEach((child) => visit(child, stronger(own, inherited), depth + 1));
        return;
      }
      // (async () => { ... })();   the library format
      const inner = ts.isParenthesizedExpression(callee) ? callee.expression : undefined;
      if (inner && (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) && ts.isBlock(inner.body)) {
        library = true;
        tests.push({ title: 'test', statements: inner.body.statements, fixtures: ['page'], node: statement });
      }
    }
  };
  sf.statements.forEach((statement) => visit(statement, undefined, 0));
  return { tests, uses, library, warnings };
}

/** In the library format the recording builds its own browser: drop that scaffolding. */
function dropLibraryScaffolding(statements: readonly ts.Statement[], c: Converter): ts.Statement[] {
  const kept: ts.Statement[] = [];
  for (const statement of statements) {
    const text = c.text(statement);
    if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations[0];
      const init = declaration?.initializer ? strip(declaration.initializer) : undefined;
      const source = init ? c.text(init) : '';
      if (/\.launch\(/.test(source) || /\.newContext\(/.test(source) || /require\(['"]playwright/.test(source)) {
        if (/\.newContext\(/.test(source) && /\(\s*\{/.test(source)) c.warnings.push(`line ${c.line(statement)}: newContext(...) options were not carried over - set them with test.use({ ... }) or a device project`);
        if (declaration && ts.isIdentifier(declaration.name) && /\.newContext\(/.test(source)) c.contextVars.add(declaration.name.text);
        continue;
      }
      if (/\.newPage\(\)/.test(source) && declaration && ts.isIdentifier(declaration.name) && /^\s*(await\s+)?\w+\.newPage\(\)/.test(source) && declaration.name.text === 'page') {
        continue; // the fixture provides `page`
      }
    }
    if (/^await\s+(browser|context)\.close\(\)/.test(text)) continue;
    kept.push(statement);
  }
  return kept;
}

const SECTION_COMMENTS: Record<string, string> = {
  urls: 'pages the recording visited (relative to BASE_URL)',
  inputs: 'what the recording typed, selected or uploaded - recognised secrets are read from the environment',
  expected: 'what the recording checked',
};

/** The CONSTANTS object: every URL, typed value and expected value, named once, to edit in one place. */
function constantsBlock(c: Converter, exported: boolean): string[] {
  if (c.constants.size === 0) return [];
  const lines = [
    '/** Everything the recording visited, typed and expected. Change a value here and every step that uses it follows. */',
    `${exported ? 'export ' : ''}const CONSTANTS = {`,
  ];
  for (const section of ['urls', 'inputs', 'expected']) {
    const entries = c.constants.get(section);
    if (!entries || entries.length === 0) continue;
    lines.push(`  // ${SECTION_COMMENTS[section]}`, `  ${section}: {`);
    for (const entry of entries) {
      if (entry.secret) lines.push(`    get ${entry.name}() {`, `      return ${entry.code};`, '    },');
      else lines.push(`    ${entry.name}: ${entry.code},`);
    }
    lines.push('  },');
  }
  lines.push('} as const;', '');
  return lines;
}

/** The LOCATORS object: every element the recording used, named once, as a function of the page it is looked up on. */
function locatorsBlock(c: Converter, exported: boolean): string[] {
  if (c.members.size === 0) return [];
  return [
    '/** Every element the recording used, named once. When the page changes, fix the locator here and every step follows. */',
    `${exported ? 'export ' : ''}const LOCATORS = {`,
    ...[...c.members.values()].map((m) => `  ${m.name}: (scope: Page) => ${m.code},`),
    '} as const;',
    '',
  ];
}

function csvEscape(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// ---------------------------------------------------------------------------------------------------------------------
// Feature rendering: the framework TypeScript the analysis above produces, translated line by line into Gherkin steps.
// The vocabulary is, first, the package's own BDD steps (`registerUiSteps` in src/bdd/steps.ts); elements those steps
// cannot name (test ids, CSS, frames, first-of-role ...) use the small recorded-steps vocabulary documented in
// features/steps/recorded.ts of this repo. Anything with no step equivalent becomes a `# TODO(converter)` comment in
// the scenario and is counted in the result's `todos`, exactly as the old spec output marked plain Playwright code.

/** Splits `text` on `sep` at nesting depth 0, honouring quotes, template literals and (), [] and {}. */
function splitTop(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (ch === sep && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** `callee(a, b)` -> the callee and its top-level arguments. The call must span the whole string. */
function parseCall(code: string): { callee: string; args: string[] } | undefined {
  const open = code.indexOf('(');
  if (open === -1 || !code.endsWith(')')) return undefined;
  const inner = code.slice(open + 1, -1);
  return { callee: code.slice(0, open).trim(), args: inner.trim() === '' ? [] : splitTop(inner, ',').map((a) => a.trim()) };
}

/** One `name` or `name(args)` segment of a locator chain. */
function chainSegment(part: string): { name: string; args: string[] } | undefined {
  const match = /^([A-Za-z_$][\w$]*)(?:\((.*)\))?$/s.exec(part.trim());
  if (!match) return undefined;
  return { name: match[1] as string, args: match[2] === undefined ? [] : splitTop(match[2], ',').map((a) => a.trim()) };
}

const isStringCode = (code: string): boolean => /^'(?:[^'\\]|\\.)*'$/.test(code.trim()) || /^"(?:[^"\\]|\\.)*"$/.test(code.trim());

function unquote(code: string): string {
  const trimmed = code.trim();
  const body = trimmed.slice(1, -1);
  return body.replace(/\\(.)/g, (_m, ch: string) => (ch === 'n' ? '\n' : ch === 'r' ? '\r' : ch === 't' ? '\t' : ch));
}

/** A value as it should appear inside a Gherkin step's "..." (the step machinery unescapes \" and \\). */
const gherkinString = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;

type LocatorKind = 'role' | 'text' | 'label' | 'placeholder' | 'alt' | 'title' | 'testid' | 'css' | 'xpath';

interface LocatorDesc {
  kind: LocatorKind;
  /** For kind 'role': the ARIA role. */
  role?: string;
  /** For kind 'role': the accessible name, when the locator has one. */
  name?: string;
  /** For the text-like kinds: the text / label / selector the locator looks up. */
  value?: string;
  /** Extra locator options (exact, checked, level ...) as written; steps cannot express them. */
  opts?: string;
  /** The page variable the locator is rooted at ('page', a popup variable, ...). */
  scopeVar: string;
  /** The frame selector, when the element is inside a frame. */
  frame?: string;
  /** The locator is looked up inside another locator (a filter's `has`, a scoped role call ...): steps cannot nest lookups. */
  scoped?: boolean;
  /** Chain narrowers after the locator itself: first / last / nth / filter / and / or. */
  mods: Array<{ name: string; args: string[] }>;
}

const MOD_LINKS = new Set(['first', 'last', 'nth', 'filter', 'and', 'or']);
const BY_KIND: Record<string, LocatorKind> = { byText: 'text', byLabel: 'label', byPlaceholder: 'placeholder', byAltText: 'alt', byTitle: 'title', byTestId: 'testid', byCss: 'css', byXpath: 'xpath' };
/** The recorded-steps word for the kinds the package steps cannot name. */
const FOUND_BY_WORD: Partial<Record<LocatorKind, string>> = { testid: 'testid', css: 'css', label: 'label', placeholder: 'placeholder', alt: 'alt', title: 'title', xpath: 'xpath' };

class FeatureTranslator {
  extraTodos = 0;
  private currentPage = 'page';

  constructor(private readonly c: Converter) {}

  /** The chain code for a page-object / LOCATORS member name, or undefined. */
  private memberChain(name: string): string | undefined {
    for (const member of this.c.members.values()) if (member.name === name) return member.code;
    return undefined;
  }

  /** What a recorded value expression becomes inside a step: a literal, an {{env:...}} placeholder, an <outline> column. */
  value(code: string): string | undefined {
    const trimmed = code.trim();
    const constRef = /^CONSTANTS\.(urls|inputs|expected)\.(\w+)$/.exec(trimmed);
    if (constRef) {
      const entry = this.c.constants.get(constRef[1] as string)?.find((e) => e.name === constRef[2]);
      return entry ? this.value(entry.code) : undefined;
    }
    const envRef = /^env\.get\('([^']+)'\)$/.exec(trimmed);
    if (envRef) return `{{env:${envRef[1] as string}}}`;
    const cellRef = /^cell\(row, '([^']+)'\)$/.exec(trimmed);
    if (cellRef) return `<${cellRef[1] as string}>`;
    if (isStringCode(trimmed)) return unquote(trimmed);
    if (/^-?\d+(\.\d+)?$/.test(trimmed) || trimmed === 'true' || trimmed === 'false') return trimmed;
    if (trimmed.startsWith('`') && trimmed.endsWith('`')) {
      const body = trimmed.slice(1, -1).replace(/\$\{env\.get\('([^']+)'\)\}/g, '{{env:$1}}');
      if (body.includes('${')) return undefined;
      return body.replace(/\\`/g, '`').replace(/\\\$\{/g, '${');
    }
    return undefined;
  }

  /** A regex or string expected-URL becomes the text of `the URL contains "..."`, when it is a plain literal pattern. */
  private urlContainsText(code: string): string | undefined {
    let trimmed = code.trim();
    const constRef = /^CONSTANTS\.(urls|inputs|expected)\.(\w+)$/.exec(trimmed);
    if (constRef) {
      const entry = this.c.constants.get(constRef[1] as string)?.find((e) => e.name === constRef[2]);
      if (!entry) return undefined;
      trimmed = entry.code.trim();
    }
    if (trimmed.startsWith('`')) {
      // a template (a URL with a credential read from the environment): the step interpolates {{env:...}} itself
      const templated = this.value(trimmed);
      if (templated === undefined) return undefined;
      return templated.replace(/^https?:\/\/[^/?#]+/i, '') || '/';
    }
    if (isStringCode(trimmed)) {
      const literal = unquote(trimmed);
      // a glob ('**/done') is matched by the step as a plain substring: drop the glob markers, keep the path part
      return literal.includes('*') ? literal.replace(/\*+/g, '') || undefined : literal;
    }
    if (trimmed.startsWith('/')) {
      const last = trimmed.lastIndexOf('/');
      if (last > 0) {
        const body = trimmed.slice(1, last).replace(/\\\//g, '/').replace(/^\^/, '').replace(/\$$/, '');
        return /[\\^$.*+?()[\]{}|]/.test(body) ? undefined : body;
      }
    }
    return undefined;
  }

  /** The frame / page a locator's scope expression is rooted at; `scoped` when the scope is itself a locator (a nested lookup). */
  private describeScope(scopeCode: string): { scopeVar: string; frame?: string; scoped?: boolean } {
    const trimmed = scopeCode.trim();
    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) return { scopeVar: trimmed };
    if (trimmed.endsWith('.contentFrame()')) {
      const inner = this.describe(trimmed.slice(0, -'.contentFrame()'.length));
      if (inner) return { scopeVar: inner.scopeVar, frame: inner.frame ?? inner.value ?? inner.name ?? '' };
    }
    const asChain = this.describe(trimmed);
    if (asChain?.frame) return { scopeVar: asChain.scopeVar, frame: asChain.frame };
    if (asChain) return { scopeVar: asChain.scopeVar, scoped: true };
    const root = splitTop(trimmed, '.')[0]?.trim() ?? 'page';
    return { scopeVar: root };
  }

  /** A locator chain (framework rendering) as a description the step mapping can work with. */
  describe(code: string): LocatorDesc | undefined {
    const parts = splitTop(code.trim(), '.').map((p) => p.trim());
    // page-object members and LOCATORS references resolve to the chain they were built from
    if (parts[0] === 'ui' && parts.length === 2 && parts[1]) {
      const chain = this.memberChain(parts[1]);
      const desc = chain ? this.describe(chain) : undefined;
      if (desc) desc.scopeVar = 'page'; // the page object is built from the test's page
      return desc;
    }
    if (parts[0] === 'LOCATORS' && parts.length === 2 && parts[1]) {
      const call = chainSegment(parts[1]);
      const chain = call ? this.memberChain(call.name) : undefined;
      if (!chain || !call) return undefined;
      const desc = this.describe(chain);
      if (!desc) return undefined;
      desc.scopeVar = (call.args[0] ?? 'page').trim();
      return desc;
    }
    const mods: LocatorDesc['mods'] = [];
    while (parts.length > 1) {
      const last = chainSegment(parts[parts.length - 1] as string);
      if (!last || !MOD_LINKS.has(last.name) || parts.length <= 2) break;
      mods.unshift({ name: last.name, args: last.args });
      parts.pop();
    }
    // role.<role>(scope, name?, opts?) / locators.byX(scope, value, opts?)
    if ((parts[0] === 'role' || parts[0] === 'locators') && parts.length === 2) {
      const call = chainSegment(parts[1] as string);
      if (!call || call.args.length === 0) return undefined;
      const scope = this.describeScope(call.args[0] as string);
      if (parts[0] === 'role') {
        const name = call.args[1] !== undefined && call.args[1] !== 'undefined' ? this.value(call.args[1]) : undefined;
        if (call.args[1] !== undefined && call.args[1] !== 'undefined' && name === undefined) return undefined;
        return { kind: 'role', role: call.name, name, opts: call.args[2], scopeVar: scope.scopeVar, frame: scope.frame, scoped: scope.scoped, mods };
      }
      if (call.name === 'byRole') {
        const role = call.args[1] !== undefined ? this.value(call.args[1]) : undefined;
        if (role === undefined) return undefined;
        let name: string | undefined;
        const opts = call.args[2];
        if (opts && /name\s*:/.test(opts)) {
          const nameArg = /name\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/.exec(opts)?.[1];
          name = nameArg ? unquote(nameArg) : undefined;
        }
        return { kind: 'role', role, name, opts, scopeVar: scope.scopeVar, frame: scope.frame, mods };
      }
      const kind = BY_KIND[call.name];
      const value = call.args[1] !== undefined ? this.value(call.args[1]) : undefined;
      if (!kind || value === undefined) return undefined;
      return { kind, value, opts: call.args[2], scopeVar: scope.scopeVar, frame: scope.frame, scoped: scope.scoped, mods };
    }
    // a chain rooted at a page variable: page.getByRole(...), page.locator(...), page.frameLocator(...).getByText(...)
    const root = parts[0] as string;
    if (/^[A-Za-z_$][\w$]*$/.test(root) && parts.length >= 2) {
      const links = parts.slice(1).map((p) => chainSegment(p));
      if (links.some((l) => !l)) return undefined;
      const segs = links as Array<{ name: string; args: string[] }>;
      let frame: string | undefined;
      let i = 0;
      if (segs[0]?.name === 'frameLocator') {
        frame = segs[0].args[0] !== undefined ? this.value(segs[0].args[0]) : undefined;
        i = 1;
      } else if (segs[0] && segs[1]?.name === 'contentFrame') {
        frame = segs[0].args[0] !== undefined ? this.value(segs[0].args[0]) : undefined;
        i = 2;
      }
      const link = segs[i];
      if (!link) return frame !== undefined ? { kind: 'css', value: '', scopeVar: root, frame, mods } : undefined;
      const rest = segs.slice(i + 1).map((s) => ({ name: s.name, args: s.args }));
      const allMods = [...rest, ...mods];
      if (link.name === 'getByRole') {
        const role = link.args[0] !== undefined ? this.value(link.args[0]) : undefined;
        if (role === undefined) return undefined;
        let name: string | undefined;
        const opts = link.args[1];
        if (opts && /name\s*:/.test(opts)) {
          const nameArg = /name\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/.exec(opts)?.[1];
          name = nameArg ? unquote(nameArg) : undefined;
        }
        return { kind: 'role', role, name, opts, scopeVar: root, frame, mods: allMods };
      }
      const kind = BY_KIND[link.name.replace('getBy', 'by')] ?? (link.name === 'locator' ? (link.args[0] && /^(xpath=|\/\/|\(\/\/)/.test(this.value(link.args[0]) ?? '') ? 'xpath' : 'css') : undefined);
      const value = link.args[0] !== undefined ? this.value(link.args[0]) : undefined;
      if (!kind || value === undefined) return undefined;
      return { kind, value: kind === 'xpath' ? value.replace(/^(xpath|css)=/, '') : value, opts: link.args[1], scopeVar: root, frame, mods: allMods };
    }
    return undefined;
  }

  private todo(lines: string[], why: string, original?: string): void {
    this.extraTodos++;
    this.c.warnings.push(`kept as a TODO comment in the feature: ${why}`);
    lines.push(`# TODO(converter): ${why}`);
    if (original) lines.push(`# ${original}`);
  }

  /** Emits the tab switch a step needs when it acts on another page than the current one; false when it cannot be said. */
  private ensurePage(lines: string[], scopeVar: string): boolean {
    if (scopeVar === this.currentPage) return true;
    if (scopeVar === 'page') {
      lines.push('When I switch back to the first tab');
      this.currentPage = 'page';
      return true;
    }
    return false;
  }

  // ---- locator actions ----

  private clickStep(desc: LocatorDesc): string | undefined {
    if (desc.scoped) return undefined;
    if (desc.frame) {
      if (desc.kind === 'role' && desc.name !== undefined) return `When I click the ${desc.role} ${gherkinString(desc.name)} inside the frame matching ${gherkinString(desc.frame)}`;
      if (desc.kind === 'text') return `When I click on ${gherkinString(desc.value as string)} inside the frame matching ${gherkinString(desc.frame)}`;
      const word = FOUND_BY_WORD[desc.kind];
      return word && desc.value !== undefined ? `When I click the element found by ${word} ${gherkinString(desc.value)} inside the frame matching ${gherkinString(desc.frame)}` : undefined;
    }
    if (desc.mods.length > 0) {
      if (desc.mods.length === 1 && desc.mods[0]?.name === 'first' && desc.kind === 'role') return `When I click the first element with the role ${gherkinString(desc.role as string)}`;
      return undefined;
    }
    if (desc.opts) return undefined;
    switch (desc.kind) {
      case 'role':
        return desc.name !== undefined ? `When I click the ${desc.role} ${gherkinString(desc.name)}` : `When I click an element with the role ${gherkinString(desc.role as string)}`;
      case 'text':
        return `When I click on ${gherkinString(desc.value as string)}`;
      default: {
        const word = FOUND_BY_WORD[desc.kind];
        return word ? `When I click the element found by ${word} ${gherkinString(desc.value as string)}` : undefined;
      }
    }
  }

  private actionStep(lines: string[], fn: string, args: string[]): void {
    const target = args[0] as string;
    const desc = this.describe(target);
    if (!desc) return this.todo(lines, `actions.${fn}() on an element the steps cannot name`, `await actions.${fn}(${args.join(', ')});`);
    if (desc.scoped) return this.todo(lines, `actions.${fn}() on an element looked up inside another element has no step equivalent`, `await actions.${fn}(${args.join(', ')});`);
    if (!this.ensurePage(lines, desc.scopeVar)) return this.todo(lines, `actions.${fn}() acts on a page the steps cannot switch to`, `await actions.${fn}(${args.join(', ')});`);
    const value = args[1] !== undefined ? this.value(args[1]) : undefined;
    const step = ((): string | undefined => {
      switch (fn) {
        case 'click':
          return args.length === 1 ? this.clickStep(desc) : undefined;
        case 'rightClick': {
          if (desc.frame || desc.mods.length > 0) return undefined;
          if (desc.kind === 'role' && desc.name !== undefined) return `When I right-click the ${desc.role} ${gherkinString(desc.name)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I right-click the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'dblClick': {
          if (desc.frame) return undefined;
          if (desc.kind === 'role' && desc.name !== undefined) return `When I double-click the ${desc.role} ${gherkinString(desc.name)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I double-click the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'hover': {
          if (desc.frame) return undefined;
          if (desc.kind === 'role' && desc.name !== undefined) return `When I hover over the ${desc.role} ${gherkinString(desc.name)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I hover over the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'fill':
        case 'type': {
          if (value === undefined) return undefined;
          if (desc.frame) return desc.kind === 'label' ? `When I fill in ${gherkinString(desc.value as string)} with ${gherkinString(value)} inside the frame matching ${gherkinString(desc.frame)}` : undefined;
          if (desc.kind === 'label') return `When I fill in ${gherkinString(desc.value as string)} with ${gherkinString(value)}`;
          if (desc.kind === 'role' && desc.role === 'textbox' && desc.name !== undefined) return `When I fill in ${gherkinString(desc.name)} with ${gherkinString(value)}`;
          if (desc.kind === 'placeholder') return `When I fill in the placeholder ${gherkinString(desc.value as string)} with ${gherkinString(value)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I fill in the element found by ${word} ${gherkinString(desc.value)} with ${gherkinString(value)}` : undefined;
        }
        case 'check':
        case 'uncheck': {
          if (desc.frame) return undefined;
          const labelText = desc.kind === 'label' ? desc.value : desc.kind === 'role' && desc.role === 'checkbox' ? desc.name : undefined;
          if (labelText !== undefined) return `When I ${fn} ${gherkinString(labelText)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I ${fn} the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'setChecked': {
          if (desc.frame || (args[1] !== 'true' && args[1] !== 'false')) return undefined;
          const verb = args[1] === 'true' ? 'check' : 'uncheck';
          const labelText = desc.kind === 'label' ? desc.value : desc.kind === 'role' && desc.role === 'checkbox' ? desc.name : undefined;
          if (labelText !== undefined) return `When I ${verb} ${gherkinString(labelText)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I ${verb} the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'selectOption': {
          if (desc.frame || args[1] === undefined) return undefined;
          const labelArg = /label\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/.exec(args[1])?.[1];
          const option = labelArg ? unquote(labelArg) : value;
          if (option === undefined) return undefined;
          if (desc.kind === 'label') return labelArg ? `When I select ${gherkinString(option)} from ${gherkinString(desc.value as string)}` : `When I select the option ${gherkinString(option)} from the field ${gherkinString(desc.value as string)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I select the option ${gherkinString(option)} from the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'clear': {
          if (desc.frame) return undefined;
          if (desc.kind === 'label') return `When I clear ${gherkinString(desc.value as string)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I clear the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'uploadFile': {
          if (desc.frame || value === undefined) return undefined;
          if (desc.kind === 'label') return `When I upload the file ${gherkinString(value)} to ${gherkinString(desc.value as string)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `When I upload the file ${gherkinString(value)} to the element found by ${word} ${gherkinString(desc.value)}` : undefined;
        }
        case 'dragAndDrop': {
          const dest = args[1] !== undefined ? this.describe(args[1]) : undefined;
          return desc.kind === 'text' && dest?.kind === 'text' ? `When I drag ${gherkinString(desc.value as string)} onto ${gherkinString(dest.value as string)}` : undefined;
        }
        default:
          return undefined;
      }
    })();
    if (step) lines.push(step);
    else this.todo(lines, `actions.${fn}() has no step equivalent for this element`, `await actions.${fn}(${args.join(', ')});`);
  }

  // ---- assertions ----

  private assertionStep(lines: string[], fn: string, negated: boolean, args: string[]): void {
    const target = (args[0] as string).trim();
    const original = `await assertions.${negated ? 'not.' : ''}${fn}(${args.join(', ')});`;
    if (target === 'page' || /^[A-Za-z_$][\w$]*$/.test(target)) {
      if (target !== 'page' && !this.ensurePage(lines, target)) return this.todo(lines, `assertions.${fn}() on a page the steps cannot switch to`, original);
      const value = args[1] !== undefined ? this.value(args[1]) : undefined;
      if (fn === 'toHaveURL' && !negated) {
        const text = args[1] !== undefined ? this.urlContainsText(args[1]) : undefined;
        // the step matches a part of the URL, where the recording matched the whole URL or a pattern: the closest step there is
        if (text !== undefined) return void lines.push(`Then the URL contains ${gherkinString(text)}`);
      }
      if (fn === 'toHaveTitle' && !negated && value !== undefined) return void lines.push(`Then the page title is ${gherkinString(value)}`);
      if (fn === 'toHaveScreenshot' && !negated && value !== undefined) return void lines.push(`Then the page matches the screenshot ${gherkinString(value)}`);
      return this.todo(lines, `assertions.${fn}() on the page has no step equivalent`, original);
    }
    const desc = this.describe(target);
    if (!desc) return this.todo(lines, `assertions.${fn}() on an element the steps cannot name`, original);
    if (desc.scoped) return this.todo(lines, `assertions.${fn}() on an element looked up inside another element has no step equivalent`, original);
    if (!this.ensurePage(lines, desc.scopeVar)) return this.todo(lines, `assertions.${fn}() acts on a page the steps cannot switch to`, original);
    const value = args[1] !== undefined ? this.value(args[1]) : undefined;
    const visible = (want: boolean): string | undefined => {
      if (desc.frame || desc.mods.length > 0) return undefined;
      if (desc.kind === 'role' && desc.name !== undefined) return want ? `Then I should see the ${desc.role} ${gherkinString(desc.name)}` : `Then I should not see the ${desc.role} ${gherkinString(desc.name)}`;
      if (desc.kind === 'text') return want ? `Then I should see ${gherkinString(desc.value as string)}` : `Then I should not see ${gherkinString(desc.value as string)}`;
      const word = FOUND_BY_WORD[desc.kind];
      return word && desc.value !== undefined ? `Then the element found by ${word} ${gherkinString(desc.value)} should ${want ? '' : 'not '}be visible` : undefined;
    };
    const step = ((): string | undefined => {
      switch (fn) {
        case 'toBeVisible':
          return negated ? visible(false) : visible(true);
        case 'toBeHidden':
          return negated ? visible(true) : visible(false);
        case 'toHaveText':
        case 'toContainText': {
          if (value === undefined) return undefined;
          const verb = fn === 'toHaveText' ? 'has the text' : 'contains the text';
          if (desc.frame) {
            return desc.kind === 'css' ? `Then the element ${gherkinString(desc.value as string)} inside the frame matching ${gherkinString(desc.frame)} ${verb} ${gherkinString(value)}` : undefined;
          }
          if (desc.mods.length === 1 && desc.mods[0]?.name === 'first' && desc.kind === 'role') return `Then the first element with the role ${gherkinString(desc.role as string)} ${verb} ${gherkinString(value)}`;
          if (desc.mods.length > 0) return undefined;
          if (desc.kind === 'role' && desc.name !== undefined) return `Then the ${desc.role} ${gherkinString(desc.name)} ${verb} ${gherkinString(value)}`;
          const word = FOUND_BY_WORD[desc.kind];
          return word && desc.value !== undefined ? `Then the element found by ${word} ${gherkinString(desc.value)} ${verb} ${gherkinString(value)}` : undefined;
        }
        case 'toHaveCount': {
          if (negated || desc.frame || desc.mods.length > 0 || desc.kind !== 'role' || desc.name !== undefined) return undefined;
          const count = args[1] !== undefined ? this.value(args[1]) : undefined;
          return count !== undefined && /^\d+$/.test(count) ? `Then I should see ${count} elements with the role ${gherkinString(desc.role as string)}` : undefined;
        }
        case 'toHaveValue': {
          if (negated || value === undefined || desc.frame) return undefined;
          const field = desc.kind === 'label' ? desc.value : desc.kind === 'role' && desc.role === 'textbox' ? desc.name : undefined;
          return field !== undefined ? `Then the field ${gherkinString(field)} has the value ${gherkinString(value)}` : undefined;
        }
        case 'toBeEnabled':
        case 'toBeDisabled':
        case 'toBeChecked':
          if (negated || desc.kind !== 'role' || desc.name === undefined || desc.frame) return undefined;
          return `Then the ${desc.role} ${gherkinString(desc.name)} is ${fn === 'toBeEnabled' ? 'enabled' : fn === 'toBeDisabled' ? 'disabled' : 'checked'}`;
        default:
          return undefined;
      }
    })();
    // the negated toBeChecked has its own step wording
    const finalStep = step ?? (fn === 'toBeChecked' && negated && desc.kind === 'role' && desc.name !== undefined && !desc.frame ? `Then the ${desc.role} ${gherkinString(desc.name)} is not checked` : undefined);
    if (finalStep) {
      lines.push(finalStep);
      const consumed = fn === 'toHaveAttribute' || fn === 'toHaveCSS' || fn === 'toHaveJSProperty' ? 3 : ['toHaveText', 'toContainText', 'toHaveValue', 'toHaveValues', 'toHaveCount', 'toHaveURL', 'toHaveTitle', 'toHaveScreenshot', 'toMatchAriaSnapshot'].includes(fn) ? 2 : 1;
      const extra = args.slice(consumed).filter((a) => a.startsWith('{'));
      if (extra.length > 0) lines.push(`# (the recorded assertion options ${extra.join(', ')} are not part of the step)`);
    } else this.todo(lines, `assertions.${negated ? 'not.' : ''}${fn}() has no step equivalent for this element`, original);
  }

  // ---- one rendered statement line ----

  private callStep(lines: string[], line: string): boolean {
    const match = /^await (actions|assertions|emulation|tabs|network)\.([\w.]+)\((.*)\);$/s.exec(line.trim());
    if (!match) return false;
    const ns = match[1] as string;
    const fn = match[2] as string;
    const args = splitTop(match[3] as string, ',').map((a) => a.trim()).filter((a) => a !== '');
    if (ns === 'assertions') {
      const negated = fn.startsWith('not.');
      this.assertionStep(lines, negated ? fn.slice(4) : fn, negated, args);
      return true;
    }
    if (ns === 'emulation' && fn === 'setViewport') {
      lines.push(`Given the viewport is ${args[1]} by ${args[2]}`);
      return true;
    }
    if (ns === 'tabs' && fn === 'switchToTab') {
      const target = (args[0] as string).trim();
      if (target === this.currentPage) lines.push('# (the recording brought that page to the front; it already is)');
      else if (target === 'page') lines.push('When I switch back to the first tab');
      else this.todo(lines, 'switching to that page has no step equivalent', line.trim());
      if (target === 'page') this.currentPage = 'page';
      return true;
    }
    if (ns !== 'actions') return false;
    switch (fn) {
      case 'goto': {
        const url = args[1] !== undefined ? this.value(args[1]) : undefined;
        if (url === undefined) return this.todo(lines, 'opening a page whose URL is not a literal has no step equivalent', line.trim()), true;
        lines.push(`Given I open the page ${gherkinString(url)}`);
        return true;
      }
      case 'reload':
        lines.push('When I reload the page');
        return true;
      case 'goBack':
        lines.push('When I go back in the browser');
        return true;
      case 'waitForLoadState':
        lines.push(`# waitForLoadState(${args[1] ?? ''}) is not a step: the steps that follow wait for what they need`);
        return true;
      case 'pressOnPage': {
        const key = args[1] !== undefined ? this.value(args[1]) : undefined;
        if (key === undefined) return this.todo(lines, 'pressing a key that is not a literal has no step equivalent', line.trim()), true;
        lines.push(`When I press the key ${gherkinString(key)}`);
        return true;
      }
      case 'typeOnPage': {
        const text = args[1] !== undefined ? this.value(args[1]) : undefined;
        if (text === undefined) return this.todo(lines, 'typing text that is not a literal has no step equivalent', line.trim()), true;
        lines.push(`When I type ${gherkinString(text)} into the page`);
        return true;
      }
      default:
        // a call whose first argument is the page itself (goForward, typeOnPage, scrollWheel, moveMouse, ...)
        if (args[0] !== undefined && /^[A-Za-z_$][\w$]*$/.test(args[0].trim())) {
          this.todo(lines, `actions.${fn}() on the page has no step equivalent`, line.trim());
          return true;
        }
        this.actionStep(lines, fn, args);
        return true;
    }
  }

  /** A wrapped block (popup / download / dialog / chooser / response): its head line, body lines and closing line. */
  private blockStep(lines: string[], head: string, body: string[], closing: string, rest: string[]): void {
    const inner: string[] = [];
    this.translateLines(body, inner, rest);
    const popup = /^(?:const (\w+) = )?await (?:actions\.waitForNewTab|tabs\.waitForNewPage)\(/.exec(head);
    if (popup) {
      const binding = popup[1];
      const referenced = binding !== undefined && rest.some((l) => new RegExp(`\\b${binding}\\b`).test(l));
      if (binding && referenced) {
        const clickIndex = inner.findIndex((l) => /^When I click (?:the \w+|on) "(?:[^"\\]|\\.)*"$/.test(l));
        const m = clickIndex !== -1 ? /^When I click (?:the (\w+)|on) ("(?:[^"\\]|\\.)*")$/.exec(inner[clickIndex] as string) : null;
        if (clickIndex !== -1 && m) {
          inner[clickIndex] = m[1] ? `When I click the ${m[1]} ${m[2]} and switch to the new tab` : `When I click on ${m[2]} and switch to the new tab`;
          this.currentPage = binding;
        } else {
          this.todo(inner, 'the new tab this recording uses has no step equivalent for the click that opens it', head);
        }
      }
      lines.push(...inner);
      return;
    }
    if (/actions\.downloadAndRead\(/.test(head)) {
      const clickIndex = inner.findIndex((l) => /^When I click (?:the \w+|on) "(?:[^"\\]|\\.)*"$/.test(l));
      if (clickIndex !== -1) {
        const line = inner[clickIndex] as string;
        inner[clickIndex] = line.startsWith('When I click on') ? line.replace(/^When I click on/, 'When I download the file by clicking on') : line.replace(/^When I click the/, 'When I download the file by clicking the');
      } else this.todo(inner, 'the download has no step equivalent for the click that starts it', head);
      lines.push(...inner);
      return;
    }
    if (/actions\.chooseFiles\(/.test(head)) {
      lines.push(...inner);
      const files = /\},\s*(.+)\);$/.exec(closing)?.[1] ?? "''";
      const fileText = this.value(files) ?? files;
      this.todo(lines, `the file chooser opened by the steps above was answered with ${fileText} - no step answers a file chooser, so the files were not set`);
      return;
    }
    if (/waitFor(Response|Request)Matching\(/.test(head)) {
      lines.push(...inner);
      const kind = head.includes('Response') ? 'response' : 'request';
      const pattern = parseCall(head.replace(/^(?:const \w+ = )?await /, '').replace(/, async \(\) => \{$/, ')'))?.args[1] ?? '';
      this.todo(lines, `the recording waited for a ${kind} matching ${pattern} around the steps above - no step waits for one, so only the steps themselves remain`);
      return;
    }
    if (/dialogs\.handleDialogDuring\(/.test(head)) {
      const answer = /\},\s*(.+)\);$/.exec(closing)?.[1] ?? "'accept'";
      const acceptText = /\{\s*accept:\s*(.+?)\s*\}/.exec(answer)?.[1];
      lines.push(answer === "'dismiss'" ? 'Given I dismiss all dialogs' : 'Given I accept all dialogs');
      lines.push(...inner);
      if (acceptText) this.todo(lines, `the prompt was answered with ${acceptText} - the accept-all step cannot type an answer, so the dialog is only accepted`);
      return;
    }
    this.todo(lines, 'a wrapped block the converter does not model', head);
    lines.push(...inner);
  }

  private static readonly BLOCK_HEAD = /^(?:const \w+ = )?\(?await (?:actions\.(?:waitForNewTab|downloadAndRead|chooseFiles|waitForResponseMatching)|tabs\.waitForNewPage|network\.waitForRequestMatching|dialogs\.handleDialogDuring)\(/;

  /** Translates one test's rendered lines into steps and comments. `rest` is what follows (for popup binding checks). */
  translateLines(input: string[], lines: string[], rest: string[] = []): void {
    let inRaw = false;
    for (let i = 0; i < input.length; i++) {
      const rawLine = input[i] as string;
      const line = rawLine.trim();
      if (line === '') continue;
      if (line.startsWith('// TODO(converter):')) {
        lines.push(`#${line.slice(2)}`);
        inRaw = true;
        continue;
      }
      if (line.startsWith('//')) {
        lines.push(`#${line.slice(2)}`);
        continue;
      }
      if (/^const ui = create\w+Page\(page\);$/.test(line)) continue;
      if (FeatureTranslator.BLOCK_HEAD.test(line) && /async \(\) => \{$/.test(line)) {
        const body: string[] = [];
        let closing = '';
        for (i++; i < input.length; i++) {
          const next = (input[i] as string).trimEnd();
          if (next.trim().startsWith('}')) {
            closing = next.trim();
            break;
          }
          body.push(next.replace(/^ {2}/, ''));
        }
        this.blockStep(lines, line, body, closing, [...input.slice(i + 1), ...rest]);
        inRaw = false;
        continue;
      }
      if (/^const \w+ = await tabs\.openNewPage\(/.test(line)) {
        this.todo(lines, 'opening a new page has no step equivalent; the steps keep using the first page', line);
        inRaw = false;
        continue;
      }
      if (this.callStep(lines, line)) {
        inRaw = false;
        continue;
      }
      // anything else is the continuation of a statement the analysis kept as plain Playwright (already counted there)
      lines.push(`# ${line}`);
      if (!inRaw) this.extraTodos++;
      inRaw = true;
    }
  }

  /** One recorded test as a Scenario (or Scenario Outline in data mode). */
  scenario(found: { title: string; modifier?: Modifier; inner: string[] }, opts: { tag: string; data: boolean; columns: Array<{ name: string; value: string }> }): string[] {
    this.currentPage = 'page';
    const steps: string[] = [];
    this.translateLines(found.inner, steps);
    const tagText = opts.tag.startsWith('@') ? opts.tag : `@${opts.tag}`;
    const tags = [tagText, ...(found.modifier === 'skip' || found.modifier === 'fixme' ? ['@skip'] : [])];
    const out: string[] = [];
    if (found.modifier === 'only') out.push('  # recorded as test.only - Gherkin has no "only": the scenario runs with the rest (forbidOnly has nothing to catch here)');
    if (found.modifier === 'fail') out.push('  # recorded as test.fail (expected to fail) - Gherkin has no equivalent: the scenario runs as a normal one');
    if (found.modifier === 'fixme') out.push('  # recorded as test.fixme: tagged @skip, like a skipped test');
    out.push(`  ${tags.join(' ')}`);
    out.push(`  ${opts.data ? 'Scenario Outline' : 'Scenario'}: ${found.title}`);
    out.push(...steps.map((l) => `    ${l}`));
    if (opts.data) {
      const cell = (v: string) => v.replace(/\|/g, '\\|').replace(/\n/g, '\\n');
      out.push('', '    Examples:');
      out.push(`      | ${opts.columns.map((col) => col.name).join(' | ')} |`);
      out.push(`      | ${opts.columns.map((col) => cell(col.value)).join(' | ')} |`);
    }
    return out;
  }
}

/**
 * Converts what `npx playwright codegen` records (the `playwright-test` TypeScript output, or the `library` JavaScript
 * output) into a Gherkin `.feature`: scenarios written in this framework's BDD step vocabulary (`registerUiSteps` in
 * `src/bdd`, plus the small recorded-steps vocabulary for elements those steps cannot name - test ids, CSS, frames),
 * with the passwords and tokens it recognises read from the environment as `{{env:...}}` placeholders, fixed waits
 * removed, and anything that has no step equivalent kept as a marked `# TODO(converter)` comment in the scenario.
 *
 * The analysis is the one the old spec output used: the recording is first rendered as framework TypeScript
 * (`actions` / `locators` / `assertions`, CONSTANTS / LOCATORS objects, popup / download / dialog helpers, secret
 * scrubbing), and that rendering is then translated line by line into steps - so every secret rule, locator rule and
 * wrapper the converter has applies to the feature exactly as it applied to the spec.
 */
export function convertCodegen(text: string, options: ConvertOptions): ConvertResult {
  const sf = ts.createSourceFile('recording.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const { tests, uses, library, warnings: findWarnings } = findTests(sf);
  if (tests.length === 0) {
    throw new Error(`No Playwright test found in ${options.source}. Expected what "npx playwright codegen" records: test('...', async ({ page }) => { ... }).`);
  }

  const baseName = options.baseName ?? path.basename(options.source).replace(/\.[^.]+$/, '').replace(/\.spec$/, '');
  const converter = new Converter(sf, options);
  converter.warnings.push(...findWarnings);
  const statements = new StatementConverter(converter);
  const tag = options.tag ?? '@ui';

  const foundTests: Array<{ title: string; modifier?: Modifier; inner: string[] }> = [];
  const pageName = pascal(baseName) || 'Recorded';
  for (const found of tests) {
    converter.pageVars = new Set(['page']);
    converter.contextVars = new Set(['context']);
    const list = library ? dropLibraryScaffolding(found.statements, converter) : [...found.statements];
    const lines = statements.block(list);
    const inner: string[] = [];
    if (options.pageObjects) inner.push(`const ui = create${pageName}Page(page);`);
    inner.push(...lines);
    const title = found.title === 'test' ? baseName : found.title;
    if (found.modifier === 'only') converter.warnings.push(`"${title}" was recorded as test.only: Gherkin has no "only", so the scenario runs with the rest`);
    foundTests.push({ title, modifier: found.modifier, inner });
  }
  // test.use({ ... }) / conditional test.skip(...) at file level: scrubbed now, so the feature knows whether it needs `env`
  const usesCode = uses.map((u) => converter.scrubbed(u));
  if (converter.origins.size > 1 && !options.keepHost) {
    converter.warnings.push(`The recording visited ${converter.origins.size} different origins (${[...converter.origins].join(', ')}); BASE_URL can only be one - use --keep-host to keep full URLs`);
  }
  if (usesCode.length > 0) {
    converter.warnings.push('test.use(...) / conditional test.skip(...) have no Gherkin equivalent; kept as comments at the top of the feature - apply them in the project\'s fixtures instead');
  }

  // ---- the feature itself ----
  const uiImport = options.uiImport ?? '@automation/referenced-automation-ui';
  const origins = [...converter.origins].sort();
  const translator = new FeatureTranslator(converter);
  const featureTitle = baseName.replace(/[-_]+/g, ' ').replace(/^./, (ch) => ch.toUpperCase());
  const scenarioBlocks: string[] = [];
  for (const found of foundTests) {
    scenarioBlocks.push(...translator.scenario(found, { tag, data: !!options.data, columns: converter.columns }), '');
  }
  converter.todos += translator.extraTodos;
  const header = [
    `# Generated by ui-codegen-to-playwright from ${options.source}.`,
    '# Edit freely - or keep the recording as the source of truth and convert it again to a new file.',
    // What is true: values typed into fields named like a secret, and credentials the converter recognises (cookies, auth
    // headers, URL tokens, ...), are read from the environment. A secret it does not recognise is written as recorded.
    '# Secrets the converter recognised are read from the environment (not written here); review the file for any it did not before committing.',
    ...(converter.envVars.size > 0 ? [`# Set: ${[...converter.envVars].sort().join(', ')}`] : []),
    ...(origins.length > 0 && !options.keepHost ? [`# Paths are relative to BASE_URL - set it to ${origins[0]} to open what was recorded.`] : []),
    ...(usesCode.length > 0 ? ['# Recording setup kept from the recording (no Gherkin equivalent - apply it in the project\'s fixtures):', ...usesCode.flatMap((u) => u.split('\n').map((l) => `# ${l}`))] : []),
  ];
  const featureCode = [...header, `Feature: ${featureTitle}`, '', ...scenarioBlocks]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\s+$/, '\n');

  const result: ConvertResult = {
    feature: featureCode,
    warnings: converter.warnings,
    envVars: [...converter.envVars].sort(),
    origins,
    tests: tests.length,
    todos: converter.todos,
  };

  if (options.pageObjects) {
    const usesRole = [...converter.members.values()].some((m) => m.code.includes('role.'));
    const members = [...converter.members.values()];
    const lines = [
      `// Generated by ui-codegen-to-playwright from ${options.source}.`,
      '// CONSTANTS and LOCATORS first: change a value or fix a locator once, here. Then the page object built from them - rename members, group them into components, add methods.',
      ...(converter.usesEnv ? ["import { loadEnv } from '@automation/referenced-automation-utils';"] : []),
      "import type { Locator, Page } from '@playwright/test';",
      `import { locators } from ${quote(uiImport.startsWith('.') ? path.posix.join('..', uiImport) : uiImport)};`,
      '',
      ...(converter.usesEnv ? ['const env = loadEnv();'] : []),
      ...(usesRole ? ['const { role } = locators;'] : []),
      ...(converter.usesEnv || usesRole ? [''] : []),
      ...constantsBlock(converter, true),
      ...locatorsBlock(converter, true),
      `export interface ${pageName}Page {`,
      ...members.map((m) => `  readonly ${m.name}: Locator;`),
      '}',
      '',
      `export function create${pageName}Page(page: Page): ${pageName}Page {`,
      '  return {',
      ...members.map((m) => `    ${m.name}: LOCATORS.${m.name}(page),`),
      '  };',
      '}',
      '',
    ];
    result.pageObject = { fileName: `${pageName}Page.ts`, code: lines.join('\n') };
  }

  if (options.data) {
    const row: Record<string, string> = Object.fromEntries(converter.columns.map((c) => [c.name, c.value]));
    const names2 = converter.columns.map((c) => c.name);
    result.data = {
      fileName: `${baseName}.data.csv`,
      rows: [row],
      csv: `${names2.map(csvEscape).join(',')}\n${names2.map((n) => csvEscape(row[n] as string)).join(',')}\n`,
    };
  }
  return result;
}
