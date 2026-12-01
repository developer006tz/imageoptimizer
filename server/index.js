// server/index.js — HTTP API + file serving + live events.
//
//   GET    /api/config                    presets, limits, which features are on
//   GET    /api/stats                     storage + queue totals
//   GET    /api/events                    live updates (Server-Sent Events)
//   GET    /api/media?kind=video|image    everything, newest first, with versions
//   GET    /api/media/:id
//   POST   /api/media                     upload (multipart: request JSON, then file)
//   POST   /api/media/:id/generate        { presets: [...], formats: [...] }
//   POST   /api/media/:id/reveal          { variantId? }  open in Finder (local only)
//   DELETE /api/media/:id                 original + all versions, from disk
//   POST   /api/media/delete              { ids: [...] }  bulk delete
//   POST   /api/variants/:id/retry
//   DELETE /api/variants/:id              cancels if running, deletes the file
//   GET    /files/:mediaId/:name[?download=1]   streams with range support

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');

const config = require('./config');
const { stmts } = require('./db');
const events = require('./events');
const storage = require('./storage');
const queue = require('./queue');
const media = require('./media');
const videoEngine = require('../engine/video');
const imageEngine = require('../engine/image');

fs.mkdirSync(config.mediaDir, { recursive: true });
fs.rmSync(config.tmpDir, { recursive: true, force: true }); // leftovers of interrupted uploads
fs.mkdirSync(config.tmpDir, { recursive: true });

const app = express();
app.disable('x-powered-by');

// --- Optional password (only when APP_PASSWORD is set) ----------------------
if (config.password) {
  const expected = Buffer.from(config.password);
  app.use((req, res, next) => {
    const header = req.headers.authorization || '';
    const given = header.startsWith('Basic ')
      ? Buffer.from(Buffer.from(header.slice(6), 'base64').toString().split(':').slice(1).join(':'))
      : Buffer.alloc(0);
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Media Optimizer"').status(401).send('Password required');
  });
}

app.use(express.json({ limit: '1mb' }));

// --- API ---------------------------------------------------------------------
const api = express.Router();

api.get('/config', (req, res) => {
  res.json({
    allowReveal: config.allowReveal,
    // Absolute storage path is only shown when running locally.
    mediaDir: config.allowReveal ? config.mediaDir : null,
    maxUploadBytes: config.maxUploadBytes,
    extensions: config.extensions,
    video: {
      presets: videoEngine.QUALITIES.map(q => ({ name: q.name, height: q.height })),
      formats: ['av1', 'h264'].map(f => ({ name: f, ...storage.FORMATS[f] })),
    },
    image: {
      presets: imageEngine.WIDTHS.map(w => ({ name: w.name, width: w.width })),
      formats: ['webp', 'avif'].map(f => ({ name: f, ...storage.FORMATS[f] })),
    },
  });
});

api.get('/stats', (req, res) => res.json(media.stats()));
api.get('/events', (req, res) => events.subscribe(req, res));

api.get('/media', (req, res) => {
  const kind = ['video', 'image'].includes(req.query.kind) ? req.query.kind : null;
  res.json(media.list(kind));
});
api.get('/media/:id', (req, res) => res.json(media.full(req.params.id)));

const upload = multer({
  storage: multer.diskStorage({
    destination: config.tmpDir,
    filename: (req, file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
});

api.post('/media', upload.single('file'), async (req, res) => {
  if (!req.file) throw new media.HttpError(400, 'No file received');
  let request = null;
  try {
    request = req.body.request ? JSON.parse(req.body.request) : null;
  } catch {
    request = null;
  }
  const item = await media.createFromUpload({
    tmpPath: req.file.path,
    // The client sends the name as a UTF-8 field; multipart file names may be mis-decoded.
    originalName: req.body.name || req.file.originalname,
    sizeBytes: req.file.size,
    request,
  });
  res.status(201).json(item);
});

api.post('/media/delete', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  res.json({ deleted: await media.deleteMany(ids) });
});

api.post('/media/:id/generate', (req, res) => {
  res.status(202).json(media.generate(req.params.id, req.body));
});

api.post('/media/:id/reveal', async (req, res) => {
  await media.reveal({ mediaId: req.params.id, variantId: req.body?.variantId });
  res.status(204).end();
});

api.delete('/media/:id', async (req, res) => {
  await media.deleteMedia(req.params.id);
  res.status(204).end();
});

api.post('/variants/:id/retry', (req, res) => res.json(media.retryVariant(req.params.id)));

api.delete('/variants/:id', async (req, res) => {
  await media.deleteVariant(req.params.id);
  res.status(204).end();
});

app.use('/api', api);

// --- Files -------------------------------------------------------------------
// Only names known to the database are served (no path traversal possible).
app.get('/files/:mediaId/:name', (req, res) => {
  const m = stmts.getMedia.get(req.params.mediaId);
  if (!m) return res.status(404).end();
  const name = req.params.name;
  let filePath;
  let downloadName;

  if (name === 'original') {
    filePath = storage.originalPath(m);
    downloadName = m.name;
  } else if (name === storage.previewFile(m)) {
    filePath = storage.previewPath(m);
    downloadName = `${m.slug}_${name}`;
  } else {
    const v = stmts.variantsForMedia.all(m.id).find(x => x.file_name === name && x.status === 'done');
    if (!v) return res.status(404).end();
    filePath = storage.variantPath(m, v);
    downloadName = v.file_name;
  }

  if (req.query.download) return res.download(filePath, downloadName);
  res.sendFile(filePath, { headers: { 'Cache-Control': 'no-cache' } }, err => {
    if (err && !res.headersSent) res.status(err.status || 404).end();
  });
});

// --- Web UI (production build) ------------------------------------------------
if (fs.existsSync(config.webDist)) {
  app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/|files\/).*/, (req, res) => res.sendFile(path.join(config.webDist, 'index.html')));
}

// --- Errors ------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (req.file?.path) fs.rm(req.file.path, { force: true }, () => {});
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';
  if (err.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    message = `File is larger than the ${Math.round(config.maxUploadBytes / 1024 ** 3)} GB limit`;
  }
  if (status >= 500) console.error(err);
  res.status(status).json({ error: message });
});

// --- Start -------------------------------------------------------------------
(async () => {
  await queue.recover();
  app.listen(config.port, config.host, () => {
    console.log(`Media Optimizer running at http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`);
    console.log(`Data folder: ${config.dataDir}`);
    if (config.password) console.log('Password protection: ON');
    queue.kick();
  });
})();
