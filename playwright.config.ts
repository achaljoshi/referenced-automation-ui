import { devices } from '@playwright/test';
import { createPlaywrightConfig } from '@automation/referenced-automation-utils';
import { defineBddConfig } from 'playwright-bdd';

// Every repo in the family runs Playwright the same way, defined once in
// utils: BROWSER / DEVICE / HEADLESS / WORKERS / RETRIES / the *_TIMEOUT_MS
// family / TEST_ID_ATTRIBUTE / ... are all read from the active
// .env.<ENV> file or the real environment - see createPlaywrightConfig's
// doc comment for the full list. `dir: __dirname` makes the same
// .env.<ENV> load whether you start tests from a terminal, an IDE's Run
// button, or CI.
// This repo is BDD-only (see docs/BDD_CONVERSION.md): every test is a Gherkin
// scenario. `bddgen` turns features/*.feature + features/steps/*.ts into
// runnable tests in .features-gen/ (the npm scripts run it first), and the
// bdd project below is the ONLY project - there is no plain-spec project.
const bddTestDir = defineBddConfig({
  features: 'features/*.feature',
  steps: 'features/steps/*.ts',
  outputDir: '.features-gen',
});

export default createPlaywrightConfig({
  dir: __dirname,
  name: '@automation/referenced-automation-ui',
  baseUrlKey: 'BASE_URL',
  overrides: {
    // Replace the factory's browser projects with the single bdd project: the
    // scenarios drive a real browser, on desktop Chromium - the same `use`
    // the bdd project inherited from the factory's chromium project before.
    projects: [
      {
        name: 'bdd',
        testDir: bddTestDir,
        use: { ...devices['Desktop Chrome'] },
        // Visual baselines are COMMITTED under tests/__screenshots__/visualAndPerformance.spec.ts/ (the folder
        // the pre-BDD spec used), so the bdd project resolves snapshots there - NOT under .features-gen/, which
        // is git-ignored generated output: the default per-test-file location there made a fresh clone fail
        // every visual comparison until someone copied the baselines in by hand (Phase 4 fix; the baseline PNGs
        // themselves are unchanged). The name carries no browser/OS suffix: the suite's screenshots are solid
        // colours (identical everywhere). For pages with text, give each feature's baselines their own committed
        // folder here so each browser/OS can keep its own - or generate them in the CI container and commit those.
        snapshotPathTemplate: '{testDir}/../tests/__screenshots__/visualAndPerformance.spec.ts/{arg}{ext}',
      },
    ],
  },
});
