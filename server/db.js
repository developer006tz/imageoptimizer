// server/db.js — SQLite storage for media items and their generated versions.
//
// media     one row per uploaded file (the original)
// variants  one row per generated version (e.g. 720p AV1, 960w WebP).
//           Lifecycle: queued → processing → done | failed. Canceling = deleting the row.

const fs = require('fs');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS media (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('video', 'image')),
    name        TEXT NOT NULL,             -- original file name as uploaded
    slug        TEXT NOT NULL,             -- safe base name used for output files
    ext         TEXT NOT NULL,
    dir         TEXT NOT NULL,             -- folder inside mediaDir
    size_bytes  INTEGER NOT NULL,
    width       INTEGER,
    height      INTEGER,
    duration    REAL,
    fps         REAL,
    info        TEXT NOT NULL DEFAULT '{}', -- JSON: codecs, HDR, alpha...
    status      TEXT NOT NULL DEFAULT 'analyzing' CHECK (status IN ('analyzing', 'ready', 'error')),
    error       TEXT,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS variants (
    id          TEXT PRIMARY KEY,
    media_id    TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    preset      TEXT NOT NULL,             -- '1080p' | '720p' | '960w' ...
    format      TEXT NOT NULL,             -- 'av1' | 'h264' | 'webp' | 'avif'
    file_name   TEXT NOT NULL,
    status      TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'done', 'failed')),
    progress    REAL NOT NULL DEFAULT 0,
    size_bytes  INTEGER,
    width       INTEGER,
    height      INTEGER,
    error       TEXT,
    created_at  INTEGER NOT NULL,
    started_at  INTEGER,
    finished_at INTEGER,
    UNIQUE (media_id, preset, format)
  );

  CREATE INDEX IF NOT EXISTS idx_variants_queue ON variants (status, created_at);
  CREATE INDEX IF NOT EXISTS idx_variants_media ON variants (media_id);
  CREATE INDEX IF NOT EXISTS idx_media_created ON media (created_at DESC);
`);

const stmts = {
  insertMedia: db.prepare(`
    INSERT INTO media (id, kind, name, slug, ext, dir, size_bytes, status, created_at)
    VALUES (@id, @kind, @name, @slug, @ext, @dir, @size_bytes, 'analyzing', @created_at)`),
  updateMediaInfo: db.prepare(`
    UPDATE media SET width = @width, height = @height, duration = @duration, fps = @fps,
      info = @info, status = @status, error = @error WHERE id = @id`),
  getMedia: db.prepare('SELECT * FROM media WHERE id = ?'),
  listMedia: db.prepare('SELECT * FROM media ORDER BY created_at DESC'),
  listMediaByKind: db.prepare('SELECT * FROM media WHERE kind = ? ORDER BY created_at DESC'),
  deleteMedia: db.prepare('DELETE FROM media WHERE id = ?'),

  insertVariant: db.prepare(`
    INSERT INTO variants (id, media_id, preset, format, file_name, status, created_at)
    VALUES (@id, @media_id, @preset, @format, @file_name, 'queued', @created_at)`),
  getVariant: db.prepare('SELECT * FROM variants WHERE id = ?'),
  findVariant: db.prepare('SELECT * FROM variants WHERE media_id = ? AND preset = ? AND format = ?'),
  variantsForMedia: db.prepare('SELECT * FROM variants WHERE media_id = ? ORDER BY created_at, rowid'),
  allVariants: db.prepare('SELECT * FROM variants ORDER BY created_at, rowid'),
  nextQueued: db.prepare(`
    SELECT v.* FROM variants v JOIN media m ON m.id = v.media_id
    WHERE v.status = 'queued' AND m.kind = ? AND m.status = 'ready'
    ORDER BY v.created_at, v.rowid LIMIT 1`),
  markProcessing: db.prepare(`
    UPDATE variants SET status = 'processing', progress = 0, started_at = ?, error = NULL
    WHERE id = ? AND status = 'queued'`),
  setProgress: db.prepare('UPDATE variants SET progress = ? WHERE id = ?'),
  markDone: db.prepare(`
    UPDATE variants SET status = 'done', progress = 1, size_bytes = @size_bytes,
      width = @width, height = @height, finished_at = @finished_at, error = NULL WHERE id = @id`),
  markFailed: db.prepare(`
    UPDATE variants SET status = 'failed', error = ?, finished_at = ? WHERE id = ?`),
  requeue: db.prepare(`
    UPDATE variants SET status = 'queued', progress = 0, error = NULL, size_bytes = NULL,
      started_at = NULL, finished_at = NULL, created_at = ? WHERE id = ?`),
  deleteVariant: db.prepare('DELETE FROM variants WHERE id = ?'),
};

module.exports = { db, stmts };
