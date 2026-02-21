function log(level, event, data = {}) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...data
  };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

module.exports = {
  info: (event, data) => log('info', event, data),
  error: (event, data) => log('error', event, data)
};
