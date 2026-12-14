# cypress-circleci-reporter

![CircleCI](https://img.shields.io/circleci/build/github/ksocha/cypress-circleci-reporter?style=flat-square)
![npm](https://img.shields.io/npm/v/cypress-circleci-reporter?style=flat-square)
![GitHub](https://img.shields.io/github/license/ksocha/cypress-circleci-reporter?style=flat-square)

Cypress test reporter for CircleCI based on [mocha-junit-reporter](https://github.com/michaelleeallen/mocha-junit-reporter). Helps with test parallelization.

## Requirements

- Cypress 3.8.3 or newer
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
        command: yarn cypress run --spec "$(circleci tests glob "./cypress/e2e/**/*.cy.js" | circleci tests split --split-by=timings | paste -sd "," -)" --reporter cypress-circleci-reporter

    - store_test_results:
        path: test_results
    - store_artifacts:
        path: test_results
```

First test run with this config should create and store reports for each test file. These will be used during next runs to determine timings of each test. CircleCI will then split the test files between available containers to speed up the process.

### Configuration options

Options can be passed via `reporterOptions` in `cypress.config.ts` or via the `--reporter-options` CLI flag.

| Parameter      | Default                  | Effect                                                                                                                                                     |
| -------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| project        | `undefined`              | If you use Cypress' `project` parameter, this should be set to the same value.                                                                             |
| resultsDir     | `./test_results/cypress` | Directory that reports will be saved into.                                                                                                                 |
| resultFileName | `cypress-[hash]`         | Name of the file created for each test run. Must include `[hash]` — each spec file is processed completely separately during each `cypress run` execution. |
| consoleOutput  | `true`                   | When enabled, prints test names and results to stdout as they run, including a summary of passing, failing, and pending tests.                             |
