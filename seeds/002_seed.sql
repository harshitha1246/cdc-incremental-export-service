DO $$
DECLARE
  existing_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM users;

  IF existing_count = 0 THEN
    INSERT INTO users (name, email, created_at, updated_at, is_deleted)
    SELECT
      'User ' || gs AS name,
      'user' || gs || '@example.com' AS email,
      created_ts,
      LEAST(created_ts + ((random() * 20) * INTERVAL '1 day'), NOW()) AS updated_at,
      (random() < 0.02) AS is_deleted
    FROM (
      SELECT
        gs,
        NOW() - ((random() * 30) * INTERVAL '1 day') AS created_ts
      FROM generate_series(1, 120000) AS gs
    ) data;
  END IF;
END $$;
