// server/config.js — all runtime settings, overridable with environment variables.
const path = require('path');

const ROOT = path.join(__dirname, '..');
const isProd = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data', 'app'));

const bool = (value, fallback) => (value === undefined ? fallback : ['1', 'true', 'yes'].includes(value.toLowerCase()));

module.exports = {
  isProd,
  root: ROOT,
  port: Number(process.env.PORT) || 4317,
  // Local: only reachable from this machine. Production: listen on all interfaces.
  host: process.env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),

  dataDir,
  dbPath: path.join(dataDir, 'app.db'),
  mediaDir: path.join(dataDir, 'media'),
  tmpDir: path.join(dataDir, 'tmp'),
  webDist: path.join(ROOT, 'web', 'dist'),

  // "Open in Finder" only makes sense when the server runs on your own machine.
  allowReveal: bool(process.env.ALLOW_REVEAL, !isProd),
  // Optional protection for when the tool is deployed online (HTTP basic auth).
  // Unset = no login at all.
  password: process.env.APP_PASSWORD || null,

  maxUploadBytes: (Number(process.env.MAX_UPLOAD_MB) || 20480) * 1024 * 1024,
  // Encoders already use every CPU core, so one video at a time is fastest overall.
  concurrency: {
    video: Number(process.env.VIDEO_CONCURRENCY) || 1,
    image: Number(process.env.IMAGE_CONCURRENCY) || 2,
  },

  extensions: {
    video: ['.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm'],
    image: ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff', '.gif'],
  },
};
