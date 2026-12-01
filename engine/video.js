// engine/video.js
// Video encoding engine shared by the web app and the CLI (video-optimizer.js).
// Wraps ffmpeg/ffprobe; all heavy work is done by ffmpeg (SVT-AV1, x264, Opus, AAC).

const { spawn } = require('child_process');
const fs = require('fs').promises;

// "height" is the SHORT side of the video, so portrait phone videos are handled
// the same way (a 1080x1920 video is 1080p). Lower CRF = better quality, bigger file.
const QUALITIES = [
  { name: '1080p', height: 1080, av1Crf: 35, h264Crf: 25, opus: '96k', aac: '128k', media: '(min-width: 1200px)', av1Level: '08M' },
  { name: '720p', height: 720, av1Crf: 34, h264Crf: 24, opus: '80k', aac: '96k', media: '(min-width: 700px)', av1Level: '05M' },
  { name: '480p', height: 480, av1Crf: 33, h264Crf: 23, opus: '64k', aac: '80k', media: null, av1Level: '04M' },
];

const CODECS = {
  av1: { name: 'av1', label: 'AV1', ext: 'webm', mime: 'video/webm' },
  h264: { name: 'h264', label: 'H.264', ext: 'mp4', mime: 'video/mp4' },
};

const SETTINGS = {
  av1Preset: process.env.AV1_PRESET || '5',   // 0 slowest/smallest ... 13 fastest
  h264Preset: process.env.H264_PRESET || 'slow',
  maxFps: 30,
  keyframeSeconds: 4,
  denoise: 'hqdn3d=1.5:1.5:3:3',             // very light: removes noise that wastes bits
};

function run(cmd, args, { onStdout, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderrTail = '';
    const onAbort = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', chunk => {
      const text = chunk.toString();
      stdout += text;
      if (stdout.length > 1e6) stdout = stdout.slice(-1e5);
      onStdout?.(text);
    });
    child.stderr.on('data', chunk => {
      stderrTail = (stderrTail + chunk.toString()).slice(-4000);
    });
    child.on('error', err => {
      signal?.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', code => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) return reject(abortError());
      if (code === 0) resolve(stdout);
      else reject(new Error(`${cmd} exited with code ${code}: ${lastLines(stderrTail)}`));
    });
  });
}

function abortError() {
  const err = new Error('Canceled');
  err.name = 'AbortError';
  return err;
}

function lastLines(text, n = 3) {
  return text.trim().split('\n').slice(-n).join(' | ');
}

function parseRate(rate) {
  if (!rate || rate === '0/0') return null;
  const [num, den] = rate.split('/').map(Number);
  return den ? num / den : num;
}

async function probe(inputPath) {
  const out = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', inputPath,
  ]);
  const data = JSON.parse(out);
  const video = data.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!video) throw new Error('No video stream found');
  const audio = data.streams.find(s => s.codec_type === 'audio');

  // Phone videos are often stored sideways with a rotation flag; ffmpeg applies
  // it automatically, so use the displayed dimensions.
  const rotation = Number(
    video.tags?.rotate ?? video.side_data_list?.find(sd => sd.rotation !== undefined)?.rotation ?? 0
  );
  let width = video.width;
  let height = video.height;
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];

  return {
    width,
    height,
    fps: parseRate(video.avg_frame_rate) || parseRate(video.r_frame_rate) || 30,
    duration: Number(data.format.duration) || Number(video.duration) || 0,
    videoCodec: video.codec_name,
    audioCodec: audio?.codec_name || null,
    hasAudio: Boolean(audio),
    isHdr: ['smpte2084', 'arib-std-b67'].includes(video.color_transfer),
    bitrate: Number(data.format.bit_rate) || null,
  };
}

// Output qualities that make sense for a source (never upscale).
function availableQualities(info) {
  const shortSide = Math.min(info.width, info.height);
  const fitting = QUALITIES.filter(q => q.height <= shortSide);
  if (fitting.length) return fitting;
  const even = shortSide - (shortSide % 2);
  return [{ ...QUALITIES[QUALITIES.length - 1], name: `${even}p`, height: even }];
}

