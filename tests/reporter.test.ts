import "jest-xml-matcher";
import { advanceTo, advanceBy } from "jest-date-mock";
import { Suite, Test } from "mocha";
import fs from "fs";

import RunnerMock from "./RunnerMock";
import CypressCircleCIReporter from "../src";

function formatDuration(duration: number) {
  return (duration / 1000).toFixed(4);
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, -5);
}

describe("reporter", () => {
  beforeEach(() => {
    const directory = `./test_results/cypress`;
    if (fs.existsSync(directory)) {
      fs.rmSync(directory, { recursive: true });
    }
  });

  it("creates proper xml for test run", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 200;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("test1");
    test1.duration = 1200;

    const test2 = new Test("test2");
    test2.duration = 2500;

    const test3 = new Test("test3");
    test3.duration = 3500;

    const test4 = new Test("test4");
    test4.duration = 1500;

    const test5 = new Test("test5");
    test5.duration = 1200;

    const nestedSuite = new Suite("nested");
    nestedSuite.addTest(test5);

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;

    suite.addTest(test1);
    suite.addTest(test2);
    suite.addTest(test3);
    suite.addTest(test4);
    suite.addSuite(nestedSuite);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock);

    runnerMock.start();
    runnerMock.startSuite(suite);

    runnerMock.pass(test1);
    runnerMock.fail(test2, {
      name: "TestError",
      message: "some test message",
    });
    runnerMock.fail(test3, {
      stack: "some test stack",
    });
    runnerMock.pending(test4);

    runnerMock.startSuite(nestedSuite);
    runnerMock.pass(test5);

    advanceBy(testDuration);

    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);
    const test2DurationFormatted = formatDuration(test2.duration);
    const test3DurationFormatted = formatDuration(test3.duration);
    const test4DurationFormatted = formatDuration(test4.duration);
    const test5DurationFormatted = formatDuration(test5.duration);

    const files = fs.readdirSync("./test_results/cypress");
    const actualXML = fs.readFileSync(
      `./test_results/cypress/${files[0]}`,
      "utf-8",
    );
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="5" failures="2" skipped="1">
        <testcase name="${test1.title}" file="${testFile}" time="${test1DurationFormatted}" classname="root"/>
        <testcase name="${test2.title}" file="${testFile}" time="${test2DurationFormatted}" classname="root">
          <failure message="some test message" type="TestError">
            <![CDATA[some test message]]>
          </failure>
        </testcase>
        <testcase name="${test3.title}" file="${testFile}" time="${test3DurationFormatted}" classname="root">
          <failure message="" type="">
            <![CDATA[some test stack]]>
          </failure>
        </testcase>
        <testcase name="${test4.title}" file="${testFile}" time="${test4DurationFormatted}" classname="root"/>
        <testcase name="${test5.title}" file="${testFile}" time="${test5DurationFormatted}" classname="root.nested"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("creates proper xml with project path passed", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 200;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("test1");
    test1.duration = 1200;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;

    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { project: "spec" },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);

    runnerMock.pass(test1);

    advanceBy(testDuration);

    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const files = fs.readdirSync("./test_results/cypress");
    const actualXML = fs.readFileSync(
      `./test_results/cypress/${files[0]}`,
      "utf-8",
    );
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="0" skipped="0">
        <testcase name="${test1.title}" file="spec/${testFile}" time="${test1DurationFormatted}" classname="root"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("outputs test results to stdout by default", () => {
    const test1 = new Test("test1");
    test1.duration = 1200;

    const test2 = new Test("test2");
    test2.duration = 2500;

    const test3 = new Test("test3");
    test3.duration = 1500;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);
    suite.addTest(test2);
    suite.addTest(test3);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock);

    const captured: string[] = [];
    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((s) => {
        captured.push(String(s));
        return true;
      });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.pass(test1);
    runnerMock.fail(test2, { name: "TestError", message: "some error" });
    runnerMock.pending(test3);
    runnerMock.end();

    writeSpy.mockRestore();

    const output = captured.join("");
    expect(output).toContain("root");
    expect(output).toContain("✓ test1 (1200ms)");
    expect(output).toContain("✗ test2 (2500ms)");
    expect(output).toContain("some error");
    expect(output).toContain("- test3 (pending)");
    expect(output).toContain("1 passing, 1 failing, 1 pending");
  });

  it("suppresses console output when consoleOutput is false", () => {
    const test1 = new Test("test1");
    test1.duration = 1200;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    const captured: string[] = [];
    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((s) => {
        captured.push(String(s));
        return true;
      });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.pass(test1);
    runnerMock.end();

    writeSpy.mockRestore();

    const output = captured.join("");
    expect(output).not.toContain("✓");
    expect(output).not.toContain("passing");
  });

  function readResultXML() {
    const files = fs.readdirSync("./test_results/cypress");
    return fs.readFileSync(`./test_results/cypress/${files[0]}`, "utf-8");
  }

  function createRetriedSuite() {
    const flaky = new Test("flaky");
    flaky.duration = 1200;

    const nestedSuite = new Suite("nested");
    nestedSuite.addTest(flaky);

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addSuite(nestedSuite);

    return { suite, nestedSuite, flaky };
  }

  it("records each retried attempt as a failed testcase when recordRetries is set", () => {
    const startDate = new Date();
    advanceTo(startDate);

    const { suite, nestedSuite, flaky } = createRetriedSuite();
    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { recordRetries: true, consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.startSuite(nestedSuite);
    runnerMock.beginTest(flaky);
    // Mocha passes the test and the error.
    runnerMock.retry(flaky, {
      name: "AssertionError",
      message: "first attempt",
      stack: "AssertionError: first attempt",
    });
    runnerMock.pass(flaky);
    advanceBy(200);
    runnerMock.end();

    expect(readResultXML()).toEqualXML(`
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${formatDate(startDate)}" time="${formatDuration(200)}" tests="2" failures="1" skipped="0">
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="first attempt" type="AssertionError">
            <![CDATA[AssertionError: first attempt]]>
          </failure>
        </testcase>
        <testcase name="flaky" file="path/to/file.spec.ts" time="${formatDuration(1200)}" classname="root.nested"/>
      </testsuite>`);
  });

  it("takes the suite path from the running test when a retried attempt has no parent", () => {
    const startDate = new Date();
    advanceTo(startDate);

    const { suite, nestedSuite, flaky } = createRetriedSuite();
    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      // As passed by `--reporter-options "recordRetries=true"`.
      reporterOptions: { recordRetries: "true", consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.startSuite(nestedSuite);
    runnerMock.beginTest(flaky);
    // Cypress passes a serialized attempt carrying its own error.
    for (const message of ["attempt 1", "attempt 2"]) {
      runnerMock.retry({
        title: "flaky",
        state: "failed",
        duration: 900,
        err: { name: "AssertionError", message, stack: message },
      });
    }
    runnerMock.fail(flaky, { name: "AssertionError", message: "attempt 3" });
    advanceBy(200);
    runnerMock.end();

    expect(readResultXML()).toEqualXML(`
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${formatDate(startDate)}" time="${formatDuration(200)}" tests="3" failures="3" skipped="0">
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="attempt 1" type="AssertionError"><![CDATA[attempt 1]]></failure>
        </testcase>
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="attempt 2" type="AssertionError"><![CDATA[attempt 2]]></failure>
        </testcase>
        <testcase name="flaky" file="path/to/file.spec.ts" time="${formatDuration(1200)}" classname="root.nested">
          <failure message="attempt 3" type="AssertionError"><![CDATA[attempt 3]]></failure>
        </testcase>
      </testsuite>`);
  });

  it("ignores retried attempts by default", () => {
    const startDate = new Date();
    advanceTo(startDate);

    const { suite, nestedSuite, flaky } = createRetriedSuite();
    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.startSuite(nestedSuite);
    runnerMock.beginTest(flaky);
    runnerMock.retry(flaky, { name: "AssertionError", message: "first" });
    runnerMock.pass(flaky);
    advanceBy(200);
    runnerMock.end();

    expect(readResultXML()).toEqualXML(`
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${formatDate(startDate)}" time="${formatDuration(200)}" tests="1" failures="0" skipped="0">
        <testcase name="flaky" file="path/to/file.spec.ts" time="${formatDuration(1200)}" classname="root.nested"/>
      </testsuite>`);
  });

  it("prints retried attempts to stdout", () => {
    const { suite, nestedSuite, flaky } = createRetriedSuite();
    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { recordRetries: true },
    });

    const captured: string[] = [];
    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((s) => {
        captured.push(String(s));
        return true;
      });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.startSuite(nestedSuite);
    runnerMock.beginTest(flaky);
    runnerMock.retry(flaky, { name: "AssertionError", message: "first" });
    runnerMock.pass(flaky);
    runnerMock.end();

    writeSpy.mockRestore();

    const output = captured.join("");
    expect(output).toContain("↻ nested flaky (failed, retrying)");
    expect(output).toContain("first");
    expect(output).toContain("1 passing, 0 failing, 0 pending");
  });

  it(`throws error if 'resultFileName' does not contain '[hash]'`, () => {
    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";

    const runnerMock = new RunnerMock(suite, false);

    expect(() => {
      new CypressCircleCIReporter(runnerMock, {
        reporterOptions: {
          resultFileName: "cypress",
        },
      });
    }).toThrow();
  });
});
