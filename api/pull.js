// Vercel function for /api/pull: the app's first question on opening is "is there a Baithak server
// with the group's ledger here?". On Vercel there is none (the ledger stays on the phone), and a static
// file cannot answer a POST (405, a red line in the console), so this answers it: no server.
'use strict';

module.exports = (req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ server: false, smsConfigured: false, storage: 'device' }));
};
