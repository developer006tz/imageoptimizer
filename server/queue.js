// server/queue.js — runs queued variants in the background.
//
// Flow:  variant row 'queued'  ──kick()──▶  'processing' (+ progress events)
//                                             ├─ success ──▶ 'done'
//                                             ├─ error   ──▶ 'failed' (can be retried)
//                                             └─ cancel  ──▶ row already deleted by caller
//
// The database is the source of truth: if the server stops mid-encode, the job
// is put back to 'queued' on the next start (see recover()).

const fs = require('fs').promises;
const config = require('./config');
const { stmts } = require('./db');
const events = require('./events');
const storage = require('./storage');
const serialize = require('./serialize');
const videoEngine = require('../engine/video');
const imageEngine = require('../engine/image');

const running = new Map(); // variantId -> { controller, kind }
const PROGRESS_EMIT_MS = 250;
const PROGRESS_SAVE_MS = 2000;

function runningCount(kind) {
  let n = 0;
  for (const job of running.values()) if (job.kind === kind) n += 1;
  return n;
}

function kick() {
  for (const kind of ['video', 'image']) {
    while (runningCount(kind) < config.concurrency[kind]) {
      const next = stmts.nextQueued.get(kind);
      if (!next) break;
      // Claim atomically; if another tick already took it, try the next one.
      if (stmts.markProcessing.run(Date.now(), next.id).changes === 0) continue;
      start(next.id, kind);
    }
  }
}

function emitVariant(id) {
  const row = stmts.getVariant.get(id);
  if (row) events.emit('variant.upsert', { variant: serialize.variant(row) });
}

async function start(variantId, kind) {
  const controller = new AbortController();
  running.set(variantId, { controller, kind });
  emitVariant(variantId);

  const v = stmts.getVariant.get(variantId);
  const m = stmts.getMedia.get(v.media_id);
  const inputPath = storage.originalPath(m);
  const outputPath = storage.variantPath(m, v);

  let lastEmit = 0;
  let lastSave = 0;
  const onProgress = fraction => {
    const now = Date.now();
    if (now - lastEmit >= PROGRESS_EMIT_MS) {
      lastEmit = now;
      events.emit('variant.progress', { id: variantId, mediaId: m.id, progress: fraction });
    }
    if (now - lastSave >= PROGRESS_SAVE_MS) {
      lastSave = now;
      stmts.setProgress.run(fraction, variantId);
    }
  };

  try {
    let width;
    let height;
    if (m.kind === 'video') {
      const info = { ...JSON.parse(m.info), width: m.width, height: m.height, fps: m.fps, duration: m.duration };
      const quality = videoEngine.findQuality(info, v.preset);
      if (!quality) throw new Error(`${v.preset} is not available for this video`);
      await videoEngine.encode({ codec: v.format, inputPath, outputPath, info, quality, onProgress, signal: controller.signal });
      ({ width, height } = videoEngine.outputSize(info, quality));
    } else {
      const target = imageEngine.findWidth({ width: m.width }, v.preset);
      if (!target) throw new Error(`${v.preset} is not available for this image`);
      const result = await imageEngine.encode({
        format: v.format, inputPath, outputPath, width: target.width, onProgress, signal: controller.signal,
      });
      ({ width, height } = result);
    }

    // Deleted while finishing? Then the file must not stay behind.
    if (controller.signal.aborted || !stmts.getVariant.get(variantId)) {
      await fs.unlink(outputPath).catch(() => {});
      return;
    }
    const { size } = await fs.stat(outputPath);
    stmts.markDone.run({ id: variantId, size_bytes: size, width, height, finished_at: Date.now() });
    emitVariant(variantId);
    events.emit('stats.changed');
  } catch (err) {
    if (err.name === 'AbortError' || controller.signal.aborted) {
      await fs.unlink(outputPath).catch(() => {});
    } else if (stmts.getVariant.get(variantId)) {
      console.error(`[queue] ${m.name} ${v.preset} ${v.format} failed: ${err.message}`);
      stmts.markFailed.run(err.message.slice(0, 1000), Date.now(), variantId);
      emitVariant(variantId);
    }
  } finally {
    running.delete(variantId);
    kick();
  }
}

// Stops a running job (if any). The caller deletes the row.
function cancel(variantId) {
  running.get(variantId)?.controller.abort();
}

function isRunning(variantId) {
  return running.has(variantId);
}

// On startup: anything that was mid-encode when the server stopped goes back to
// the queue; finished versions whose file vanished are marked failed.
async function recover() {
  for (const v of stmts.allVariants.all()) {
    const m = stmts.getMedia.get(v.media_id);
    const file = storage.variantPath(m, v);
    if (v.status === 'processing') {
      await fs.unlink(`${file}.part`).catch(() => {});
      stmts.requeue.run(v.created_at, v.id);
    } else if (v.status === 'done') {
      try {
        await fs.access(file);
      } catch {
        stmts.markFailed.run('File missing on disk (deleted outside the app). Retry to regenerate.', Date.now(), v.id);
      }
    }
  }
}

function status() {
  return { running: [...running.keys()] };
}

module.exports = { kick, cancel, isRunning, recover, status };
