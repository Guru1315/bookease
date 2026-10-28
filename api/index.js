// Vercel entry point: exports the Express app as a serverless function.
// vercel.json rewrites every request that is not a static file in public/ to this function.
module.exports = require("../src/server");
