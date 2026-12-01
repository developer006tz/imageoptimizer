// cli/image.js — command-line version (the web app uses the same engine).
const engine = require('../engine/image');
const chokidar = require('chokidar');
const path = require('path');
const fs = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');

// Configuration
const config = {
  inputDir: process.env.INPUT_DIR || path.join(__dirname, '../data/cli/images/input'),
  outputDir: process.env.OUTPUT_DIR || path.join(__dirname, '../data/cli/images/output'),
  supportedFormats: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
  // Max width; quality starts at 78 and steps down (min 60) until the file is
  // under 350KB. Those settings live in engine/image.js (shared with the web app).
  maxWidth: 1900
};

// Ensure directories exist
function setupDirectories() {
  [config.inputDir, config.outputDir].forEach(dir => {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
      console.log(`Created directory: ${dir}`);
    }
  });
}

// Output name for a source file. If several sources share the same base name
// (logo.png + logo.jpg), add the extension so they don't overwrite each other.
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

// Optimize a single image
async function optimizeImage(inputPath) {
  try {
    const filename = path.basename(inputPath);
    const extension = path.extname(filename).toLowerCase();

    if (filename.startsWith('.')) return; // .DS_Store etc.

    // Skip if not a supported image format
    if (!config.supportedFormats.includes(extension)) {
      console.log(`Skipping unsupported format: ${filename}`);
      return;
    }

    const outputPath = await outputPathFor(inputPath);

    // Already optimized and the original hasn't changed since: skip.
    if (existsSync(outputPath)) {
      const [src, out] = await Promise.all([fs.stat(inputPath), fs.stat(outputPath)]);
      if (out.mtimeMs >= src.mtimeMs) {
        console.log(`Already optimized, skipping: ${filename}`);
        return;
      }
    }

    // Encode with EXIF rotation applied, resized to maxWidth (never upscaled),
    // stepping quality down until under the size cap. Written once at the end.
    const result = await engine.encode({ format: 'webp', inputPath, outputPath, width: config.maxWidth });
    const quality = result.quality;
    const sizeKB = result.bytes / 1024;

    const originalSize = (await fs.stat(inputPath)).size / 1024; // KB
    console.log(`Optimized: ${filename} → ${path.basename(outputPath)}`);
    console.log('\nOptimization Results:');
    console.log(`Original (${extension}): ${originalSize.toFixed(2)} KB`);
    console.log(`Optimized WebP: ${sizeKB.toFixed(2)} KB (quality ${quality})`);
    console.log('----------------------------------------');

  } catch (error) {
    console.error(`Error optimizing ${inputPath}:`, error);
  }
}

// Watch for new images
function watchFolder() {
  const watcher = chokidar.watch(config.inputDir, {
    ignored: /(^|\/)\./,
    persistent: true,
    ignoreInitial: true,
    // Wait until a file has finished copying before reading it.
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

// Main function
async function main() {
  setupDirectories();
  
  // Process any existing images
  const files = await fs.readdir(config.inputDir);
  for (const file of files) {
    const inputPath = path.join(config.inputDir, file);
    await optimizeImage(inputPath);
  }
  
  // Start watching for new images
  watchFolder();
}

// Start the application
main().catch(console.error);