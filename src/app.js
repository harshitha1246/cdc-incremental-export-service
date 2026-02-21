const express = require('express');
const { getClient } = require('./db');
const { startExport } = require('./services/exportService');

const app = express();
app.use(express.json());

function getConsumerId(req, res) {
  const consumerId = req.header('X-Consumer-ID');
  if (!consumerId) {
    res.status(400).json({ error: 'X-Consumer-ID header is required' });
    return null;
  }
  return consumerId;
}

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/exports/full', (req, res) => {
  const consumerId = getConsumerId(req, res);
  if (!consumerId) {
    return;
  }
  const result = startExport({ exportType: 'full', consumerId });
  res.status(202).json(result);
});

app.post('/exports/incremental', (req, res) => {
  const consumerId = getConsumerId(req, res);
  if (!consumerId) {
    return;
  }
  const result = startExport({ exportType: 'incremental', consumerId });
  res.status(202).json(result);
});

app.post('/exports/delta', (req, res) => {
  const consumerId = getConsumerId(req, res);
  if (!consumerId) {
    return;
  }
  const result = startExport({ exportType: 'delta', consumerId });
  res.status(202).json(result);
});

app.get('/exports/watermark', async (req, res) => {
  const consumerId = getConsumerId(req, res);
  if (!consumerId) {
    return;
  }

  let client;
  try {
    client = await getClient();
    const result = await client.query(
      'SELECT consumer_id, last_exported_at FROM watermarks WHERE consumer_id = $1',
      [consumerId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Watermark not found for consumer' });
      return;
    }

    res.status(200).json({
      consumerId: result.rows[0].consumer_id,
      lastExportedAt: result.rows[0].last_exported_at.toISOString()
    });
  } catch (_error) {
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    if (client) {
      client.release();
    }
  }
});

app.use((err, _req, res, _next) => {
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
