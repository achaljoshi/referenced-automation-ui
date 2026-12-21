@ui @regression
Feature: Framework compliance
  The configuration reference and the Windows documentation agree with the code (the old envDocs and windowsDocs guards, Category C / decision D1)

  # ---- configuration reference: .env.example, README table and the code agree (13 tests in the old envDocs spec) ----

  Scenario: Discovery is not vacuous: every source yields keys, and the known ones are found
    Given the repository files as committed
    Then the configuration discovery is not vacuous

  Scenario: every variable this repo reads itself is documented
    Given the repository files as committed
    Then every variable this repo reads is documented in .env.example

  Scenario: every shared key createPlaywrightConfig, the logger, randomUtils and loadEnv read is documented
    Given the repository files as committed
    Then every variable the shared utils code reads is documented in .env.example

  Scenario: every key the converter writes with a fixed name is documented, and nothing is documented that nothing reads
    Given the repository files as committed
    Then every converter key is documented and .env.example documents nothing that nothing reads

  Scenario: the pass-through list is not stale: each entry is documented, has a reason, and is read by no code
    Given the repository files as committed
    Then the pass-through list is not stale

  Scenario: every entry has a description and the Read from / Values / Default / Required / Secret / Example lines
    Given the repository files as committed
    Then every entry in .env.example has a description and all the metadata lines

  Scenario: "Read from" agrees with the code: loadEnv keys can come from a .env file, process.env / script keys cannot
    Given the repository files as committed
    Then the Read from lines agree with how the code reads each variable

  Scenario: the quoting tip appears exactly once, and the header explains the secret file name and the three shells
    Given the repository files as committed
    Then the quoting tip appears exactly once and the header explains the secret file name and the three shells

  Scenario: the README table lists exactly the documented variables, with the same Secret marks
    Given the repository files as committed
    Then the README configuration table lists exactly the documented variables with the same Secret marks

  Scenario: the README section says which keys are shared and which are repo-specific, and links the utils documentation
    Given the repository files as committed
    Then the README configuration section says which keys are shared and links the utils documentation

  Scenario: every internal link of the README points at a heading
    Given the repository files as committed
    Then every internal link of the README points at a heading

  Scenario: .env.local.example exists, has an entry for every Secret: YES key, and only <placeholder> values
    Given the repository files as committed
    Then .env.local.example has an entry for every secret and only placeholder values

  Scenario: .env.local.example is not git-ignored (it is a template) while the real secret files are
    Given the repository files as committed
    Then the secret template is not git-ignored while the real secret files are

  # ---- envDocs negative controls: each checker must be able to fail (9 tests in the old envDocs spec) ----

  Scenario: Negative control: the code extractor finds env.get*, process.env and baseUrlKey reads - and ignores comments, dynamic names and other .get calls
    Given the repository files as committed
    Then the code-reads negative control reports exactly the synthetic keys

  Scenario: Negative control: a variable the code reads but .env.example lacks is reported (and one that is documented is not)
    Given the repository files as committed
    Then the missing-documentation negative control reports the synthetic keys

  Scenario: Negative control: the shell extractor finds ${X:-}, %X% and defined X, and skips what the script assigns itself
    Given the repository files as committed
    Then the shell-reads negative control reports exactly the synthetic keys

  Scenario: Negative control: an entry that lacks a metadata line is reported, each line by name
    Given the repository files as committed
    Then the metadata negative control reports each missing line by name

  Scenario: Negative control: a documented key that nothing reads is reported unless it is on the pass-through list
    Given the repository files as committed
    Then the documented-but-unread negative control reports the stale key

  Scenario: Negative control: "Read from" that contradicts the code is reported, both ways
    Given the repository files as committed
    Then the Read from negative control reports a contradiction both ways

  Scenario: Negative control: a README table that differs from the file is reported: a missing row, an extra row, a wrong Secret mark, a short row
    Given the repository files as committed
    Then the table-difference negative control reports synthetic mismatches

  Scenario: Negative control: a secret template that misses a secret, lists a non-secret or holds a real-looking value is reported
    Given the repository files as committed
    Then the local-example negative control reports synthetic problems

  Scenario: Negative control: the tip counter and the anchor check can fail
    Given the repository files as committed
    Then the TIP-count and anchor negative controls can fail

  # ---- the package can run its own commands inside its own repo (the old windowsDocs spec) ----

  Scenario: package.json has the alias codegen-to-tests, and every bin has an alias that runs the same file
    Given the repository files as committed
    Then package.json has the converter aliases and every bin has an npm script that runs it

  Scenario: smoke: `npm run codegen-to-tests --silent -- --help` runs the converter from the repo root and prints its usage
    Given the repository files as committed
    Then the converter starts through its npm script and prints its usage

  Scenario: the usage text shows the in-repo forms and labels the npx form as the one for a dependent project
    Given the repository files as committed
    Then the usage text shows the in-repo forms and labels the npx form for dependent projects

  Scenario: no document, usage text, script or pipeline runs `npx <own command>` unless it says it is for a project that depends on this package
    Given the repository files as committed
    Then no document runs npx of an own bin without saying it is for a dependent project

  Scenario: the generated features carry the header the converter writes (adapted: the converter now writes features, not specs)
    Given the repository files as committed
    Then the generated features carry the header the converter writes

  # ---- the documentation is correct for PowerShell and for Windows paths ----

  Scenario: README has a Windows first run section with the setup, build, test-selection steps and the table of first errors
    Given the repository files as committed
    Then the README has the Windows first run section with the promised contents

  Scenario: no document has `playwright test` followed by a backslash path (the file finds no tests)
    Given the repository files as committed
    Then no document selects a Playwright test file with a backslash path

  Scenario: every bash example in the README that sets an environment variable or uses a (cd ... && ...) subshell is followed by a PowerShell one
    Given the repository files as committed
    Then every bash-only example in the README has a PowerShell form next to it

  Scenario: setup.bat tells a PowerShell user how to call it and shows the PowerShell form of set BROWSER=...
    Given the repository files as committed
    Then the setup scripts show the PowerShell forms

  Scenario: the VS Code launch configuration works on Windows: no ${relativeFile} (backslashes) and a program that is a JavaScript file
    Given the repository files as committed
    Then the VS Code launch configuration works on Windows

  # ---- windowsDocs negative controls: each checker must be able to fail (6 tests in the old windowsDocs spec) ----

  Scenario: Negative control: npx <own command> is flagged alone, accepted with the explanation on the same line or within 8 lines above, flagged when it is further away
    Given the repository files as committed
    Then the npx-of-own-bin negative control flags and accepts the synthetic lines

  Scenario: Negative control: a backslash path after playwright test is flagged; forward slashes, titles and plain options are not
    Given the repository files as committed
    Then the backslash-path negative control flags and accepts the synthetic lines

  Scenario: Negative control: a bin without an npm alias, or with an alias that runs something else, is reported
    Given the repository files as committed
    Then the bin-alias negative control detects a bin without an alias

  Scenario: Negative control: a bash example with an inline variable, export or (cd && ...) needs a PowerShell block right after it
    Given the repository files as committed
    Then the POSIX-only negative control flags and accepts the synthetic blocks

  Scenario: Negative control: an echoed set BROWSER=... hint without the PowerShell form is flagged
    Given the repository files as committed
    Then the cmd-only browser hint negative control flags and accepts the synthetic lines

  Scenario: Negative control: windowsSection finds the section and nothing when the heading is missing
    Given the repository files as committed
    Then the windows-section negative control finds the section and nothing when the heading is missing
