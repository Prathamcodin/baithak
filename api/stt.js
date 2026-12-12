// Vercel function for /api/stt: speech to text through Sarvam, Google Chirp 3 or Wispr Flow.
// The keys (SARVAM_API_KEY, WISPR_API_KEY) are set in Vercel's Environment Variables, never in the app.
'use strict';
const { speechOnly, platformClient } = require('../server.js');

const speech = speechOnly({ client: platformClient });
module.exports = (req, res) => speech(req, res, 'stt');
