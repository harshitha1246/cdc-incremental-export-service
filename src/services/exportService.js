const { v4: uuidv4 } = require('uuid');
const { outputDir } = require('../config');
const logger = require('../logger');
const { getClient } = require('../db');
const { getUsersForExport, getMaxUpdatedAt } = require('../repositories/userRepository');
const { getWatermark, upsertWatermark } = require('../repositories/watermarkRepository');
const { writeCsv } = require('./csvWriter');

const jobStore = new Map();

function normalizeConsumerId(consumerId) {
  return consumerId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildFilename(exportType, consumerId) {
  return `${exportType}_${normalizeConsumerId(consumerId)}_${Date.now()}.csv`;
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDeltaOperation(user) {
  if (user.is_deleted) {
    return 'DELETE';
  }

  if (new Date(user.created_at).getTime() === new Date(user.updated_at).getTime()) {
    return 'INSERT';
  }

  return 'UPDATE';
}

async function executeExport(job) {
  const startedAt = Date.now();
  let client;

  try {
    client = await getClient();
    jobStore.set(job.jobId, { ...job, status: 'running' });
    logger.info('export_job_started', {
      jobId: job.jobId,
      consumerId: job.consumerId,
      exportType: job.exportType
    });

    const watermarkRecord = await getWatermark(client, job.consumerId);
    const lastWatermark = watermarkRecord ? watermarkRecord.last_exported_at : null;

    const includeDeleted = job.exportType === 'delta';
    const updatedAfter = job.exportType === 'full' ? null : lastWatermark;

    const rows = await getUsersForExport(client, { includeDeleted, updatedAfter });

    const csvRows = rows.map((row) => {
      const baseRow = {
        id: row.id,
        name: row.name,
        email: row.email,
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
        is_deleted: row.is_deleted
      };

      if (job.exportType === 'delta') {
        return {
          operation: toDeltaOperation(row),
          ...baseRow
        };
      }

      return baseRow;
    });

    const headers =
      job.exportType === 'delta'
        ? ['operation', 'id', 'name', 'email', 'created_at', 'updated_at', 'is_deleted']
        : ['id', 'name', 'email', 'created_at', 'updated_at', 'is_deleted'];

    await writeCsv({
      outputDir,
      filename: job.outputFilename,
      headers,
      rows: csvRows
    });

    const maxUpdatedAt = await getMaxUpdatedAt(client, { includeDeleted, updatedAfter });

    if (maxUpdatedAt) {
      await client.query('BEGIN');
      await upsertWatermark(client, job.consumerId, maxUpdatedAt);
      await client.query('COMMIT');
    }

    const durationMs = Date.now() - startedAt;
    jobStore.set(job.jobId, { ...job, status: 'completed', rowsExported: rows.length });

    logger.info('export_job_completed', {
      jobId: job.jobId,
      rowsExported: rows.length,
      durationMs
    });
  } catch (error) {
    if (client) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    jobStore.set(job.jobId, { ...job, status: 'failed', error: error.message });
    logger.error('export_job_failed', {
      jobId: job.jobId,
      error: error.message
    });
  } finally {
    if (client) {
      client.release();
    }
  }
}

function startExport({ exportType, consumerId }) {
  const jobId = uuidv4();
  const outputFilename = buildFilename(exportType, consumerId);

  const job = {
    jobId,
    consumerId,
    exportType,
    outputFilename,
    status: 'started'
  };

  jobStore.set(jobId, job);
  setImmediate(() => {
    executeExport(job);
  });

  return {
    jobId,
    status: 'started',
    exportType,
    outputFilename
  };
}

module.exports = {
  startExport,
  jobStore,
  _private: {
    executeExport,
    toDeltaOperation,
    buildFilename,
    normalizeConsumerId
  }
};
