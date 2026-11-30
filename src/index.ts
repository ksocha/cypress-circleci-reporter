import { create } from "xmlbuilder2";
import Mocha, { Runner, Test, type MochaOptions } from "mocha";
import createStatsCollector from "mocha/lib/stats-collector";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import stripAnsi from "strip-ansi";

const {
  EVENT_RUN_END,
  EVENT_TEST_BEGIN,
  EVENT_TEST_FAIL,
  EVENT_TEST_PASS,
  EVENT_TEST_PENDING,
  EVENT_TEST_RETRY,
  EVENT_SUITE_BEGIN,
} = Runner.constants;

type TestError = {
  name?: string;
  message?: unknown;
  stack?: string;
  inspect?: () => unknown;
};

type XMLBuilder = ReturnType<typeof create>;

type FailedAttempt = {
  title: string;
  parent?: Test["parent"];
  err?: TestError;
};

// A subset of invalid characters as defined in http://www.w3.org/TR/xml/#charsets that can occur in e.g. stacktraces
// regex lifted from https://github.com/MylesBorins/xml-sanitizer/ (licensed MIT)
const INVALID_CHARACTERS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007f-\u0084\u0086-\u009f\uD800-\uDFFF\uFDD0-\uFDFF\uFFFF\uC008]/g; // eslint-disable-line no-control-regex

function removeInvalidCharacters(input: string) {
  return input ? input.replace(INVALID_CHARACTERS_REGEX, "") : input;
}

function getClassname(test: Test) {
  let { parent } = test;
  const titles = [];
  while (parent) {
    if (parent.title) {
      titles.unshift(parent.title);
    }
    parent = parent.parent;
  }
  return titles.join(".");
}

function getErrorMessage(err: TestError) {
  if (err.message && typeof err.message.toString === "function") {
    return String(err.message);
  }
  if (typeof err.inspect === "function") {
    return String(err.inspect());
  }
  return "";
}

function isEnabled(option: unknown) {
  // `--reporter-options` on the CLI passes every value as a string.
  return option === true || option === "true";
}

class CypressCircleCIReporter extends Mocha.reporters.Base {
  file = "";
  private currentTest: Test | undefined;
  private retriedAttempts = 0;

