# cypress-circleci-reporter

![CircleCI](https://img.shields.io/circleci/build/github/ksocha/cypress-circleci-reporter?style=flat-square)
![npm](https://img.shields.io/npm/v/cypress-circleci-reporter?style=flat-square)
![GitHub](https://img.shields.io/github/license/ksocha/cypress-circleci-reporter?style=flat-square)

Cypress test reporter for CircleCI based on [mocha-junit-reporter](https://github.com/michaelleeallen/mocha-junit-reporter). Helps with test parallelization.

## Requirements

- Cypress 3.8.3 or newer

## Installation

```shell
$ npm install cypress-circleci-reporter mocha --save-dev
```

```shell
$ yarn add cypress-circleci-reporter mocha --dev
```

## Usage

After installing the reporter, you'll need to modify your config to use it:

### CircleCI config example

```
run_cypress_tests:
  parallelism: 3        # or any other number that suits your needs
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

Options can be passed to the reported by adding `--reporter-options` parameter to the CLI command.

Example: `--reporter cypress-circleci-reporter --reporter-options "resultsDir=./results/cypress,resultFileName=result-[hash]"`

| Parameter      | Default                  | Effect                                                                                                                                                                          |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| project        | `undefined`              | If you use Cypress' `project` parameter, this should be set to the same value.                                                                                                  |
| resultsDir     | `./test_results/cypress` | Name of the directory that reports will be saved into.                                                                                                                          |
| resultFileName | `cypress-[hash]`         | Name of the file that will be created for each test run. Must include `[hash]` string as each spec file is processed completely separately during each `cypress run` execution. |
| consoleOutput  | `true`                   | When enabled, prints test names and results to stdout as they run, including a summary of passing, failing, and pending tests.                                                  |
| recordRetries  | `false`                  | Also writes each failed attempt of a retried test as a failed `testcase`. See [Recording retried attempts](#recording-retried-attempts).                                        |

### Recording retried attempts

With [test retries](https://docs.cypress.io/app/guides/test-retries) enabled, a test that fails and then passes on a later attempt is reported only as passed, so nothing in the results shows that it is flaky. Set `recordRetries=true` to also write each failed attempt, ahead of the test's final result:

```xml
<testcase name="saves the form" file="cypress/e2e/form.cy.js" time="0.0000" classname="form">
  <failure message="expected 0 to equal 1" type="AssertionError">...</failure>
</testcase>
<testcase name="saves the form" file="cypress/e2e/form.cy.js" time="1.2340" classname="form"/>
```

A failed attempt has the same `name`, `classname` and `file` as the final result, and `time="0"`. CircleCI adds up the `time` of every `testcase` with the same `file` when it splits tests by timings, so attempts that carried their own duration would make a spec weigh more after each flaky run. The `tests` and `failures` counts of the `testsuite` include the failed attempts.
