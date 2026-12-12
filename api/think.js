// Vercel function for /api/think: Gemini rewrites a sentence the parser could not read.
// The keys (GEMINI_API_KEY, GOOGLE_API_KEY, ...) are set in Vercel's Environment Variables, never in the app.
'use strict';
const { speechOnly, platformClient } = require('../server.js');

const speech = speechOnly({ client: platformClient });
module.exports = (req, res) => speech(req, res, 'think');