  constructor(runner: Runner, options?: MochaOptions) {
    super(runner, options);

    createStatsCollector(runner);
    const projectPath: string | undefined = options?.reporterOptions?.project;
    const resultsDir: string =
      options?.reporterOptions?.resultsDir || "./test_results/cypress";
    const resultFileName: string =
      options?.reporterOptions?.resultFileName || "cypress-[hash]";
    const consoleOutput: boolean =
      options?.reporterOptions?.consoleOutput !== false;
    const recordRetries = isEnabled(options?.reporterOptions?.recordRetries);

    if (resultFileName.indexOf("[hash]") < 0) {
      throw new Error(`resultFileName must contain '[hash]'`);
    }

    const resultFilePath = path.join(resultsDir, `${resultFileName}.xml`);

    const root = create({ version: "1.0", encoding: "UTF-8" }).ele(
      "testsuite",
      {
        name: "cypress",
        timestamp: new Date().toISOString().slice(0, -5),
      },
    );

    runner.on(EVENT_SUITE_BEGIN, (suite) => {
      if (suite.file) {
        this.file = path.join(projectPath || "", suite.file);
      }
      if (consoleOutput && suite.title) {
        process.stdout.write(`\n  ${suite.title}\n`);
      }
    });

    runner.on(EVENT_TEST_PASS, (test) => {
      root.ele("testcase", this.getTestcaseAttributes(test));
      if (consoleOutput) {
        process.stdout.write(`  ✓ ${stripAnsi(test.fullTitle())} (${test.duration || 0}ms)\n`);
      }
    });

    runner.on(EVENT_TEST_BEGIN, (test) => {
      this.currentTest = test;
    });

    if (recordRetries) {
      runner.on(EVENT_TEST_RETRY, (attempt: FailedAttempt, err?: TestError) => {
        // Mocha passes the Test and the error. Cypress passes a plain object
        // carrying `err` but no `parent`, so the suite path comes from the
        // test that began; attempts always belong to the test that is running.
        const test =
          attempt.parent || !this.currentTest
            ? (attempt as Test)
            : this.currentTest;
        const error = err || attempt.err || {};
        const message = getErrorMessage(error);

        this.retriedAttempts += 1;
        this.addFailure(
          // A file's total time is what timing-based test splitting weighs,
          // so a retried attempt adds no time of its own.
          root.ele("testcase", {
            ...this.getTestcaseAttributes(test),
            time: (0).toFixed(4),
          }),
          error,
        );
        if (consoleOutput) {
          const title =
            typeof test.fullTitle === "function"
              ? test.fullTitle()
              : attempt.title;
          process.stdout.write(`  ↻ ${stripAnsi(title)} (failed, retrying)\n`);
          process.stdout.write(`      ${message}\n`);
        }
      });
    }

    runner.on(EVENT_TEST_FAIL, (test, err) => {
      const message = getErrorMessage(err);

      this.addFailure(
        root.ele("testcase", this.getTestcaseAttributes(test)),
        err,
      );
      if (consoleOutput) {
        process.stdout.write(`  ✗ ${stripAnsi(test.fullTitle())} (${test.duration || 0}ms)\n`);
        process.stdout.write(`      ${message}\n`);
      }
    });

    runner.on(EVENT_TEST_PENDING, (test) => {
      root.ele("testcase", this.getTestcaseAttributes(test));
      if (consoleOutput) {
        process.stdout.write(`  - ${stripAnsi(test.fullTitle())} (pending)\n`);
      }
    });

    runner.on(EVENT_RUN_END, () => {
      root.att("time", ((runner.stats?.duration || 0) / 1000).toFixed(4));
      // Each retried attempt is a <testcase> with a <failure> of its own.
      root.att(
        "tests",
        String((runner.stats?.tests || 0) + this.retriedAttempts),
      );
      root.att(
        "failures",
        String((runner.stats?.failures || 0) + this.retriedAttempts),
      );
      root.att("skipped", String(runner.stats?.pending || 0));

      if (consoleOutput) {
        const passed = (runner.stats?.tests || 0) - (runner.stats?.failures || 0) - (runner.stats?.pending || 0);
        const failed = runner.stats?.failures || 0;
        const pending = runner.stats?.pending || 0;
        const duration = ((runner.stats?.duration || 0) / 1000).toFixed(2);
        process.stdout.write(`\n  ${passed} passing, ${failed} failing, ${pending} pending (${duration}s)\n\n`);
      }

      const xmlText = root.end({ prettyPrint: true }).toString();

      const finalPath = resultFilePath.replace(
        "[hash]",
        crypto.createHash("md5").update(xmlText).digest("hex"),
      );

      const finalPathDir = path.dirname(finalPath);

      if (!fs.existsSync(finalPathDir)) {
        fs.mkdirSync(finalPathDir, { recursive: true });
      }
      fs.writeFileSync(finalPath, xmlText, "utf-8");
    });
  }

  private addFailure = (testcase: XMLBuilder, err: TestError) => {
    const message = getErrorMessage(err);

    testcase
      .ele("failure", {
        message: removeInvalidCharacters(message) || "",
        type: err.name || "",
      })
      .ele({ $: removeInvalidCharacters(err.stack || message) });
  };

  private getTestcaseAttributes = (test: Test) => {
    return {
      name: stripAnsi(test.title),
      file: this.file,
      time:
        typeof test.duration === "undefined"
          ? 0
          : (test.duration / 1000).toFixed(4),
      classname: stripAnsi(getClassname(test)),
    };
  };
}

export default CypressCircleCIReporter;
