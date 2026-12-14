import "jest-xml-matcher";
import { advanceTo, advanceBy } from "jest-date-mock";
import { Suite, Test } from "mocha";
import fs from "node:fs";

import RunnerMock from "./RunnerMock";
import CypressCircleCIReporter from "../src";

function formatDuration(duration: number) {
  return (duration / 1000).toFixed(4);
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, -5);
}

function readOutputXML(dir = "./test_results/cypress"): string {
  const files = fs.readdirSync(dir);
  return fs.readFileSync(`${dir}/${files[0]}`, "utf-8");
}

describe("reporter", () => {
  beforeEach(() => {
    const directory = `./test_results/cypress`;
    if (fs.existsSync(directory)) {
      fs.rmSync(directory, { recursive: true });
    }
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

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="5" failures="2" skipped="1">
        <testcase name="${test1.title}" file="${testFile}" time="${test1DurationFormatted}" classname="root"/>
        <testcase name="${test2.title}" file="${testFile}" time="${test2DurationFormatted}" classname="root">
          <failure message="some test message" type="TestError">some test message</failure>
        </testcase>
        <testcase name="${test3.title}" file="${testFile}" time="${test3DurationFormatted}" classname="root">
          <failure message="" type="">some test stack</failure>
        </testcase>
        <testcase name="${test4.title}" file="${testFile}" time="${test4DurationFormatted}" classname="root">
          <skipped/>
        </testcase>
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

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="0" skipped="0">
        <testcase name="${test1.title}" file="spec/${testFile}" time="${test1DurationFormatted}" classname="root"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("writes xml to a custom resultsDir", () => {
    const customDir = "./test_results/custom-dir";

    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("test1");
    test1.duration = 500;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { resultsDir: customDir, consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.pass(test1);

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const actualXML = readOutputXML(customDir);
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="0" skipped="0">
        <testcase name="test1" file="${testFile}" time="${test1DurationFormatted}" classname="root"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);

    fs.rmSync(customDir, { recursive: true });
  });

  it("records measured wall time for a failed test without a duration", () => {
    advanceTo(new Date());

    const test1 = new Test("times out");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);

    // time spent before the test begins must not be counted
    advanceBy(5000);
    runnerMock.startTest(test1);
    advanceBy(64000);
    runnerMock.fail(test1, { name: "CypressError", message: "timed out" });
    runnerMock.end();

    expect(readOutputXML()).toContain(
      `name="times out" file="path/to/file.spec.ts" time="${formatDuration(64000)}"`,
    );
  });

  it("prints the same measured time to stdout for a test without a duration", () => {
    advanceTo(new Date());

    const test1 = new Test("times out");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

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
    runnerMock.startTest(test1);
    advanceBy(64000);
    runnerMock.fail(test1, { name: "CypressError", message: "timed out" });
    runnerMock.end();

    writeSpy.mockRestore();

    expect(captured.join("")).toContain("✗ times out (64000ms)");
    expect(readOutputXML()).toContain(`time="${formatDuration(64000)}"`);
  });

  it("measures from the previous test's end when there are no test-begin events", () => {
    advanceTo(new Date());

    const test1 = new Test("first timeout");
    const test2 = new Test("second timeout");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);
    suite.addTest(test2);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    advanceBy(30000);
    runnerMock.fail(test1, { name: "CypressError", message: "timeout 1" });
    advanceBy(45000);
    runnerMock.fail(test2, { name: "CypressError", message: "timeout 2" });
    runnerMock.end();

    const actualXML = readOutputXML();
    expect(actualXML).toContain(
      `name="first timeout" file="path/to/file.spec.ts" time="${formatDuration(30000)}"`,
    );
    expect(actualXML).toContain(
      `name="second timeout" file="path/to/file.spec.ts" time="${formatDuration(45000)}"`,
    );
  });

  it("records zero time for a skipped test without a duration", () => {
    advanceTo(new Date());

    const test1 = new Test("skipped");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    advanceBy(2000);
    runnerMock.pending(test1);
    runnerMock.end();

    expect(readOutputXML()).toContain(
      `name="skipped" file="path/to/file.spec.ts" time="${formatDuration(0)}"`,
    );
  });

  it("produces dotted classname for deeply nested suites", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("deep-test");
    test1.duration = 500;

    const grandchildSuite = new Suite("grandchild");
    const childSuite = new Suite("child");
    const rootSuite = new Suite("root");
    rootSuite.root = true;
    rootSuite.file = testFile;

    grandchildSuite.addTest(test1);
    childSuite.addSuite(grandchildSuite);
    rootSuite.addSuite(childSuite);

    const runnerMock = new RunnerMock(rootSuite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(rootSuite);
    runnerMock.startSuite(childSuite);
    runnerMock.startSuite(grandchildSuite);
    runnerMock.pass(test1);

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="0" skipped="0">
        <testcase name="deep-test" file="${testFile}" time="${test1DurationFormatted}" classname="root.child.grandchild"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("strips ANSI escape codes from test titles in xml", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("\u001B[32mgreen test\u001B[0m");
    test1.duration = 500;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.pass(test1);

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="0" skipped="0">
        <testcase name="green test" file="${testFile}" time="${test1DurationFormatted}" classname="root"/>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("falls back to err.inspect() for failure message when err.message is absent", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("test1");
    test1.duration = 500;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.fail(test1, {
      inspect: () => "inspected error",
    });

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="1" skipped="0">
        <testcase name="test1" file="${testFile}" time="${test1DurationFormatted}" classname="root">
          <failure message="inspected error" type="">inspected error</failure>
        </testcase>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("strips invalid XML characters from test and suite titles", () => {
    const test1 = new Test("rejects \u0000 in \uFFFEinput 😀");

    const suite = new Suite("ro\u0007ot");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.pass(test1);
    runnerMock.end();

    const actualXML = readOutputXML();
    expect(actualXML).toContain('name="rejects  in input 😀"');
    expect(actualXML).toContain('classname="root"');
  });

  it("keeps emoji and other valid characters in failure messages", () => {
    const test1 = new Test("test1");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    const message = "expected '😀' to equal '😢' \uC008 \uFDFA";

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.fail(test1, {
      name: "AssertionError",
      message: `${message}\uD83D`,
      stack: `stack: ${message}\uDE00`,
    });
    runnerMock.end();

    const actualXML = readOutputXML();
    expect(actualXML).toContain(`message="${message}"`);
    expect(actualXML).toContain(`>stack: ${message}</failure>`);
  });

  function reportFailure(err: unknown) {
    const test1 = new Test("test1");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.fail(test1, err);
    runnerMock.end();

    return readOutputXML();
  }

  it("escapes markup, entities and CDATA terminators in failure messages", () => {
    const text = "boom ]]> <b>&amp; &nbsp; a & b";
    const escaped = "boom ]]&gt; &lt;b&gt;&amp;amp; &amp;nbsp; a &amp; b";

    const actualXML = reportFailure({
      name: "Error",
      message: text,
      stack: `stack: ${text}`,
    });

    expect(actualXML).toContain(`message="${escaped}"`);
    expect(actualXML).toContain(`>stack: ${escaped}</failure>`);
  });

  it("strips ANSI escape codes from failure messages", () => {
    const actualXML = reportFailure({
      name: "Error",
      message: "\u001B[31mred\u001B[39m message",
      stack: "\u001B[31mred\u001B[39m stack",
    });

    expect(actualXML).toContain('message="red message"');
    expect(actualXML).toContain(">red stack</failure>");
  });

  it("strips invalid XML characters from failure messages", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;
    const testFile = "path/to/file.spec.ts";

    const test1 = new Test("test1");
    test1.duration = 500;

    const suite = new Suite("root");
    suite.root = true;
    suite.file = testFile;
    suite.addTest(test1);

    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.fail(test1, {
      name: "BadError",
      message: "error\u0000with\u0007invalid",
      stack: "stack\u0000with\u0007invalid",
    });

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="1" failures="1" skipped="0">
        <testcase name="test1" file="${testFile}" time="${test1DurationFormatted}" classname="root">
          <failure message="errorwithinvalid" type="BadError">stackwithinvalid</failure>
        </testcase>
      </testsuite>`;

    expect(actualXML).toEqualXML(expectedXML);
  });

  it("assigns the correct file attribute when tests span multiple suites", () => {
    const startDate = new Date();
    const startDateISO = formatDate(startDate);
    advanceTo(startDate);

    const testDuration = 100;

    const test1 = new Test("test1");
    test1.duration = 500;
    const test2 = new Test("test2");
    test2.duration = 300;

    const rootSuite = new Suite("root");
    rootSuite.root = true;
    rootSuite.file = "path/to/file1.spec.ts";
    rootSuite.addTest(test1);

    const secondSuite = new Suite("second");
    secondSuite.file = "path/to/file2.spec.ts";
    secondSuite.addTest(test2);

    const runnerMock = new RunnerMock(rootSuite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(rootSuite);
    runnerMock.pass(test1);
    runnerMock.startSuite(secondSuite);
    runnerMock.pass(test2);

    advanceBy(testDuration);
    runnerMock.end();

    const testRunDurationFormatted = formatDuration(testDuration);
    const test1DurationFormatted = formatDuration(test1.duration);
    const test2DurationFormatted = formatDuration(test2.duration);

    const actualXML = readOutputXML();
    const expectedXML = `
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${startDateISO}" time="${testRunDurationFormatted}" tests="2" failures="0" skipped="0">
        <testcase name="test1" file="path/to/file1.spec.ts" time="${test1DurationFormatted}" classname="root"/>
        <testcase name="test2" file="path/to/file2.spec.ts" time="${test2DurationFormatted}" classname="second"/>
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

  it("counts passing tests correctly when skipped tests emit no test-end event", () => {
    const test1 = new Test("test1");
    test1.duration = 1200;
    const test2 = new Test("test2");

    const suite = new Suite("root");
    suite.root = true;
    suite.file = "path/to/file.spec.ts";
    suite.addTest(test1);
    suite.addTest(test2);

    const runnerMock = new RunnerMock(suite, false);
    // Cypress doesn't include skipped tests in the total test count
    runnerMock.pending = (test) => {
      runnerMock.emit("pending", test);
    };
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
    runnerMock.pending(test2);
    runnerMock.end();

    writeSpy.mockRestore();

    expect(captured.join("")).toContain("1 passing, 0 failing, 1 pending");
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
    runnerMock.startTest(flaky);
    // Mocha passes the test and the error.
    runnerMock.retry(flaky, {
      name: "AssertionError",
      message: "first attempt",
      stack: "AssertionError: first attempt",
    });
    runnerMock.pass(flaky);
    advanceBy(200);
    runnerMock.end();

    expect(readOutputXML()).toEqualXML(`
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${formatDate(startDate)}" time="${formatDuration(200)}" tests="2" failures="1" skipped="0">
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="first attempt" type="AssertionError">AssertionError: first attempt</failure>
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
    runnerMock.startTest(flaky);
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

    expect(readOutputXML()).toEqualXML(`
      <?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="${formatDate(startDate)}" time="${formatDuration(200)}" tests="3" failures="3" skipped="0">
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="attempt 1" type="AssertionError">attempt 1</failure>
        </testcase>
        <testcase name="flaky" file="path/to/file.spec.ts" time="0.0000" classname="root.nested">
          <failure message="attempt 2" type="AssertionError">attempt 2</failure>
        </testcase>
        <testcase name="flaky" file="path/to/file.spec.ts" time="${formatDuration(1200)}" classname="root.nested">
          <failure message="attempt 3" type="AssertionError">attempt 3</failure>
        </testcase>
      </testsuite>`);
  });

  it("does not record a retried attempt that passed", () => {
    const { suite, nestedSuite, flaky } = createRetriedSuite();
    const runnerMock = new RunnerMock(suite, false);
    new CypressCircleCIReporter(runnerMock, {
      reporterOptions: { recordRetries: true, consoleOutput: false },
    });

    runnerMock.start();
    runnerMock.startSuite(suite);
    runnerMock.startSuite(nestedSuite);
    runnerMock.startTest(flaky);
    runnerMock.retry({
      title: "flaky",
      state: "failed",
      err: { name: "AssertionError", message: "attempt 1" },
    });
    // Cypress's experimental retries can require more than one passing attempt.
    runnerMock.retry({ title: "flaky", state: "passed" });
    runnerMock.pass(flaky);
    runnerMock.end();

    const actualXML = readOutputXML();
    expect(actualXML).toContain('tests="2" failures="1" skipped="0"');
    expect(actualXML.match(/<testcase /g)).toHaveLength(2);
    expect(actualXML.match(/<failure /g)).toHaveLength(1);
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
    runnerMock.startTest(flaky);
    runnerMock.retry(flaky, { name: "AssertionError", message: "first" });
    runnerMock.pass(flaky);
    advanceBy(200);
    runnerMock.end();

    expect(readOutputXML()).toEqualXML(`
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
    runnerMock.startTest(flaky);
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
