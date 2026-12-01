// server/storage.js — where files live on disk and how they are named.
//
// data/app/media/
//   videos/<slug>-<id8>/original.mov
//                       poster.jpg
//                       <slug>_1080p.webm   <slug>_1080p.mp4 ...
//   images/<slug>-<id8>/original.jpg
//                       thumb.webp
//                       <slug>_1600w.webp   <slug>_1600w.avif ...
//
// Folder names are human-readable so "Open in Finder" lands somewhere obvious.

const path = require('path');
const config = require('./config');

const FORMATS = {
  av1: { kind: 'video', ext: 'webm', mime: 'video/webm', label: 'AV1' },
  h264: { kind: 'video', ext: 'mp4', mime: 'video/mp4', label: 'H.264' },
  webp: { kind: 'image', ext: 'webp', mime: 'image/webp', label: 'WebP' },
  avif: { kind: 'image', ext: 'avif', mime: 'image/avif', label: 'AVIF' },
};

function kindForExtension(ext) {
  const e = ext.toLowerCase();
  if (config.extensions.video.includes(e)) return 'video';
  if (config.extensions.image.includes(e)) return 'image';
  return null;
}

function slugify(name) {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return slug || 'file';
}

const mediaFolder = m => path.join(config.mediaDir, m.dir);
const originalPath = m => path.join(mediaFolder(m), `original${m.ext}`);
const previewFile = m => (m.kind === 'video' ? 'poster.jpg' : 'thumb.webp');
const previewPath = m => path.join(mediaFolder(m), previewFile(m));
const variantFileName = (m, preset, format) => `${m.slug}_${preset}.${FORMATS[format].ext}`;
const variantPath = (m, v) => path.join(mediaFolder(m), v.file_name);

module.exports = {
  FORMATS,
  kindForExtension,
  slugify,
  mediaFolder,
  originalPath,
  previewFile,
  previewPath,
  variantFileName,
  variantPath,
};
