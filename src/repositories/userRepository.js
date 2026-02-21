async function getMaxUpdatedAt(client, options) {
  const { includeDeleted, updatedAfter } = options;
  const conditions = [];
  const params = [];

  if (!includeDeleted) {
    conditions.push('is_deleted = FALSE');
  }

  if (updatedAfter) {
    params.push(updatedAfter);
    conditions.push(`updated_at > $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const query = `SELECT MAX(updated_at) AS max_updated_at FROM users ${whereClause}`;
  const result = await client.query(query, params);
  return result.rows[0].max_updated_at || null;
}

async function getUsersForExport(client, options) {
  const { includeDeleted, updatedAfter } = options;
  const conditions = [];
  const params = [];

  if (!includeDeleted) {
    conditions.push('is_deleted = FALSE');
  }

  if (updatedAfter) {
    params.push(updatedAfter);
    conditions.push(`updated_at > $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await client.query(
    `
      SELECT id, name, email, created_at, updated_at, is_deleted
      FROM users
      ${whereClause}
      ORDER BY updated_at ASC, id ASC
    `,
    params
  );

  return result.rows;
}

module.exports = {
  getMaxUpdatedAt,
  getUsersForExport
};
