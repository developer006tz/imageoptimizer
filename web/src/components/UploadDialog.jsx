import { useMemo, useState } from 'react';
import { Film, ImageIcon } from 'lucide-react';
import { Button, Modal, Switch } from './ui';
import PresetPicker, { DEFAULT_SELECTION } from './PresetPicker';
import { useStore } from '../lib/store';
import { formatBytes, kindOfFile, plural } from '../lib/format';

function loadSelection(kind) {
  try {
    const saved = JSON.parse(localStorage.getItem(`selection.${kind}`));
    if (saved?.presets && saved?.formats) return saved;
  } catch {
    return DEFAULT_SELECTION[kind];
  }
  return DEFAULT_SELECTION[kind];
}

function saveSelection(kind, value) {
  try {
    localStorage.setItem(`selection.${kind}`, JSON.stringify(value));
  } catch {
    return;
  }
}

export default function UploadDialog({ files, folderId, folderName, onClose }) {
  const { state, upload } = useStore();
  const { config } = state;
  const [selection, setSelection] = useState(() => ({ video: loadSelection('video'), image: loadSelection('image') }));
  const [generate, setGenerate] = useState(true);

  const groups = useMemo(() => {
    const g = { video: [], image: [], skipped: [] };
    for (const f of files) {
      const kind = kindOfFile(f.name, config);
      if (!kind) g.skipped.push({ file: f, reason: 'Unsupported file type' });
      else if (f.size > config.maxUploadBytes) g.skipped.push({ file: f, reason: `Larger than ${formatBytes(config.maxUploadBytes)}` });
      else g[kind].push(f);
    }
    return g;
  }, [files, config]);

  const kinds = ['video', 'image'].filter(k => groups[k].length);
  const count = groups.video.length + groups.image.length;
  const versionsFor = k => selection[k].presets.length * selection[k].formats.length;
  const nothingSelected = generate && kinds.every(k => versionsFor(k) === 0);

  const submit = () => {
    const requests = {};
    for (const k of kinds) {
      saveSelection(k, selection[k]);
      if (generate && versionsFor(k) > 0) requests[k] = selection[k];
    }
    upload([...groups.video, ...groups.image], requests, folderId);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={count ? `Upload ${plural(count, 'file')}${folderName ? ` to ${folderName}` : ''}` : 'Nothing to upload'}
      width="max-w-2xl"
      footer={
        <>
          {count > 0 && (
            <div className="mr-auto">
              <Switch checked={generate} onChange={setGenerate} label="Generate versions" />
            </div>
          )}
          <Button size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" variant="primary" disabled={!count || nothingSelected} onClick={submit}>
            {`Upload ${plural(count, 'file')}`}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {kinds.map(kind => {
          const list = groups[kind];
          const Icon = kind === 'video' ? Film : ImageIcon;
          return (
            <section key={kind} aria-label={kind === 'video' ? 'Videos' : 'Images'}>
              <div className="mb-3 flex items-center gap-2.5">
                <span className="flex size-7 items-center justify-center rounded-lg bg-surface-2 text-muted">
                  <Icon className="size-4" />
                </span>
                <h3 className="flex-1 text-[13px] font-semibold">{plural(list.length, kind)}</h3>
                <span className="text-xs text-muted tabular">{formatBytes(list.reduce((s, f) => s + f.size, 0))}</span>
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

        {groups.skipped.length > 0 && (
          <section aria-label="Skipped files">
            <h3 className="mb-3 text-[13px] font-semibold">Skipped</h3>
            <table className="data-table w-full table-fixed text-[13px]">
              <thead>
                <tr>
                  <th>File</th>
                  <th className="w-[40%]">Reason</th>
                </tr>
              </thead>
              <tbody>
                {groups.skipped.map(({ file, reason }) => (
                  <tr key={file.name}>
                    <td className="truncate" title={file.name}>{file.name}</td>
                    <td className="text-muted">{reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </Modal>
  );
}