function findQuality(info, name) {
  return availableQualities(info).find(q => q.name === name) || null;
}

function outputSize(info, quality) {
  const portrait = info.height > info.width;
  const ratio = portrait ? info.height / info.width : info.width / info.height;
  // Same rounding as ffmpeg's scale=-2 (nearest even number).
  const long = Math.round((quality.height * ratio) / 2) * 2;
  return portrait ? { width: quality.height, height: long } : { width: long, height: quality.height };
}

function videoFilters(info, quality, pixFmt) {
  const filters = [];
  if (info.fps > SETTINGS.maxFps + 0.5) filters.push(`fps=${SETTINGS.maxFps}`);
  filters.push(info.height > info.width
    ? `scale=${quality.height}:-2:flags=lanczos`
    : `scale=-2:${quality.height}:flags=lanczos`);
  if (SETTINGS.denoise) filters.push(SETTINGS.denoise);
  filters.push(`format=${pixFmt}`);
  return filters.join(',');
}

function gopSize(info) {
  return String(Math.round(Math.min(info.fps, SETTINGS.maxFps) * SETTINGS.keyframeSeconds));
}

function buildArgs(codec, inputPath, outputPath, info, quality) {
  const common = [
    '-hide_banner', '-y', '-nostats', '-progress', 'pipe:1',
    '-i', inputPath,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-map_metadata', '-1', // strips GPS location, device info etc.
    '-sn', '-dn',
  ];
  if (codec === 'av1') {
    return [
      ...common,
      '-vf', videoFilters(info, quality, 'yuv420p10le'), // 10-bit compresses better
      '-c:v', 'libsvtav1', '-preset', SETTINGS.av1Preset, '-crf', String(quality.av1Crf),
      '-g', gopSize(info), '-svtav1-params', 'tune=0',
      '-c:a', 'libopus', '-b:a', quality.opus, '-ac', '2',
      '-cues_to_front', '1',
      '-f', 'webm', outputPath,
    ];
  }
  if (codec === 'h264') {
    return [
      ...common,
      '-vf', videoFilters(info, quality, 'yuv420p'),
      '-c:v', 'libx264', '-preset', SETTINGS.h264Preset, '-crf', String(quality.h264Crf),
      '-profile:v', 'high', '-g', gopSize(info),
      '-c:a', 'aac', '-b:a', quality.aac, '-ac', '2', '-ar', '48000',
      '-movflags', '+faststart', // browser can start playing before download finishes
      '-f', 'mp4', outputPath,
    ];
  }
  throw new Error(`Unknown codec: ${codec}`);
}

// Encodes to `${outputPath}.part` and renames on success, so an interrupted
// encode never leaves a broken file that looks finished.
async function encode({ codec, inputPath, outputPath, info, quality, onProgress, signal }) {
  const tmpPath = `${outputPath}.part`;
  let lastReported = -1;
  try {
    await run('ffmpeg', buildArgs(codec, inputPath, tmpPath, info, quality), {
      signal,
      onStdout: text => {
        if (!onProgress || !info.duration) return;
        const matches = text.match(/out_time_us=(\d+)/g);
        if (!matches) return;
        const us = Number(matches[matches.length - 1].split('=')[1]);
        const fraction = Math.max(0, Math.min(0.999, us / 1e6 / info.duration));
        if (fraction - lastReported >= 0.005) {
          lastReported = fraction;
          onProgress(fraction);
        }
      },
    });
    await fs.rename(tmpPath, outputPath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

// Single frame grab, scaled to at most `width` px wide.
function snapshot(inputPath, outputPath, seconds, width = 1280) {
  return run('ffmpeg', [
    '-hide_banner', '-y', '-ss', Math.max(0, seconds).toFixed(2), '-i', inputPath,
    '-frames:v', '1', '-vf', `scale='min(${width},iw)':-2`, '-q:v', '3', outputPath,
  ]);
}

module.exports = {
  QUALITIES,
  CODECS,
  SETTINGS,
  probe,
  availableQualities,
  findQuality,
  outputSize,
  encode,
  snapshot,
};
