export function formatBytes(bytes, digits = 1) {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const d = value >= 100 ? 0 : digits;
  return `${value.toFixed(d)} ${units[i]}`;
}

export function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return '—';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min left`;
  return `${(seconds / 3600).toFixed(1)} h left`;
}

// "−79%" (smaller) or "+12%" (bigger than the original).
export function formatSavings(originalBytes, bytes) {
  if (!originalBytes || bytes == null) return null;
  const change = (bytes / originalBytes - 1) * 100;
  const rounded = Math.abs(change) < 10 ? change.toFixed(1) : Math.round(change);
  return change <= 0 ? `−${String(rounded).replace('-', '')}%` : `+${rounded}%`;
}

export function savingsRatio(originalBytes, bytes) {
  if (!originalBytes || bytes == null) return null;
  return 1 - bytes / originalBytes;
}

export function formatRelative(ts) {
  const diff = (Date.now() - ts) / 1000;
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)} d ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDimensions(w, h) {
  return w && h ? `${w}×${h}` : '—';
}

export function extensionOf(name) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i).toLowerCase() : '';
}

export function kindOfFile(name, config) {
  const ext = extensionOf(name);
  if (config?.extensions.video.includes(ext)) return 'video';
  if (config?.extensions.image.includes(ext)) return 'image';
  return null;
}

// Remaining-time estimate from progress and start time.
export function etaSeconds(variant) {
  if (variant.status !== 'processing' || !variant.startedAt || !variant.progress) return null;
  const elapsed = (Date.now() - variant.startedAt) / 1000;
  if (elapsed < 3 || variant.progress < 0.02) return null;
  return (elapsed * (1 - variant.progress)) / variant.progress;
}

export const FORMAT_LABEL = { av1: 'AV1', h264: 'H.264', webp: 'WebP', avif: 'AVIF' };
export const FORMAT_HINT = {
  av1: 'WebM · smallest, modern browsers',
  h264: 'MP4 · plays everywhere',
  webp: 'Supported everywhere',
  avif: 'Smaller, modern browsers',
};
