import { useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, CloudUpload, Film, ImageIcon, Info, X } from 'lucide-react';
import { IconButton, ProgressBar, Spinner, cx } from './ui';
import { useStore } from '../lib/store';
import { formatBytes } from '../lib/format';

// Bottom-right list of uploads in flight.
export function UploadTray() {
  const { state, cancelUpload, clearUploads } = useStore();
  const uploads = state.uploads;
  if (!uploads.length) return null;
  const active = uploads.filter(u => u.status === 'uploading' || u.status === 'queued' || u.status === 'processing').length;

  return (
    <div className="animate-pop-in fixed right-4 bottom-4 z-30 w-[340px] overflow-hidden rounded-xl border border-line bg-surface shadow-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-xs font-semibold">
          {active ? `Uploading ${active} file${active > 1 ? 's' : ''}` : 'Uploads finished'}
        </span>
        {!active && (
          <button type="button" className="text-xs font-medium text-muted hover:text-fg" onClick={clearUploads}>
            Clear
          </button>
        )}
      </div>
      <ul className="max-h-72 divide-y divide-line overflow-y-auto">
        {uploads.map(u => {
          const Icon = u.kind === 'video' ? Film : ImageIcon;
          return (
            <li key={u.id} className="flex items-center gap-3 px-4 py-2.5">
              <Icon className="size-4 shrink-0 text-subtle" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium">{u.name}</span>
                  <span className="shrink-0 text-[11px] text-muted tabular">
                    {u.status === 'uploading' && `${Math.floor((u.loaded / u.size) * 100)}%`}
                    {u.status === 'queued' && 'Waiting'}
                    {u.status === 'processing' && 'Analyzing'}
                    {u.status === 'done' && formatBytes(u.size)}
                  </span>
                </div>
                {(u.status === 'uploading' || u.status === 'queued' || u.status === 'processing') && (
                  <ProgressBar value={u.loaded / u.size} indeterminate={u.status !== 'uploading'} className="mt-1.5" />
                )}
                {u.status === 'error' && <div className="mt-0.5 truncate text-xs text-danger" title={u.error}>{u.error}</div>}
              </div>
              {u.status === 'done' && <CircleCheck className="size-4 shrink-0 text-success" />}
              {u.status === 'processing' && <Spinner className="size-4 shrink-0 text-muted" />}
              {(u.status === 'uploading' || u.status === 'queued' || u.status === 'error') && (
                <IconButton icon={X} size="xs" label={u.status === 'error' ? 'Dismiss' : 'Cancel upload'} onClick={() => cancelUpload(u.id)} />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TOAST_ICON = { success: CircleCheck, error: CircleAlert, info: Info };
const TOAST_COLOR = { success: 'text-success', error: 'text-danger', info: 'text-accent' };

export function Toaster() {
  const { state, dispatch } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
      {state.toasts.map(t => {
        const Icon = TOAST_ICON[t.kind];
        return (
          <div key={t.id} className="animate-pop-in pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-panel">
            <Icon className={cx('mt-0.5 size-4 shrink-0', TOAST_COLOR[t.kind])} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{t.title}</div>
              {t.description && <div className="mt-0.5 text-xs break-words text-muted">{t.description}</div>}
            </div>
            <button type="button" className="text-subtle hover:text-fg" onClick={() => dispatch({ type: 'toast.remove', id: t.id })} aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// Full-window drop target: drag files anywhere onto the page.
export function DropOverlay({ onFiles }) {
  const [visible, setVisible] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
    const enter = e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setVisible(true);
    };
    const over = e => hasFiles(e) && e.preventDefault();
    const leave = e => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setVisible(false);
    };
    const drop = e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setVisible(false);
      const files = [...e.dataTransfer.files];
      if (files.length) onFiles(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [onFiles]);

  if (!visible) return null;
  return (
    <div className="animate-fade-in pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-[var(--overlay)] p-6 backdrop-blur-sm">
      <div className="flex h-full max-h-[480px] w-full max-w-2xl flex-col items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-surface/90 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <CloudUpload className="size-7" />
        </div>
        <div className="mt-4 text-lg font-semibold tracking-tight">Drop to upload</div>
        <div className="mt-1 text-[13px] text-muted">Videos and images. You'll choose sizes next.</div>
      </div>
    </div>
  );
}
