const engine = require('../engine/image');
const chokidar = require('chokidar');
const path = require('path');
const fs = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');

const config = {
  inputDir: process.env.INPUT_DIR || path.join(__dirname, '../data/cli/images/input'),
  outputDir: process.env.OUTPUT_DIR || path.join(__dirname, '../data/cli/images/output'),
  supportedFormats: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
  maxWidth: 1900
};

function setupDirectories() {
  [config.inputDir, config.outputDir].forEach(dir => {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
      console.log(`Created directory: ${dir}`);
    }
  });
}

async function outputPathFor(inputPath) {
  const ext = path.extname(inputPath);
  const base = path.basename(inputPath, ext);
  const siblings = (await fs.readdir(path.dirname(inputPath))).filter(f =>
    path.basename(f, path.extname(f)) === base &&
    config.supportedFormats.includes(path.extname(f).toLowerCase())
  );
  const name = siblings.length > 1 ? `${base}-${ext.slice(1).toLowerCase()}` : base;
  return path.join(config.outputDir, `${name}.webp`);
}

async function optimizeImage(inputPath) {
  try {
    const filename = path.basename(inputPath);
    const extension = path.extname(filename).toLowerCase();

    if (filename.startsWith('.')) return;

    if (!config.supportedFormats.includes(extension)) {
      console.log(`Skipping unsupported format: ${filename}`);
      return;
    }

    const outputPath = await outputPathFor(inputPath);

    if (existsSync(outputPath)) {
      const [src, out] = await Promise.all([fs.stat(inputPath), fs.stat(outputPath)]);
      if (out.mtimeMs >= src.mtimeMs) {
        console.log(`Already optimized, skipping: ${filename}`);
        return;
      }
    }

    const result = await engine.encode({ format: 'webp', inputPath, outputPath, width: config.maxWidth });
    const quality = result.quality;
    const sizeKB = result.bytes / 1024;

    const originalSize = (await fs.stat(inputPath)).size / 1024;
    console.log(`Optimized: ${filename} → ${path.basename(outputPath)}`);
    console.log('\nOptimization Results:');
    console.log(`Original (${extension}): ${originalSize.toFixed(2)} KB`);
    console.log(`Optimized WebP: ${sizeKB.toFixed(2)} KB (quality ${quality})`);
    console.log('----------------------------------------');

  } catch (error) {
    console.error(`Error optimizing ${inputPath}:`, error);
  }
}

function watchFolder() {
  const watcher = chokidar.watch(config.inputDir, {
    ignored: /(^|\/)\./,
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 300 }
  });

  console.log(`Watching ${config.inputDir} for new images...`);

  watcher
    .on('add', async path => {
      console.log(`New image detected: ${path}`);
      await optimizeImage(path);
    })
    .on('error', error => console.error(`Watcher error: ${error}`));
}

async function main() {
  setupDirectories();
  
  const files = await fs.readdir(config.inputDir);
  for (const file of files) {
    const inputPath = path.join(config.inputDir, file);
    await optimizeImage(inputPath);
  }
  
  watchFolder();
}

main().catch(console.error);