import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs the built reporter in real Cypress, on specs that fail on purpose.
// What must be right is the report, not the result of the Cypress run.

const EXPECTED_FAILURES = 3;

const cypressVersion = spawnSync(
  "cypress",
  ["version", "--component", "package"],
  { encoding: "utf-8" },
).stdout.trim();

// Older versions don't tell reporters about retried attempts.
function reportsRetries(version: string) {
  const [major, minor] = version.split(".").map(Number);
  return major > 12 || (major === 12 && minor >= 3);
}

// Times and stack frames differ between runs.
function normalize(xml: string) {
  return xml
    .replace(/timestamp="\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d"/g, 'timestamp="*"')
    .replace(/time="\d+\.\d{4}"/g, 'time="*"')
    .replace(/\n +at [^\n<]+/g, "");
}

describe(`report from Cypress ${cypressVersion}`, () => {
  let resultsDir: string;
  let reports: string[];

  beforeAll(() => {
    resultsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cypress-circleci-"));

    const { status, error, stdout, stderr } = spawnSync(
      "cypress",
      [
        "run",
        "--project",
        path.join(import.meta.dirname, "project"),
        "--reporter",
        path.join(import.meta.dirname, "../dist/index.cjs"),
        "--reporter-options",
        `resultsDir=${resultsDir},recordRetries=true`,
      ],
      { encoding: "utf-8" },
    );

    // Cypress exits with the number of failed tests.
    if (status !== EXPECTED_FAILURES) {
      throw new Error(
        `Expected ${EXPECTED_FAILURES} failed tests, but Cypress exited with ${status}\n${error ?? ""}\n${stdout}\n${stderr}`,
      );
    }

    reports = fs
      .readdirSync(resultsDir)
      .map((file) =>
        normalize(fs.readFileSync(path.join(resultsDir, file), "utf-8")),
      );
  });

  afterAll(() => {
    fs.rmSync(resultsDir, { recursive: true, force: true });
  });

  function getReport(spec: string) {
    return reports.find((report) => report.includes(`file="specs/${spec}"`));
  }

  it("writes one report for each spec", () => {
    expect(reports).toHaveLength(3);
  });

  it("records passed, skipped and failed tests", () => {
    expect(getReport("1-results.cy.js")).toMatchInlineSnapshot(`
      "<?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="*" time="*" tests="5" failures="3" skipped="1">
        <testcase name="passes" file="specs/1-results.cy.js" time="*" classname="results"/>
        <testcase name="is skipped" file="specs/1-results.cy.js" time="*" classname="results">
          <skipped/>
        </testcase>
        <testcase name="fails with &amp;nbsp; &amp; &lt;markup&gt;" file="specs/1-results.cy.js" time="*" classname="results">
          <failure message="boom ]]&gt; &amp;nbsp; &amp; &lt;b&gt;" type="Error">Error: boom ]]&gt; &amp;nbsp; &amp; &lt;b&gt;</failure>
        </testcase>
        <testcase name="fails with colours" file="specs/1-results.cy.js" time="*" classname="results">
          <failure message="red" type="Error">Error: red</failure>
        </testcase>
        <testcase name="&quot;before each&quot; hook for &quot;never runs&quot;" file="specs/1-results.cy.js" time="*" classname="results.hook">
          <failure message="hook failed

      Because this error occurred during a \`before each\` hook we are skipping the remaining tests in the current suite: \`hook\`" type="Error">Error: hook failed

      Because this error occurred during a \`before each\` hook we are skipping the remaining tests in the current suite: \`hook\`</failure>
        </testcase>
      </testsuite>"
    `);
  });

  it.skipIf(!reportsRetries(cypressVersion))("records retried attempts", () => {
    expect(getReport("2-retries.cy.js")).toMatchInlineSnapshot(`
      "<?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="*" time="*" tests="2" failures="1" skipped="0">
        <testcase name="passes on retry" file="specs/2-retries.cy.js" time="*" classname="">
          <failure message="first attempt" type="Error">Error: first attempt</failure>
        </testcase>
        <testcase name="passes on retry" file="specs/2-retries.cy.js" time="*" classname=""/>
      </testsuite>"
    `);
  });

  it("records specs that run after one with failures", () => {
    expect(getReport("3-after-failures.cy.js")).toMatchInlineSnapshot(`
      "<?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="cypress" timestamp="*" time="*" tests="1" failures="0" skipped="0">
        <testcase name="still runs" file="specs/3-after-failures.cy.js" time="*" classname=""/>
      </testsuite>"
    `);
  });
});
