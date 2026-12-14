/// <reference types="cypress" />

it("passes on retry", { retries: 1 }, () => {
  if (Cypress.currentRetry === 0) {
    throw new Error("first attempt");
  }
});
