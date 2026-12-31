// Vercel handles the listening socket. Reuse the local HTTP server and
// its Socket.IO upgrade listener without starting a second process.
module.exports = require('../server');
