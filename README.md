# cypress-circleci-reporter

![CircleCI](https://img.shields.io/circleci/build/github/ksocha/cypress-circleci-reporter?style=flat-square)
![npm](https://img.shields.io/npm/v/cypress-circleci-reporter?style=flat-square)
![GitHub](https://img.shields.io/github/license/ksocha/cypress-circleci-reporter?style=flat-square)

Cypress test reporter for CircleCI based on [mocha-junit-reporter](https://github.com/michaelleeallen/mocha-junit-reporter). Helps with test parallelization.

## Requirements

- Cypress 10 or newer (12.3.0 or newer for `recordRetries`)
- Node.js 20.0.0 or newer
- Mocha 7 or newer (bundled with Cypress; only needed separately for standalone use)

## Installation

```shell
npm install cypress-circleci-reporter --save-dev
```

```shell
yarn add cypress-circleci-reporter --dev
```

```shell
pnpm add cypress-circleci-reporter --save-dev
```

## Usage

After installing the reporter, configure Cypress to use it. There are two ways to do this.

### Option 1: cypress.config.ts

```ts
import { defineConfig } from "cypress";

export default defineConfig({
  reporter: "cypress-circleci-reporter",
  reporterOptions: {
    resultsDir: "./test_results/cypress",
    resultFileName: "cypress-[hash]",
  },
  e2e: {
    // ...
  },
});
```

### Option 2: CLI flags

Pass `--reporter` and `--reporter-options` directly to the `cypress run` command:

```shell
npx cypress run --reporter cypress-circleci-reporter --reporter-options "resultsDir=./test_results/cypress,resultFileName=cypress-[hash]"
```

### CircleCI config example

```yaml
run_cypress_tests:
  parallelism: 3 # or any other number that suits your needs
  steps:
    # some previous steps

    - run:
        name: Run cypress tests
        command: |
          circleci tests glob "cypress/e2e/**/*.cy.js" | circleci tests run --command="xargs npx cypress run --reporter cypress-circleci-reporter --spec" --verbose --split-by=timings

    - store_test_results:
        path: test_results
    - store_artifacts:
        path: test_results
```

First test run with this config should create and store reports for each test file. These will be used during next runs to determine timings of each test. CircleCI will then split the test files between available containers to speed up the process.

`circleci tests run` also enables [rerunning only the failed tests](https://circleci.com/docs/guides/test/rerun-failed-tests/), which `circleci tests split` does not support. Cypress may warn that `--spec` received a space-separated list; all the listed specs still run, so you can ignore it.

A spec file that fails to compile (e.g. because of a syntax error) gets no report, because Cypress never starts its tests. The job still fails, but the spec doesn't appear in the CircleCI test results, so check the job output for the error.

### Configuration options

Options can be passed via `reporterOptions` in `cypress.config.ts` or via the `--reporter-options` CLI flag.

| Parameter      | Default                  | Effect                                                                                                                                                                     |
| -------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| project        | `undefined`              | If you use Cypress' `project` parameter, this should be set to the same value.                                                                                             |
| resultsDir     | `./test_results/cypress` | Directory that reports will be saved into.                                                                                                                                 |
| resultFileName | `cypress-[hash]`         | Name of the file created for each test run. Must include `[hash]` — each spec file is processed completely separately during each `cypress run` execution.                 |
| consoleOutput  | `true`                   | When enabled, prints test names and results to stdout as they run, including a summary of passing, failing, and pending tests.                                             |
| recordRetries  | `false`                  | Also writes each failed attempt of a retried test as a failed `testcase`. Requires Cypress 12.3.0 or newer. See [Recording retried attempts](#recording-retried-attempts). |

### Recording retried attempts

With [test retries](https://docs.cypress.io/app/guides/test-retries) enabled, a test that fails and then passes on a later attempt is reported only as passed, so nothing in the results shows that it is flaky. Set `recordRetries=true` to also write each failed attempt, ahead of the test's final result. This requires Cypress 12.3.0 or newer; older versions don't tell reporters about retried attempts, so the option has no effect:

```xml
<testcase name="saves the form" file="cypress/e2e/form.cy.js" time="0.0000" classname="form">
  <failure message="expected 0 to equal 1" type="AssertionError">...</failure>
</testcase>
<testcase name="saves the form" file="cypress/e2e/form.cy.js" time="1.2340" classname="form"/>
```

A failed attempt has the same `classname` and `file` as the final result, and `time="0"`. It also has the same `name`, unless the test finally fails in a hook: Cypress then names the final result after the hook, e.g. `"before each" hook for "saves the form"`, while the earlier attempts keep the test's own name.

CircleCI adds up the `time` of every `testcase` with the same `file` when it splits tests by timings, so attempts that carried their own duration would make a spec weigh more after each flaky run. The `tests` and `failures` counts of the `testsuite` include the failed attempts.
