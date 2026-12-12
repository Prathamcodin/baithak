// Vercel function for /api/live: a Gemini Live token for one session.
// The keys (GEMINI_API_KEY, GOOGLE_API_KEY, ...) are set in Vercel's Environment Variables, never in the app.
'use strict';
const { speechOnly, platformClient } = require('../server.js');

const speech = speechOnly({ client: platformClient });
module.exports = (req, res) => speech(req, res, 'live');
