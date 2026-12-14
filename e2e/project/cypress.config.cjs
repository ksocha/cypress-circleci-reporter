// Used only by ../report.test.ts. Some specs fail on purpose.
module.exports = {
  e2e: {
    specPattern: "specs/**/*.cy.js",
    supportFile: false,
    video: false,
    screenshotOnRunFailure: false,
  },
};
