// Vercel function for /api/config: which speech engines have a key here (the ledger stays on the phone).
// The keys (SARVAM_API_KEY, WISPR_API_KEY) are set in Vercel's Environment Variables, never in the app.
'use strict';
const { speechOnly, platformClient } = require('../server.js');

const speech = speechOnly({ client: platformClient });
module.exports = (req, res) => speech(req, res, 'config');
