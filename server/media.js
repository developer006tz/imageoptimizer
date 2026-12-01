// server/media.js — everything you can do to media: add, analyze, generate,
// retry, delete, reveal on disk, storage stats.
//
// Upload flow:
//   file lands in tmp ─▶ moved to its own folder ─▶ row 'analyzing' (event)
//     ─▶ probe + poster/thumbnail ─▶ 'ready' (event) ─▶ requested versions queued (events)
//     ─▶ queue encodes them one by one (progress events) ─▶ 'done'

const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { spawn } = require('child_process');

const config = require('./config');
const { db, stmts } = require('./db');
const events = require('./events');
const storage = require('./storage');
const serialize = require('./serialize');
const queue = require('./queue');
const videoEngine = require('../engine/video');
const imageEngine = require('../engine/image');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getOr404(id) {
  const m = stmts.getMedia.get(id);
  if (!m) throw new HttpError(404, 'Media not found');
  return m;
}

function full(id) {
  return serialize.media(getOr404(id));
}

function list(kind) {
  const rows = kind ? stmts.listMediaByKind.all(kind) : stmts.listMedia.all();
  // One query for all variants instead of one per media.
  const byMedia = new Map();
  for (const v of stmts.allVariants.all()) {
    if (!byMedia.has(v.media_id)) byMedia.set(v.media_id, []);
    byMedia.get(v.media_id).push(v);
  }
  return rows.map(m => serialize.media(m, byMedia.get(m.id) || []));
}

function emitMedia(id) {
  const m = stmts.getMedia.get(id);
  if (m) events.emit('media.upsert', { media: serialize.media(m) });
}

// --- Add -------------------------------------------------------------------

async function createFromUpload({ tmpPath, originalName, sizeBytes, request }) {
  const ext = path.extname(originalName).toLowerCase();
  const kind = storage.kindForExtension(ext);
  if (!kind) {
    await fsp.unlink(tmpPath).catch(() => {});
    throw new HttpError(415, `Unsupported file type "${ext || originalName}"`);
  }

  const id = crypto.randomUUID();
  const slug = storage.slugify(path.basename(originalName, path.extname(originalName)));
  const row = {
    id, kind, name: originalName, slug, ext,
    dir: path.join(`${kind}s`, `${slug}-${id.slice(0, 8)}`),
    size_bytes: sizeBytes,
    created_at: Date.now(),
  };

  await fsp.mkdir(storage.mediaFolder(row), { recursive: true });
  await fsp.rename(tmpPath, storage.originalPath(row));
  stmts.insertMedia.run(row);
  emitMedia(id);
  events.emit('stats.changed');

  await analyze(id);
  if (request && stmts.getMedia.get(id).status === 'ready') {
    generate(id, request, { quiet: true });
  }
  return full(id);
}

async function analyze(id) {
  const m = getOr404(id);
  const input = storage.originalPath(m);
  try {
    if (m.kind === 'video') {
      const info = await videoEngine.probe(input);
      await videoEngine.snapshot(input, storage.previewPath(m), info.duration * 0.1, 960);
      stmts.updateMediaInfo.run({
        id, width: info.width, height: info.height, duration: info.duration, fps: info.fps,
        info: JSON.stringify({
          videoCodec: info.videoCodec, audioCodec: info.audioCodec, hasAudio: info.hasAudio,
          isHdr: info.isHdr, bitrate: info.bitrate,
        }),
        status: 'ready', error: null,
      });
    } else {
      const info = await imageEngine.probe(input);
      await imageEngine.thumbnail(input, storage.previewPath(m));
      stmts.updateMediaInfo.run({
        id, width: info.width, height: info.height, duration: null, fps: null,
        info: JSON.stringify({ format: info.format, hasAlpha: info.hasAlpha, animated: info.animated }),
        status: 'ready', error: null,
      });
    }
  } catch (err) {
    stmts.updateMediaInfo.run({
      id, width: null, height: null, duration: null, fps: null, info: '{}',
      status: 'error', error: `Could not read this file: ${err.message}`.slice(0, 1000),
    });
  }
  emitMedia(id);
}

// --- Generate --------------------------------------------------------------

