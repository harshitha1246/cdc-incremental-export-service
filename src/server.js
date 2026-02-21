require('dotenv').config();
const app = require('./app');
const { port } = require('./config');

app.listen(port, () => {
  process.stdout.write(`${JSON.stringify({ event: 'server_started', port })}\n`);
});
