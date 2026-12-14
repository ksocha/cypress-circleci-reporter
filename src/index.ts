import { create } from "xmlbuilder2";
import Mocha, { Runner, Test, type MochaOptions } from "mocha";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { stripVTControlCharacters as stripAnsi } from "node:util";

const {
  EVENT_RUN_BEGIN,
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

type RetryAttempt = {
  title: string;
  state?: string;
  parent?: Test["parent"];
  err?: TestError;
};

// Characters that are invalid or discouraged in XML 1.0 (http://www.w3.org/TR/xml/#charsets) and can occur in e.g. stacktraces.
// With the `u` flag the surrogate range only matches lone surrogates, so emoji are kept.
// Based on https://github.com/MylesBorins/xml-sanitizer/ (licensed MIT)
const INVALID_CHARACTERS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u0084\u0086-\u009F\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/gu; // eslint-disable-line no-control-regex

function toXMLText(input: string) {
  // ANSI codes go first: removing their escape character alone would leave
  // the rest of the code (e.g. "[31m") behind.
  return (
    stripAnsi(input)
      .replace(INVALID_CHARACTERS_REGEX, "")
      // xmlbuilder2 leaves anything that looks like an entity unescaped, so a
      // literal "&nbsp;" would make the whole report malformed.
      .replace(/&/g, "&amp;")
  );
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
  // The value may arrive as a string when set through `--reporter-options`.
  return option === true || option === "true";
}

class CypressCircleCIReporter extends Mocha.reporters.Base {
  file = "";

  private currentTest: Test | undefined;

  private testStartedAt = Date.now();

  private runStartedAt = Date.now();

  private counts = { passed: 0, failed: 0, pending: 0, retried: 0 };

  constructor(runner: Runner, options?: MochaOptions) {
    super(runner, options);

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

    runner.on(EVENT_RUN_BEGIN, () => {
      this.runStartedAt = Date.now();
    });

    runner.on(EVENT_SUITE_BEGIN, (suite) => {
      if (suite.file) {
        this.file = path.join(projectPath || "", suite.file);
      }
      if (consoleOutput && suite.title) {
        process.stdout.write(`\n  ${suite.title}\n`);
      }
    });

    runner.on(EVENT_TEST_BEGIN, (test) => {
      this.currentTest = test;
      this.testStartedAt = Date.now();
    });

    runner.on(EVENT_TEST_PASS, (test) => {
      const duration = this.getDuration(test);

      this.counts.passed += 1;
      root.ele("testcase", this.getTestcaseAttributes(test, duration));
      if (consoleOutput) {
        process.stdout.write(
          `  ✓ ${stripAnsi(test.fullTitle())} (${duration}ms)\n`,
        );
      }
    });

    if (recordRetries) {
      runner.on(EVENT_TEST_RETRY, (attempt: RetryAttempt, err?: TestError) => {
        // With experimental retries, Cypress also re-runs attempts that passed.
        if (attempt.state === "passed") {
          return;
        }

        // Mocha passes the Test and the error. Cypress passes a plain object
        // carrying `err` but no `parent`, so the suite path comes from the
        // test that began; attempts always belong to the test that is running.
        const test =
          attempt.parent || !this.currentTest
            ? (attempt as Test)
            : this.currentTest;
        const error = err || attempt.err || {};
        const message = getErrorMessage(error);

        this.counts.retried += 1;
        this.addFailure(
          // A file's total time is what timing-based test splitting weighs,
          // so a retried attempt adds no time of its own.
          root.ele("testcase", this.getTestcaseAttributes(test, 0)),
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
      const duration = this.getDuration(test);
      const message = getErrorMessage(err);

      this.counts.failed += 1;
      this.addFailure(
        root.ele("testcase", this.getTestcaseAttributes(test, duration)),
        err,
      );
      if (consoleOutput) {
        process.stdout.write(
          `  ✗ ${stripAnsi(test.fullTitle())} (${duration}ms)\n`,
        );
        process.stdout.write(`      ${message}\n`);
      }
    });

    runner.on(EVENT_TEST_PENDING, (test) => {
      // skipped tests don't run, so elapsed time (e.g. from hooks) isn't theirs
      const duration = this.getDuration(test, 0);

      this.counts.pending += 1;
      root
        .ele("testcase", this.getTestcaseAttributes(test, duration))
        .ele("skipped");
      if (consoleOutput) {
        process.stdout.write(`  - ${stripAnsi(test.fullTitle())} (pending)\n`);
      }
    });

    runner.on(EVENT_RUN_END, () => {
      const { passed, failed, pending, retried } = this.counts;
      const duration = (Date.now() - this.runStartedAt) / 1000;

      // Counted here rather than read from `runner.stats`, whose `tests` can
      // leave out skipped tests, so the totals always match the testcases.
      root.att("time", duration.toFixed(4));
      // Each retried attempt is a <testcase> with a <failure> of its own.
      root.att("tests", String(passed + failed + pending + retried));
      root.att("failures", String(failed + retried));
      root.att("skipped", String(pending));

      if (consoleOutput) {
        process.stdout.write(
          `\n  ${passed} passing, ${failed} failing, ${pending} pending (${duration.toFixed(2)}s)\n\n`,
        );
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
        message: toXMLText(message),
        type: toXMLText(String(err.name || "")),
      })
      // Not CDATA, which can't contain "]]>" and makes xmlbuilder2 throw.
      .txt(toXMLText(String(err.stack || message)));
  };

  // Cypress reports no duration for some failures (e.g. command timeouts).
  // Recording 0 makes CircleCI's timing-based splitting treat those specs as
  // free, so fall back to the time since the test began (or the previous ended).
  private getDuration = (
    test: Test,
    fallbackDuration = Date.now() - this.testStartedAt,
  ) => {
    this.testStartedAt = Date.now();
    return test.duration ?? fallbackDuration;
  };

  private getTestcaseAttributes = (test: Test, duration: number) => {
    return {
      name: toXMLText(test.title),
      file: this.file,
      time: (duration / 1000).toFixed(4),
      classname: toXMLText(getClassname(test)),
    };
  };
}

export default CypressCircleCIReporter;
