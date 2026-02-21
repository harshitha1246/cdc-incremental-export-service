const path = require('path');

module.exports = {
  port: Number(process.env.PORT || 8080),
  databaseUrl: process.env.DATABASE_URL,
  outputDir: process.env.OUTPUT_DIR || path.join(process.cwd(), 'output')
};
