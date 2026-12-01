import { useEffect, useState } from 'react';
import { Activity, HardDrive, Monitor, Moon, Sun, Upload } from 'lucide-react';
import { Button, DetailTable, IconButton, ProgressBar, cx, usePopover } from './ui';
import { useStore } from '../lib/store';
import { FORMAT_LABEL, etaSeconds, formatBytes, formatEta } from '../lib/format';

function useTheme() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('theme') || 'system';
    } catch {
      return 'system';
    }
  });
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches));
    apply();
    try {
      localStorage.setItem('theme', theme);
    } catch {
      return undefined;
    }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return [theme, setTheme];
}

function QueueMenu({ onOpenMedia }) {
  const { state } = useStore();
  const { open, setOpen, ref } = usePopover();
  const jobs = [];
  for (const m of Object.values(state.media)) {
    for (const v of m.variants) if (v.status === 'processing' || v.status === 'queued') jobs.push({ m, v });
  }
  jobs.sort((a, b) => (a.v.status === b.v.status ? a.v.createdAt - b.v.createdAt : a.v.status === 'processing' ? -1 : 1));
  const running = jobs.filter(j => j.v.status === 'processing').length;
  const busy = jobs.length > 0;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={busy ? `${running} running, ${jobs.length - running} queued` : 'Queue is idle'}
        onClick={() => setOpen(o => !o)}
        className={cx(
          'inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
          busy ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-fg',
        )}
      >
        <Activity className={cx('size-3.5', busy && 'animate-pulse')} />
        {busy ? (
          <>
            <span className="tabular sm:hidden">{jobs.length}</span>
            <span className="hidden tabular sm:inline">
              {running} running{jobs.length > running ? ` · ${jobs.length - running} queued` : ''}
            </span>
          </>
        ) : (
          <span className="hidden sm:inline">Idle</span>
        )}
      </button>
      {open && (
        <div className="animate-pop-in absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-line bg-surface shadow-panel">
          <div className="border-b border-line px-4 py-2.5 text-xs font-semibold text-muted">Queue</div>
          {jobs.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-muted">Nothing is processing</div>
          ) : (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {jobs.map(({ m, v }) => {
                const eta = formatEta(etaSeconds(v));
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenMedia(m.id);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-surface-2"
                    >
                      <div className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="truncate font-medium">{m.name}</span>
                        <span className="shrink-0 text-xs text-muted tabular">{v.preset} {FORMAT_LABEL[v.format]}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <ProgressBar value={v.status === 'queued' ? 0 : v.progress} className="flex-1" label={`${m.name} ${v.preset}`} />
                        <span className="w-20 shrink-0 text-right text-[11px] text-muted tabular">
                          {v.status === 'queued' ? 'Queued' : eta || `${Math.floor(v.progress * 100)}%`}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function StorageMenu() {
  const { state } = useStore();
  const { open, setOpen, ref } = usePopover();
  const s = state.stats;
  if (!s) return null;
  const used = s.video.originalBytes + s.video.versionBytes + s.image.originalBytes + s.image.versionBytes;
  const lowDisk = s.disk && s.disk.freeBytes < 20 * 1024 ** 3;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Storage: ${formatBytes(used)} used`}
        onClick={() => setOpen(o => !o)}
        className={cx(
          'inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors hover:text-fg',
          lowDisk ? 'text-warning' : 'text-muted',
        )}
      >
        <HardDrive className="size-3.5" />
        <span className="hidden tabular sm:inline">{formatBytes(used)}</span>
      </button>
      {open && (
        <div className="animate-pop-in absolute right-0 z-40 mt-2 w-80 space-y-3 rounded-xl border border-line bg-surface p-4 shadow-panel">
          <div className="text-xs font-semibold text-muted">Storage</div>
          <DetailTable
            rows={[
              { label: 'Total', value: formatBytes(used) },
              { label: 'Video originals', value: formatBytes(s.video.originalBytes) },
              { label: 'Video versions', value: formatBytes(s.video.versionBytes) },
              { label: 'Image originals', value: formatBytes(s.image.originalBytes) },
              { label: 'Image versions', value: formatBytes(s.image.versionBytes) },
              s.disk && {
                label: 'Disk free',
                value: <span className={cx(lowDisk && 'text-warning')}>{formatBytes(s.disk.freeBytes)}</span>,
              },
            ]}
          />
          {s.disk && <ProgressBar value={1 - s.disk.freeBytes / s.disk.totalBytes} tone={lowDisk ? 'danger' : 'accent'} label="Disk used" />}
        </div>
      )}
    </div>
  );
}

export default function Header({ onUpload, onOpenMedia }) {
  const { state } = useStore();
  const [theme, setTheme] = useTheme();
  const nextTheme = { system: 'light', light: 'dark', dark: 'system' }[theme];
  const ThemeIcon = { system: Monitor, light: Sun, dark: Moon }[theme];
  const connection = { live: 'Connected', connecting: 'Connecting', offline: 'Disconnected' }[state.connection];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg">
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
              <path d="M4 18l5-6.5 3.5 4 2.5-3 5 5.5z" />
              <circle cx="16.5" cy="7.5" r="2" />
            </svg>
          </div>
          <span className="truncate text-[15px] font-semibold tracking-tight">Media Optimizer</span>
          <span
            role="status"
            aria-label={connection}
            title={connection}
            className={cx(
              'size-1.5 shrink-0 rounded-full',
              state.connection === 'live' ? 'bg-success' : state.connection === 'offline' ? 'bg-danger' : 'animate-pulse bg-warning',
            )}
          />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <QueueMenu onOpenMedia={onOpenMedia} />
          <StorageMenu />
          <IconButton icon={ThemeIcon} label={`Theme: ${theme}`} onClick={() => setTheme(nextTheme)} />
          <Button variant="primary" size="sm" icon={Upload} onClick={onUpload} aria-label="Upload files" className="max-sm:w-8 max-sm:px-0">
            <span className="hidden sm:inline">Upload</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
