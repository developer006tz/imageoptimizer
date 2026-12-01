// cli/video.js — command-line version (the web app uses the same engine).
//
// For every video in data/cli/videos/input it produces, in data/cli/videos/output/<name>/:
//   <name>_1080p.webm / _720p.webm / _480p.webm   AV1 + Opus  (smallest, modern browsers)
//   <name>_1080p.mp4  / _720p.mp4  / _480p.mp4    H.264 + AAC (fallback, plays everywhere)
//   poster.jpg, metadata.json, embed.html
//
// Usage:
//   npm run cli:video             process existing videos, then watch the folder
//   npm run cli:video -- --once   process existing videos and exit

const path = require('path');
const fs = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');
const engine = require('../engine/video');

const config = {
  inputDir: process.env.INPUT_DIR || path.join(__dirname, '../data/cli/videos/input'),
  outputDir: process.env.OUTPUT_DIR || path.join(__dirname, '../data/cli/videos/output'),
  thumbnailsDir: process.env.THUMBNAILS_DIR || path.join(__dirname, '../data/cli/videos/thumbnails'),
  supportedFormats: ['.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm'],
  thumbnailTimestamps: [0.25, 0.5, 0.75],
};

const mb = bytes => bytes / (1024 * 1024);

function embedHtml(versions) {
  const lines = versions.map(v => {
    const media = v.media ? ` media="${v.media}"` : '';
    const type = v.codec === 'av1'
      ? `video/webm; codecs=&quot;av01.0.${v.av1Level}.10, opus&quot;`
      : 'video/mp4';
    return `  <source src="${v.file}" type="${type}"${media}>`;
  });
  return ['<video controls playsinline preload="metadata" poster="poster.jpg">', ...lines, '</video>', ''].join('\n');
}

async function optimizeVideo(inputPath) {
  const filename = path.basename(inputPath);
  const ext = path.extname(filename).toLowerCase();
  const name = path.basename(filename, path.extname(filename));

  if (filename.startsWith('.')) return;
  if (!config.supportedFormats.includes(ext)) {
    console.log(`Skipping unsupported file: ${filename}`);
    return;
  }

  const outDir = path.join(config.outputDir, name);
  if (existsSync(path.join(outDir, 'metadata.json'))) {
    console.log(`Already optimized, skipping: ${filename} (delete ${outDir} to redo)`);
    return;
  }

  console.log(`\n${'='.repeat(60)}\nProcessing: ${filename}\n${'='.repeat(60)}`);
  const start = Date.now();

  try {
    const info = await engine.probe(inputPath);
    const originalBytes = (await fs.stat(inputPath)).size;
    console.log(`Source: ${info.width}x${info.height}, ${info.fps.toFixed(2)}fps, ${info.videoCodec}, ` +
      `${info.duration.toFixed(1)}s, ${mb(originalBytes).toFixed(2)}MB`);
    if (info.isHdr) console.warn('WARNING: HDR source; output colors may look slightly washed out.');

    mkdirSync(outDir, { recursive: true });
    const thumbDir = path.join(config.thumbnailsDir, name);
    mkdirSync(thumbDir, { recursive: true });
    await engine.snapshot(inputPath, path.join(outDir, 'poster.jpg'), info.duration * 0.1);
    for (const [i, t] of config.thumbnailTimestamps.entries()) {
      await engine.snapshot(inputPath, path.join(thumbDir, `${name}-${i + 1}.jpg`), info.duration * t);
    }

    const versions = [];
    for (const quality of engine.availableQualities(info)) {
      for (const codec of ['av1', 'h264']) {
        const file = `${name}_${quality.name}.${engine.CODECS[codec].ext}`;
        const outputPath = path.join(outDir, file);
        const label = `${engine.CODECS[codec].label} ${quality.name}`;
        try {
          if (!existsSync(outputPath)) {
            let lastStep = -1;
            await engine.encode({
              codec, inputPath, outputPath, info, quality,
              onProgress: f => {
                const step = Math.floor(f * 10);
                if (step > lastStep) { lastStep = step; console.log(`  ${label}: ${step * 10}%`); }
              },
            });
          }
          const bytes = (await fs.stat(outputPath)).size;
          const reduction = ((1 - bytes / originalBytes) * 100).toFixed(1);
          console.log(`✓ ${label}: ${mb(bytes).toFixed(2)}MB (${reduction}% smaller)`);
          versions.push({ codec, quality: quality.name, file, sizeMB: Number(mb(bytes).toFixed(2)),
            reduction: `${reduction}%`, media: quality.media, av1Level: quality.av1Level });
        } catch (err) {
          console.error(`✗ ${label} failed: ${err.message}`);
        }
      }
    }
    if (!versions.length) throw new Error('No version could be created');

    await fs.writeFile(path.join(outDir, 'embed.html'), embedHtml(versions));
    await fs.writeFile(path.join(outDir, 'metadata.json'), JSON.stringify({
      originalName: filename,
      originalSizeMB: Number(mb(originalBytes).toFixed(2)),
      duration: info.duration, width: info.width, height: info.height,
      fps: Number(info.fps.toFixed(2)),
      processedAt: new Date().toISOString(),
      versions: versions.map(({ media, av1Level, ...v }) => v),
    }, null, 2));

    console.log(`Done in ${((Date.now() - start) / 1000).toFixed(1)}s → ${outDir}`);
  } catch (err) {
    console.error(`Error optimizing ${filename}: ${err.message}`);
  }
}

let queue = Promise.resolve();
const enqueue = file => (queue = queue.then(() => optimizeVideo(file)));

async function main() {
  for (const dir of [config.inputDir, config.outputDir, config.thumbnailsDir]) mkdirSync(dir, { recursive: true });
  console.log('Video Optimizer started');
  console.log(`AV1 (webm) + H.264 (mp4) at ${engine.QUALITIES.map(q => q.name).join(', ')}`);

  for (const file of (await fs.readdir(config.inputDir)).sort()) enqueue(path.join(config.inputDir, file));
  await queue;
  if (process.argv.includes('--once')) return;

  require('chokidar')
    .watch(config.inputDir, {
      ignored: p => path.basename(p).startsWith('.'),
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: { stabilityThreshold: 3000, pollInterval: 500 },
    })
    .on('add', file => { console.log(`New video detected: ${file}`); enqueue(file); })
    .on('error', err => console.error(`Watcher error: ${err}`));
  console.log(`\nWatching ${config.inputDir} for new videos... (Ctrl+C to stop)`);
}

main().catch(err => { console.error(err); process.exit(1); });
