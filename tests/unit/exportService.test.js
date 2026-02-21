process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/mydatabase';

jest.mock('../../src/db', () => ({
  getClient: jest.fn()
}));

jest.mock('../../src/services/csvWriter', () => ({
  writeCsv: jest.fn()
}));

jest.mock('../../src/logger', () => ({
  info: jest.fn(),
  error: jest.fn()
}));

const { getClient } = require('../../src/db');
const { writeCsv } = require('../../src/services/csvWriter');
const exportService = require('../../src/services/exportService');

const { _private } = exportService;

describe('exportService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    exportService.jobStore.clear();
  });

  test('derives delta operation correctly', () => {
    expect(_private.toDeltaOperation({ is_deleted: true, created_at: new Date(), updated_at: new Date() })).toBe('DELETE');
    const now = new Date();
    expect(_private.toDeltaOperation({ is_deleted: false, created_at: now, updated_at: now })).toBe('INSERT');
    expect(_private.toDeltaOperation({ is_deleted: false, created_at: now, updated_at: new Date(now.getTime() + 1000) })).toBe('UPDATE');
  });

  test('completes export and updates watermark when rows exist', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows: [{ consumer_id: 'c1', last_exported_at: new Date('2026-01-01T00:00:00.000Z') }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            name: 'User 1',
            email: 'user1@example.com',
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: new Date('2026-01-02T00:00:00.000Z'),
            is_deleted: false
          }
        ]
      })
      .mockResolvedValueOnce({ rows: [{ max_updated_at: new Date('2026-01-02T00:00:00.000Z') }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    getClient.mockResolvedValue({ query, release: jest.fn() });
    writeCsv.mockResolvedValue('/tmp/file.csv');

    const job = {
      jobId: 'job-1',
      consumerId: 'c1',
      exportType: 'incremental',
      outputFilename: 'file.csv'
    };

    await _private.executeExport(job);

    expect(writeCsv).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('BEGIN');
    expect(query).toHaveBeenCalledWith('COMMIT');
    expect(exportService.jobStore.get('job-1').status).toBe('completed');
  });

  test('marks failed and keeps watermark unchanged on error', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error('db failure'))
      .mockResolvedValueOnce({ rows: [] });

    getClient.mockResolvedValue({ query, release: jest.fn() });

    const job = {
      jobId: 'job-2',
      consumerId: 'c2',
      exportType: 'full',
      outputFilename: 'file.csv'
    };

    await _private.executeExport(job);

    expect(exportService.jobStore.get('job-2').status).toBe('failed');
    expect(query).toHaveBeenCalledWith('ROLLBACK');
  });
});
