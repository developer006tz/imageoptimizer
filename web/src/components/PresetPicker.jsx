import { Chip } from './ui';
import { FORMAT_HINT, FORMAT_LABEL } from '../lib/format';

const VIDEO_HINTS = { '1080p': 'Full HD · desktops', '720p': 'HD · laptops, tablets', '480p': 'SD · phones, slow networks' };
const IMAGE_HINTS = { '1900w': 'Full width, hero images', '1600w': 'Large screens', '960w': 'Content, tablets', '480w': 'Phones, thumbnails' };

export const DEFAULT_SELECTION = {
  video: { presets: ['1080p', '720p', '480p'], formats: ['av1', 'h264'] },
  image: { presets: ['1600w', '960w', '480w'], formats: ['webp', 'avif'] },
};

const toggle = (list, item) => (list.includes(item) ? list.filter(x => x !== item) : [...list, item]);

// value = { presets: [...], formats: [...] }
// available = preset names this file can produce (omit for "any file")
// existing = Set of `${preset}:${format}` already generated (shown as done)
export default function PresetPicker({ kind, config, value, onChange, available, existing }) {
  const spec = config[kind];
  const hints = kind === 'video' ? VIDEO_HINTS : IMAGE_HINTS;
  const label = p => (kind === 'image' ? `${p.width}px` : p.name);
  const presetDone = name => existing && spec.formats.every(f => existing.has(`${name}:${f.name}`));

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted">{kind === 'video' ? 'Resolutions' : 'Widths'}</span>
          <button
            type="button"
            className="text-xs font-medium text-accent hover:underline"
            onClick={() => {
              const all = spec.presets.map(p => p.name).filter(n => !available || available.includes(n));
              onChange({ ...value, presets: value.presets.length === all.length ? [] : all });
            }}
          >
            {value.presets.length ? 'Clear' : 'Select all'}
          </button>
        </div>
        <div className={`grid gap-2 ${spec.presets.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          {spec.presets.map(p => {
            const unavailable = available && !available.includes(p.name);
            const done = presetDone(p.name);
            return (
              <Chip
                key={p.name}
                selected={value.presets.includes(p.name)}
                disabled={unavailable}
                title={unavailable ? 'Larger than the original — images and videos are never upscaled' : undefined}
                hint={unavailable ? 'Larger than original' : done ? 'Already generated' : hints[p.name]}
                onClick={() => onChange({ ...value, presets: toggle(value.presets, p.name) })}
              >
                {label(p)}
              </Chip>
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Formats</div>
        <div className="grid grid-cols-2 gap-2">
          {spec.formats.map(f => (
            <Chip
              key={f.name}
              selected={value.formats.includes(f.name)}
              hint={FORMAT_HINT[f.name]}
              onClick={() => onChange({ ...value, formats: toggle(value.formats, f.name) })}
            >
              {FORMAT_LABEL[f.name]}
            </Chip>
          ))}
        </div>
      </div>
    </div>
  );
}
