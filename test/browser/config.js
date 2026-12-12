// Shared by the browser-test server and the tests. The PIN is a made-up value for the local test server only.
// BROWSER_TEST_PORT moves all four ports, so two runs at once (two checkouts, CI jobs) never share a server.
const base = Number(process.env.BROWSER_TEST_PORT) || 3210;
module.exports = {
  PORTS: { app: base, pin: base + 1, wispr: base + 8, control: base + 9 },
  TEST_PIN: 'browser-test-pin',
};
