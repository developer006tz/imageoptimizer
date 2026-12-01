import { useEffect, useMemo, useState } from 'react';
import { Film, ImageIcon, TriangleAlert } from 'lucide-react';
import { Button, Modal } from './ui';
import PresetPicker, { DEFAULT_SELECTION } from './PresetPicker';
import { useStore } from '../lib/store';
import { formatBytes, kindOfFile } from '../lib/format';

function loadSelection(kind) {
  try {
    const saved = JSON.parse(localStorage.getItem(`selection.${kind}`));
    if (saved?.presets && saved?.formats) return saved;
  } catch {
    // ignore
  }
  return DEFAULT_SELECTION[kind];
}

function saveSelection(kind, value) {
  try {
    localStorage.setItem(`selection.${kind}`, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export default function UploadDialog({ files, onClose }) {
  const { state, upload, toast } = useStore();
  const { config } = state;
  const [selection, setSelection] = useState(() => ({ video: loadSelection('video'), image: loadSelection('image') }));
  const [generate, setGenerate] = useState(true);

  useEffect(() => {
    if (files) setSelection({ video: loadSelection('video'), image: loadSelection('image') });
  }, [files]);

  const groups = useMemo(() => {
    const g = { video: [], image: [], unsupported: [] };
    for (const f of files || []) g[kindOfFile(f.name, config) || 'unsupported'].push(f);
    return g;
  }, [files, config]);

  const kinds = ['video', 'image'].filter(k => groups[k].length);
  const supportedCount = groups.video.length + groups.image.length;
  const tooBig = (files || []).filter(f => f.size > config.maxUploadBytes);
  const versionsFor = k => selection[k].presets.length * selection[k].formats.length;
  const nothingSelected = generate && kinds.every(k => versionsFor(k) === 0);

  const submit = () => {
    const requests = {};
    for (const k of kinds) {
      saveSelection(k, selection[k]);
      if (generate && versionsFor(k) > 0) requests[k] = selection[k];
    }
    const accepted = [...groups.video, ...groups.image].filter(f => f.size <= config.maxUploadBytes);
    const count = upload(accepted, requests);
    if (count) toast('info', `Uploading ${count} file${count > 1 ? 's' : ''}`);
    onClose();
  };

  return (
    <Modal
      open={Boolean(files)}
      onClose={onClose}
      title={`Upload ${supportedCount} file${supportedCount === 1 ? '' : 's'}`}
      description="Choose which versions to generate. Sizes larger than a file's original are skipped automatically."
      width="max-w-2xl"
      footer={
        <>
          <label className="mr-auto flex cursor-pointer items-center gap-2 text-[13px] text-muted select-none">
            <input
              type="checkbox"
              className="size-4 accent-[var(--accent)]"
              checked={!generate}
              onChange={e => setGenerate(!e.target.checked)}
            />
            Upload only, generate later
          </label>
          <Button size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" variant="primary" disabled={!supportedCount || nothingSelected} onClick={submit}>
            {generate ? 'Upload & generate' : 'Upload'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {kinds.map(kind => {
          const list = groups[kind];
          const total = list.reduce((s, f) => s + f.size, 0);
          const Icon = kind === 'video' ? Film : ImageIcon;
          return (
            <section key={kind}>
              <div className="mb-3 flex items-center gap-2.5">
                <span className="flex size-7 items-center justify-center rounded-lg bg-surface-2 text-muted">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold">
                    {list.length} {kind}{list.length > 1 ? 's' : ''}
                    <span className="ml-2 font-normal text-muted tabular">{formatBytes(total)}</span>
                  </div>
                  <div className="truncate text-xs text-subtle">{list.map(f => f.name).join(', ')}</div>
                </div>
                {generate && (
                  <span className="text-xs text-muted tabular">
                    {versionsFor(kind)} version{versionsFor(kind) === 1 ? '' : 's'} each
                  </span>
                )}
              </div>
              {generate && (
                <PresetPicker
                  kind={kind}
                  config={config}
                  value={selection[kind]}
                  onChange={v => setSelection(s => ({ ...s, [kind]: v }))}
                />
              )}
            </section>
          );
        })}

        {(groups.unsupported.length > 0 || tooBig.length > 0) && (
          <div className="flex gap-2.5 rounded-lg border border-line bg-warning-soft px-3 py-2.5 text-[13px] text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              {groups.unsupported.length > 0 && (
                <div>Skipped (unsupported type): {groups.unsupported.map(f => f.name).join(', ')}</div>
              )}
              {tooBig.length > 0 && (
                <div>
                  Skipped (over {formatBytes(config.maxUploadBytes)}): {tooBig.map(f => f.name).join(', ')}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
