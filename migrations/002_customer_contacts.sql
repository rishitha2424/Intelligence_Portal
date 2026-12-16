-- Customer Contacts migration for Intelligence Portal
-- Moves Customer Contacts from browser localStorage to shared PostgreSQL storage.
-- Follows the exact schema-selection convention of 001_auth_tables.sql (unqualified
-- identifiers so PostgreSQL's active search_path selects the target schema, i.e. "intel").
-- Safe to run multiple times (idempotent).

CREATE TABLE IF NOT EXISTS customer_contacts (
  id UUID PRIMARY KEY,
  operator_key TEXT NOT NULL,
  team TEXT NOT NULL CHECK (team IN ('Roaming', 'Signaling', 'Network Security', 'Customer Intelligence')),
  contact_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  decision_authority TEXT NULL CHECK (decision_authority IN ('Yes', 'No') OR decision_authority IS NULL),
  created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Set gen_random_uuid() default when supported by Postgres (built-in on PG 13+)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'gen_random_uuid') THEN
    ALTER TABLE customer_contacts ALTER COLUMN id SET DEFAULT gen_random_uuid();
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS customer_contacts_operator_key_idx
  ON customer_contacts (operator_key);

CREATE UNIQUE INDEX IF NOT EXISTS customer_contacts_op_team_email_uq
  ON customer_contacts (operator_key, team, LOWER(email));
