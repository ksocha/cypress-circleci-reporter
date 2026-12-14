/// <reference types="cypress" />

describe("results", () => {
  it("passes", () => {});

  it.skip("is skipped", () => {});

  it("fails with &nbsp; & <markup>", () => {
    throw new Error("boom ]]> &nbsp; & <b>");
  });

  it("fails with colours", () => {
    throw new Error("\u001B[31mred\u001B[39m");
  });

  describe("hook", () => {
    beforeEach(() => {
      throw new Error("hook failed");
    });

    it("never runs", () => {});
  });
});
