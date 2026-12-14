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
  EVENT_SUITE_BEGIN,
} = Runner.constants;

// Characters that are invalid or discouraged in XML 1.0 (http://www.w3.org/TR/xml/#charsets) and can occur in e.g. stacktraces.
// With the `u` flag the surrogate range only matches lone surrogates, so emoji are kept.
// Based on https://github.com/MylesBorins/xml-sanitizer/ (licensed MIT)
const INVALID_CHARACTERS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u0084\u0086-\u009F\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/gu; // eslint-disable-line no-control-regex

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

class CypressCircleCIReporter extends Mocha.reporters.Base {
  file = "";

  private testStartedAt = Date.now();

  private runStartedAt = Date.now();

  private counts = { passed: 0, failed: 0, pending: 0 };

  constructor(runner: Runner, options?: MochaOptions) {
    super(runner, options);

    const projectPath: string | undefined = options?.reporterOptions?.project;
    const resultsDir: string =
      options?.reporterOptions?.resultsDir || "./test_results/cypress";
    const resultFileName: string =
      options?.reporterOptions?.resultFileName || "cypress-[hash]";
    const consoleOutput: boolean =
      options?.reporterOptions?.consoleOutput !== false;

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

    runner.on(EVENT_TEST_BEGIN, () => {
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

    runner.on(EVENT_TEST_FAIL, (test, err) => {
      const duration = this.getDuration(test);
      let message = "";
      if (err.message && typeof err.message.toString === "function") {
        message = String(err.message);
      } else if (typeof err.inspect === "function") {
        message = String(err.inspect());
      }

      const failureMessage = err.stack || message;

      this.counts.failed += 1;
      root
        .ele("testcase", this.getTestcaseAttributes(test, duration))
        .ele("failure", {
          message: removeInvalidCharacters(message) || "",
          type: err.name || "",
        })
        .ele({ $: removeInvalidCharacters(failureMessage) });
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
      root.ele("testcase", this.getTestcaseAttributes(test, duration));
      if (consoleOutput) {
        process.stdout.write(`  - ${stripAnsi(test.fullTitle())} (pending)\n`);
      }
    });

    runner.on(EVENT_RUN_END, () => {
      const { passed, failed, pending } = this.counts;
      const duration = (Date.now() - this.runStartedAt) / 1000;

      // Counted here rather than read from `runner.stats`, whose `tests` can
      // leave out skipped tests, so the totals always match the testcases.
      root.att("time", duration.toFixed(4));
      root.att("tests", String(passed + failed + pending));
      root.att("failures", String(failed));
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
      name: removeInvalidCharacters(stripAnsi(test.title)),
      file: this.file,
      time: (duration / 1000).toFixed(4),
      classname: removeInvalidCharacters(stripAnsi(getClassname(test))),
    };
  };
}

export default CypressCircleCIReporter;
