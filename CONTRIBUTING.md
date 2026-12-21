# Contributing to referenced-automation-ui

The shared rules (tests with negative controls, no hard waits, no secrets, ADRs, review checklist, deprecation policy) are in
[`referenced-automation-utils/docs/governance/CONTRIBUTING.md`](../referenced-automation-utils/docs/governance/CONTRIBUTING.md).
Release and upgrade steps: [`RELEASING.md`](../referenced-automation-utils/docs/governance/RELEASING.md). Decisions: [`docs/adr`](../referenced-automation-utils/docs/adr/README.md).

## Before you push
```bash
npm run lint && npm run typecheck && npm test && npm run security
```
(Windows PowerShell 5.1 has no `&&`: run the four commands on separate lines, or use PowerShell 7.)

A new environment variable, or a changed default, goes into `.env.example` (all the metadata lines), the README "Configuration reference" table and, for a secret, `.env.local.example`; the framework-compliance scenarios (`features/framework-compliance.feature`) fail until they agree with the code. In examples, use `npm run codegen-to-tests -- <recording>` inside this repo (`npx ui-codegen-to-playwright` works only from a project that depends on this package), show a PowerShell form beside any POSIX `NAME=value command` line, and select tests with forward slashes (the compliance scenarios check this).

Update `CHANGELOG.md`. This repo is in the chain `utils` -> `api`/`ui` -> `sap` -> `ui-api`: repackage after a change and re-test `sap` and `ui-api`.

## BDD-only tests (family rule, decided 2026-12-20 — conversion complete in this repo)

This repo is one of the five BDD-only repos in the `referenced-automation-*` family
(`api`, `ui`, `sap`, `sas`, `ui-api`): **every test in this repo must be a playwright-bdd
test** — a `.feature` file plus step definitions (`features/`, `features/steps/`, `src/bdd/`
or, in `sap`, `src/gui/steps.ts`). Plain Playwright `*.spec.ts` tests are not allowed here.

- New tests are written as scenarios from the start. Do not add a plain `*.spec.ts`.
- Support code is not a test and is unaffected: `tests/support/**`, step definitions, and
  (in `ui-api`) `tests/auth.setup.ts` stay as plain TypeScript.
- Framework-internal behaviour is tested through scenarios too, using internal step
  vocabulary — not by keeping a plain spec "just for the library".
- Converters and recorders in this family must generate `.feature` + steps, never specs.
- `referenced-automation-utils` is **exempt** from this rule: it is a pure utility repo
  imported by the other projects and has no BDD. Do not "fix" that.
- The plain specs that existed when this rule was decided are inventoried in
  `docs/BDD_CONVERSION.md` with a category, a target feature and the outcome for every
  file. The conversion is complete in this repo: `playwright.config.ts` has only the
  `bdd` project, and the utils framework audit's `bdd-plain-spec` rule fails if a plain
  spec reappears under `tests/`.
