import { Migration } from 'better-sqlite3';

export const up = (db: Migration) => {
  // Add duration, keyframe_mode, and cost_estimate to shots table
  db.exec(`
    ALTER TABLE shots 
    ADD COLUMN IF NOT EXISTS duration INTEGER DEFAULT 12,
    ADD COLUMN IF NOT EXISTS keyframe_mode TEXT DEFAULT '3-keyframe',
    ADD COLUMN IF NOT EXISTS cost_estimate REAL
  `);
};

export const down = (db: Migration) => {
  // Remove the added columns from shots table
  db.exec(`
    ALTER TABLE shots 
    DROP COLUMN IF EXISTS duration,
    DROP COLUMN IF EXISTS keyframe_mode,
    DROP COLUMN IF EXISTS cost_estimate
  `);
};