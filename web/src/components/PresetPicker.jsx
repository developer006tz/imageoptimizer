import { Chip } from './ui';
import { FORMAT_LABEL } from '../lib/format';

export const DEFAULT_SELECTION = {
  video: { presets: ['1080p', '720p', '480p'], formats: ['av1', 'h264'] },
  image: { presets: ['1600w', '960w', '480w'], formats: ['webp', 'avif'] },
};

const toggle = (list, item) => (list.includes(item) ? list.filter(x => x !== item) : [...list, item]);

export default function PresetPicker({ kind, config, value, onChange, available, existing }) {
  const spec = config[kind];
  const label = p => (kind === 'image' ? `${p.width}px` : p.name);
  const done = name => existing && spec.formats.every(f => existing.has(`${name}:${f.name}`));
  const selectable = spec.presets.map(p => p.name).filter(n => (!available || available.includes(n)) && !done(n));

  return (
    <div className="space-y-4">
      <fieldset>
        <div className="mb-2 flex items-center justify-between">
          <legend className="text-xs font-medium text-muted">{kind === 'video' ? 'Resolutions' : 'Widths'}</legend>
          <button
            type="button"
            className="text-xs font-medium text-accent hover:underline"
            onClick={() => onChange({ ...value, presets: value.presets.length ? [] : selectable })}
          >
            {value.presets.length ? 'Clear' : 'Select all'}
          </button>
        </div>
        <div className={`grid gap-2 ${spec.presets.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          {spec.presets.map(p => {
            const unavailable = available && !available.includes(p.name);
            const generated = done(p.name);
            return (
              <Chip
                key={p.name}
                selected={value.presets.includes(p.name)}
                disabled={unavailable || generated}
                title={unavailable ? 'Larger than the original' : generated ? 'Already generated' : undefined}
                onClick={() => onChange({ ...value, presets: toggle(value.presets, p.name) })}
              >
                {label(p)}
              </Chip>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-xs font-medium text-muted">Formats</legend>
        <div className="grid grid-cols-2 gap-2">
          {spec.formats.map(f => (
            <Chip
              key={f.name}
              selected={value.formats.includes(f.name)}
              onClick={() => onChange({ ...value, formats: toggle(value.formats, f.name) })}
            >
              {FORMAT_LABEL[f.name]}
            </Chip>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
