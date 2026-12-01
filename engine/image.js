const sharp = require('sharp');
const fs = require('fs').promises;

const WIDTHS = [
  { name: '1900w', width: 1900 },
  { name: '1600w', width: 1600 },
  { name: '960w', width: 960 },
  { name: '480w', width: 480 },
];

const FORMATS = {
  webp: { name: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp' },
  avif: { name: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif' },
};

const SETTINGS = {
  webp: { quality: 78, minQuality: 60, step: 5 },
  avif: { quality: 58, minQuality: 44, step: 4 },
  maxSizeKBAt1900: 350,
  minSizeKB: 30,
};

async function probe(inputPath) {
  const meta = await sharp(inputPath).metadata();
  const rotated = meta.orientation >= 5 && meta.orientation <= 8;
  return {
    width: rotated ? meta.height : meta.width,
    height: rotated ? meta.width : meta.height,
    format: meta.format,
    hasAlpha: Boolean(meta.hasAlpha),
    animated: (meta.pages || 1) > 1,
  };
}

function availableWidths(info) {
  const fitting = WIDTHS.filter(w => w.width <= info.width);
  if (fitting.length) return fitting;
  return [{ name: `${info.width}w`, width: info.width }];
}

function findWidth(info, name) {
  return availableWidths(info).find(w => w.name === name) || null;
}

function sizeCapKB(width) {
  const scaled = SETTINGS.maxSizeKBAt1900 * Math.pow(width / 1900, 2);
  return Math.max(SETTINGS.minSizeKB, Math.round(scaled));
}

function pipeline(inputPath, width) {
  return sharp(inputPath)
    .rotate()
    .resize({ width, withoutEnlargement: true });
}

async function encode({ format, inputPath, outputPath, width, signal, onProgress }) {
  const s = SETTINGS[format];
  if (!s) throw new Error(`Unknown format: ${format}`);
  const cap = sizeCapKB(width);
  let quality = s.quality;
  let buffer;
  let attempt = 0;
  while (true) {
    if (signal?.aborted) throw Object.assign(new Error('Canceled'), { name: 'AbortError' });
    const img = pipeline(inputPath, width);
    buffer = format === 'webp'
      ? await img.webp({ quality, effort: 6, smartSubsample: true }).toBuffer()
      : await img.avif({ quality, effort: 4, chromaSubsampling: '4:2:0' }).toBuffer();
    attempt += 1;
    onProgress?.(Math.min(0.95, attempt * 0.25));
    if (buffer.length / 1024 <= cap || quality <= s.minQuality) break;
    quality = Math.max(s.minQuality, quality - s.step);
  }
  if (signal?.aborted) throw Object.assign(new Error('Canceled'), { name: 'AbortError' });
  await fs.writeFile(outputPath, buffer);
  const meta = await sharp(buffer).metadata();
  return { quality, width: meta.width, height: meta.height, bytes: buffer.length };
}

async function thumbnail(inputPath, outputPath, width = 640) {
  await pipeline(inputPath, width).webp({ quality: 70 }).toFile(outputPath);
}

module.exports = {
  WIDTHS,
  FORMATS,
  SETTINGS,
  probe,
  availableWidths,
  findWidth,
  sizeCapKB,
  encode,
  thumbnail,
};
