import { Migration } from 'better-sqlc';

export const up = (db: Migration) => {
  // Add episode_duration and total_cost to projects table
  db.exec(`
    ALTER TABLE projects 
    ADD COLUMN IF NOT EXISTS episode_duration INTEGER DEFAULT 300,
    ADD COLUMN IF NOT EXISTS total_cost REAL
  `);
};

export const down = (db: Migration) => {
  // Remove the added columns from projects table
  db.exec(`
    ALTER TABLE projects 
    DROP COLUMN IF EXISTS episode_duration,
    DROP COLUMN IF EXISTS total_cost
  `);
};