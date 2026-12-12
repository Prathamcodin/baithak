// Vercel function for /api/tts: a reply read aloud in Sarvam's or Google's Chirp 3 HD voice.
// The keys (SARVAM_API_KEY, WISPR_API_KEY) are set in Vercel's Environment Variables, never in the app.
'use strict';
const { speechOnly, platformClient } = require('../server.js');

const speech = speechOnly({ client: platformClient });
module.exports = (req, res) => speech(req, res, 'tts');
