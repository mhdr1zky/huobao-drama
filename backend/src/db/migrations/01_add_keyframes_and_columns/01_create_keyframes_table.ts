import { Migration } from 'better-sqlite3';

export const up = (db: Migration) => {
  // Create keyframes table with all required columns
  db.exec(`
    CREATE TABLE IF NOT EXISTS keyframes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shot_id INTEGER NOT NULL,
      position TEXT NOT NULL CHECK (position IN ('start', 'middle', 'end')),
      image_path TEXT,
      prompt TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (shot_id) REFERENCES shots(id) ON DELETE CASCADE
    )
  `);
};

export const down = (db: Migration) => {
  // Drop keyframes table if it exists
  db.exec(`DROP TABLE IF EXISTS keyframes`);
};