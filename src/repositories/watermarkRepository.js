async function getWatermark(client, consumerId) {
  const result = await client.query(
    'SELECT consumer_id, last_exported_at FROM watermarks WHERE consumer_id = $1',
    [consumerId]
  );
  return result.rows[0] || null;
}

async function upsertWatermark(client, consumerId, lastExportedAt) {
  await client.query(
    `
      INSERT INTO watermarks (consumer_id, last_exported_at, updated_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (consumer_id)
      DO UPDATE SET
        last_exported_at = EXCLUDED.last_exported_at,
        updated_at = NOW()
    `,
    [consumerId, lastExportedAt]
  );
}

module.exports = {
  getWatermark,
  upsertWatermark
};
