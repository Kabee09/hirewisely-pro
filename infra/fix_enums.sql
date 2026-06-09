-- Fix userrole enum: SQLAlchemy now persists lowercase values (candidate, employer, admin)
-- Safe to re-run: skips if already migrated.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'userrole' AND e.enumlabel = 'CANDIDATE'
  ) THEN
    ALTER TYPE userrole RENAME VALUE 'CANDIDATE' TO 'candidate';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'userrole' AND e.enumlabel = 'EMPLOYER'
  ) THEN
    ALTER TYPE userrole RENAME VALUE 'EMPLOYER' TO 'employer';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'userrole' AND e.enumlabel = 'ADMIN'
  ) THEN
    ALTER TYPE userrole RENAME VALUE 'ADMIN' TO 'admin';
  END IF;
END $$;