// request = { presets: ['1080p', '720p'], formats: ['av1', 'h264'] }
// Creates every preset × format combination that doesn't exist yet; failed ones
// are retried. Presets the file can't produce (upscaling) are rejected.
function generate(id, request, { quiet = false } = {}) {
  const m = getOr404(id);
  if (m.status !== 'ready') throw new HttpError(409, 'This file is not ready yet');
  const opts = serialize.options(m);
  let presets = [...new Set(request?.presets || [])];
  const formats = [...new Set(request?.formats || [])];

  // Upload-time choices apply to many files at once: keep the sizes this file
  // can produce (a 720p video can't make 1080p). If none fit (a tiny source),
  // make one version at the largest size it supports.
  if (quiet) {
    const fitting = presets.filter(p => opts.presets.includes(p));
    presets = fitting.length || !presets.length ? fitting : opts.presets.slice(0, 1);
  }

  const badPreset = presets.find(p => !opts.presets.includes(p));
  const badFormat = formats.find(f => !opts.formats.includes(f));
  if (badPreset || badFormat) {
    if (quiet) return [];
    throw new HttpError(400, `Not available for this file: ${badPreset || badFormat}`);
  }
  if (!presets.length || !formats.length) {
    if (quiet) return [];
    throw new HttpError(400, 'Choose at least one size and one format');
  }

  const touched = [];
  const now = Date.now();
  db.transaction(() => {
    // Order: largest preset first, inside it formats in the order given.
    const ordered = opts.presets.filter(p => presets.includes(p));
    let tick = 0;
    for (const preset of ordered) {
      for (const format of opts.formats.filter(f => formats.includes(f))) {
        const existing = stmts.findVariant.get(id, preset, format);
        if (existing?.status === 'failed') {
          stmts.requeue.run(now + tick++, existing.id);
          touched.push(existing.id);
        } else if (!existing) {
          const variantId = crypto.randomUUID();
          stmts.insertVariant.run({
            id: variantId, media_id: id, preset, format,
            file_name: storage.variantFileName(m, preset, format),
            created_at: now + tick++,
          });
          touched.push(variantId);
        }
      }
    }
  })();

  for (const variantId of touched) {
    events.emit('variant.upsert', { variant: serialize.variant(stmts.getVariant.get(variantId)) });
  }
  queue.kick();
  return touched.map(vid => serialize.variant(stmts.getVariant.get(vid)));
}

function retryVariant(variantId) {
  const v = stmts.getVariant.get(variantId);
  if (!v) throw new HttpError(404, 'Version not found');
  if (v.status !== 'failed') throw new HttpError(409, 'Only failed versions can be retried');
  stmts.requeue.run(Date.now(), variantId);
  events.emit('variant.upsert', { variant: serialize.variant(stmts.getVariant.get(variantId)) });
  queue.kick();
  return serialize.variant(stmts.getVariant.get(variantId));
}

// --- Delete ----------------------------------------------------------------
// Deleting always removes the files from disk, not just the database row.

async function deleteVariant(variantId) {
  const v = stmts.getVariant.get(variantId);
  if (!v) throw new HttpError(404, 'Version not found');
  const m = stmts.getMedia.get(v.media_id);
  stmts.deleteVariant.run(variantId);
  queue.cancel(variantId);
  const file = storage.variantPath(m, v);
  await fsp.rm(file, { force: true });
  await fsp.rm(`${file}.part`, { force: true });
  events.emit('variant.delete', { id: variantId, mediaId: m.id });
  events.emit('stats.changed');
}

async function deleteMedia(id) {
  const m = getOr404(id);
  const variants = stmts.variantsForMedia.all(id);
  stmts.deleteMedia.run(id); // variants go with it (ON DELETE CASCADE)
  for (const v of variants) queue.cancel(v.id);
  await fsp.rm(storage.mediaFolder(m), { recursive: true, force: true });
  events.emit('media.delete', { id });
  events.emit('stats.changed');
}

async function deleteMany(ids) {
  let deleted = 0;
  for (const id of ids) {
    if (!stmts.getMedia.get(id)) continue;
    await deleteMedia(id);
    deleted += 1;
  }
  return deleted;
}

// --- Reveal in Finder / Explorer (local only) -------------------------------

async function reveal({ mediaId, variantId }) {
  if (!config.allowReveal) throw new HttpError(403, 'Opening folders is disabled on this server');
  const m = getOr404(mediaId);
  let target = storage.originalPath(m);
  if (variantId) {
    const v = stmts.getVariant.get(variantId);
    if (!v || v.media_id !== mediaId) throw new HttpError(404, 'Version not found');
    if (v.status === 'done') target = storage.variantPath(m, v);
  }
  if (!fs.existsSync(target)) target = storage.mediaFolder(m);

  const [cmd, args] = {
    darwin: ['open', ['-R', target]],
    win32: ['explorer', [`/select,${target}`]],
  }[process.platform] || ['xdg-open', [path.dirname(target)]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

// --- Stats -----------------------------------------------------------------

function stats() {
  const originals = db.prepare(`
    SELECT kind, COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes FROM media GROUP BY kind`).all();
  const versions = db.prepare(`
    SELECT m.kind, v.status, COUNT(*) AS count, COALESCE(SUM(v.size_bytes), 0) AS bytes
    FROM variants v JOIN media m ON m.id = v.media_id GROUP BY m.kind, v.status`).all();

  const out = {
    video: { count: 0, originalBytes: 0, versionBytes: 0, versions: 0 },
    image: { count: 0, originalBytes: 0, versionBytes: 0, versions: 0 },
    queue: { queued: 0, processing: 0, failed: 0 },
    disk: null,
  };
  for (const o of originals) Object.assign(out[o.kind], { count: o.count, originalBytes: o.bytes });
  for (const v of versions) {
    if (v.status === 'done') {
      out[v.kind].versionBytes += v.bytes;
      out[v.kind].versions += v.count;
    } else {
      out.queue[v.status] += v.count;
    }
  }
  try {
    const s = fs.statfsSync(config.dataDir);
    out.disk = { freeBytes: s.bavail * s.bsize, totalBytes: s.blocks * s.bsize };
  } catch {
    // statfs unsupported: leave disk info out
  }
  return out;
}

module.exports = {
  HttpError,
  list,
  full,
  createFromUpload,
  generate,
  retryVariant,
  deleteVariant,
  deleteMedia,
  deleteMany,
  reveal,
  stats,
};
