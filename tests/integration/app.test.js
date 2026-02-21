process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/mydatabase';

jest.mock('../../src/services/exportService', () => ({
  startExport: jest.fn(() => ({
    jobId: 'job-123',
    status: 'started',
    exportType: 'full',
    outputFilename: 'full_consumer-1_123.csv'
  }))
}));

jest.mock('../../src/db', () => ({
  getClient: jest.fn()
}));

const request = require('supertest');
const { startExport } = require('../../src/services/exportService');
const { getClient } = require('../../src/db');
const app = require('../../src/app');

describe('API integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('GET /health returns service status', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(new Date(response.body.timestamp).toString()).not.toBe('Invalid Date');
  });

  test('POST /exports/full requires consumer header', async () => {
    const response = await request(app).post('/exports/full');
    expect(response.status).toBe(400);
  });

  test('POST /exports/full returns accepted job payload', async () => {
    const response = await request(app).post('/exports/full').set('X-Consumer-ID', 'consumer-1');
    expect(response.status).toBe(202);
    expect(response.body.status).toBe('started');
    expect(startExport).toHaveBeenCalledWith({ exportType: 'full', consumerId: 'consumer-1' });
  });

  test('GET /exports/watermark returns 404 for missing watermark', async () => {
    const client = {
      query: jest.fn().mockResolvedValue({ rows: [] }),
      release: jest.fn()
    };
    getClient.mockResolvedValue(client);

    const response = await request(app).get('/exports/watermark').set('X-Consumer-ID', 'new-consumer');

    expect(response.status).toBe(404);
    expect(client.release).toHaveBeenCalled();
  });

  test('GET /exports/watermark returns current watermark', async () => {
    const date = new Date('2026-02-01T10:00:00.000Z');
    const client = {
      query: jest.fn().mockResolvedValue({ rows: [{ consumer_id: 'consumer-1', last_exported_at: date }] }),
      release: jest.fn()
    };
    getClient.mockResolvedValue(client);

    const response = await request(app).get('/exports/watermark').set('X-Consumer-ID', 'consumer-1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      consumerId: 'consumer-1',
      lastExportedAt: date.toISOString()
    });
  });

  test('GET /exports/watermark returns 500 when db client acquisition fails', async () => {
    getClient.mockRejectedValue(new Error('db unavailable'));

    const response = await request(app).get('/exports/watermark').set('X-Consumer-ID', 'consumer-1');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
  });
});
