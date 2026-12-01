// server/serialize.js — the JSON shape the browser sees.
const videoEngine = require('../engine/video');
const imageEngine = require('../engine/image');
const { stmts } = require('./db');
const storage = require('./storage');

const fileUrl = (mediaId, name) => `/files/${mediaId}/${encodeURIComponent(name)}`;

function variant(v) {
  return {
    id: v.id,
    mediaId: v.media_id,
    preset: v.preset,
    format: v.format,
    fileName: v.file_name,
    status: v.status,
    progress: v.progress,
    sizeBytes: v.size_bytes,
    width: v.width,
    height: v.height,
    error: v.error,
    createdAt: v.created_at,
    startedAt: v.started_at,
    finishedAt: v.finished_at,
    url: v.status === 'done' ? fileUrl(v.media_id, v.file_name) : null,
  };
}

// Presets this particular file can produce (never upscale).
function options(m) {
  if (m.status !== 'ready') return { presets: [], formats: [] };
  if (m.kind === 'video') {
    return {
      presets: videoEngine.availableQualities({ width: m.width, height: m.height }).map(q => q.name),
      formats: ['av1', 'h264'],
    };
  }
  return {
    presets: imageEngine.availableWidths({ width: m.width }).map(w => w.name),
    formats: ['webp', 'avif'],
  };
}

function media(m, variants = stmts.variantsForMedia.all(m.id)) {
  return {
    id: m.id,
    kind: m.kind,
    name: m.name,
    ext: m.ext,
    folder: m.dir,
    sizeBytes: m.size_bytes,
    width: m.width,
    height: m.height,
    duration: m.duration,
    fps: m.fps,
    info: JSON.parse(m.info || '{}'),
    status: m.status,
    error: m.error,
    createdAt: m.created_at,
    originalUrl: fileUrl(m.id, 'original'),
    previewUrl: m.status === 'ready' ? fileUrl(m.id, storage.previewFile(m)) : null,
    options: options(m),
    variants: variants.map(variant),
  };
}

module.exports = { media, variant, options };
