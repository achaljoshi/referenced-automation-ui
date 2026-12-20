# BDD conversion traceability — referenced-automation-ui

Phase 0 (2026-12-20), branch `muse/bdd-only`. One row per plain `*.spec.ts` under `tests/` at the Phase 0 baseline.
Categories per BDD_ONLY_CONVERSION_PLAN §2: A convert · B convert via internal steps · C meta/guard · D regenerate · E merge/delete (candidate — only after the line-by-line coverage check in that repo's phase).
`UNCERTAIN` in a row means the classification or approach genuinely needs a decision in that repo's phase — it is not a guess dressed up as a fact.

**Inventory: 22 plain specs, 8 existing feature files.** Category totals: A=1, B=15, C=2, D=3, E=1.

Existing features: `features/api-integration.feature`, `features/browser-state.feature`, `features/dashboard.feature`, `features/dialogs.feature`, `features/login.feature`, `features/network.feature`, `features/scenario-data.feature`, `features/tabs.feature`

| Spec | Cat | Existing feature coverage | Target feature / steps | Disposition |
|---|---|---|---|---|
| `tests/accessibility.spec.ts` (18 lines) | A | None | New features/accessibility.feature | Convert |
| `tests/advancedLocators.spec.ts` (82 lines) | B | None | Extend features/locators.feature (new) with locator internal steps in src/bdd | Convert via internal steps |
| `tests/bddSteps.spec.ts` (67 lines) | B | N/A — tests the steps themselves | Self-testing scenarios for the 'I should (not) see' step vocabulary | Convert via internal steps — UNCERTAIN: UNCERTAIN approach: scenarios would use the very steps under test; Phase 1b must decide self-referential scenarios vs a createBdd-level harness feature |
| `tests/browserState.spec.ts` (193 lines) | B | Partial: browser-state.feature covers storage basics; emulation/clock/pageAs not covered | Extend features/browser-state.feature | Convert via internal steps; E-check each block before deleting any part |
| `tests/codegenConverter.spec.ts` (904 lines) | B | None | New features/codegen-converter.feature; prerequisite: plan §5 converter output change | Convert via internal steps after converter emits BDD — UNCERTAIN: 904 lines / ~72 tests — largest ui spec; split across locator/action/assertion features |
| `tests/dialogs.spec.ts` (83 lines) | E | Yes: dialogs.feature exists for the same behaviour | features/dialogs.feature | Candidate E — line-by-line coverage check in Phase 1b; any gap becomes A in dialogs.feature, then delete |
| `tests/envDocs.spec.ts` (490 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/generated/loginFlow.spec.ts` (85 lines) | D | N/A — generated output | Regenerate via converted ui-codegen-to-playwright as feature | Regenerate; delete plain output |
| `tests/generated/loginFlowData.spec.ts` (94 lines) | D | N/A — generated output | Regenerate via converted ui-codegen-to-playwright (data mode) as feature | Regenerate; delete plain output |
| `tests/generated/loginFlowPageObjects.spec.ts` (38 lines) | D | N/A — generated output | Regenerate via converted ui-codegen-to-playwright (page-objects mode) as feature | Regenerate; delete plain output |
| `tests/inputActions.spec.ts` (145 lines) | B | Partial: login/dashboard features use a few actions end-to-end only | New features/input-actions.feature with action steps | Convert via internal steps |
| `tests/locatorsAndAssertions.spec.ts` (96 lines) | B | Partial: @smoke login-flow coverage only | New features/locators.feature + features/assertions.feature | Convert via internal steps |
| `tests/network.spec.ts` (229 lines) | B | Partial: network.feature exists; trackNetwork/HAR-update semantics not covered | Extend features/network.feature | Convert via internal steps; E-check covered blocks |
| `tests/noWaits.spec.ts` (112 lines) | B | None | New features/waiting.feature (auto-wait semantics of actions/state reads) | Convert via internal steps |
| `tests/pageGuard.spec.ts` (86 lines) | B | None | New features/framework-behaviour.feature (guardPage scenarios) | Convert via internal steps; nested-run reporting tests need a harness step (see Uncertainties) |
| `tests/scenarioBanner.spec.ts` (44 lines) | B | None | Extend features/framework-behaviour.feature | Convert via internal steps — UNCERTAIN: Borderline C: banner is reporting infrastructure; B chosen because behaviour is runtime, not repo content |
| `tests/secrets.spec.ts` (165 lines) | B | None | New features/secret-masking.feature | Convert via internal steps |
| `tests/softAndEventually.spec.ts` (119 lines) | B | None | New features/assertions.feature (soft/eventually section) | Convert via internal steps; nested-run reporting assertions need a harness step (see Uncertainties) |
| `tests/tabsAndEvaluate.spec.ts` (68 lines) | B | Partial: tabs.feature covers tab basics; evaluate/init-script/exposeFunction not covered | Extend features/tabs.feature; new evaluate scenarios | Convert via internal steps |
| `tests/utilsMethods.spec.ts` (18 lines) | B | None | New features/utils-contract.feature | Convert via internal steps |
| `tests/visualAndPerformance.spec.ts` (130 lines) | B | None | New features/visual-and-performance.feature | Convert via internal steps; baselines must be regenerated on Windows per audit |
| `tests/windowsDocs.spec.ts` (261 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |

Notes: test counts were extracted statically; specs that generate cases dynamically report 0 extracted `test()` calls and are flagged in their row. No spec has been converted yet — this table is the Phase 0 deliverable and the checklist for this repo's conversion phase.
