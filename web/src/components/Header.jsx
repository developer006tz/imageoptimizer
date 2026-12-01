import { useEffect, useRef, useState } from 'react';
import { Activity, HardDrive, Monitor, Moon, Search, Sun, Upload, X } from 'lucide-react';
import { Button, IconButton, ProgressBar, cx } from './ui';
import { useStore } from '../lib/store';
import { FORMAT_LABEL, etaSeconds, formatBytes, formatEta } from '../lib/format';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'video', label: 'Videos' },
  { id: 'image', label: 'Images' },
];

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
      // ignore
    }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return [theme, setTheme];
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = e => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function QueueMenu({ onOpenMedia }) {
  const { state } = useStore();
  const { open, setOpen, ref } = usePopover();
  const jobs = [];
  for (const m of Object.values(state.media)) {
    for (const v of m.variants) if (v.status === 'processing' || v.status === 'queued') jobs.push({ m, v });
  }
  jobs.sort((a, b) => (a.v.status === b.v.status ? a.v.createdAt - b.v.createdAt : a.v.status === 'processing' ? -1 : 1));
  const active = jobs.filter(j => j.v.status === 'processing');
  const busy = jobs.length > 0;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={cx(
          'inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
          busy ? 'border-accent/30 bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-fg',
        )}
      >
        <Activity className={cx('size-3.5', busy && 'animate-pulse')} />
        {busy ? (
          <>
            <span className="tabular sm:hidden">{jobs.length}</span>
            <span className="hidden tabular sm:inline">
              {active.length} running{jobs.length > active.length ? ` · ${jobs.length - active.length} queued` : ''}
            </span>
          </>
        ) : (
          <span className="hidden sm:inline">Idle</span>
        )}
      </button>
      {open && (
        <div className="animate-pop-in absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-line bg-surface shadow-panel">
          <div className="border-b border-line px-4 py-2.5 text-xs font-semibold text-muted">Processing queue</div>
          {jobs.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-muted">Nothing is processing right now.</div>
          ) : (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {jobs.map(({ m, v }) => {
                const eta = formatEta(etaSeconds(v));
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMedia(m.id);
                        setOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-surface-2"
                    >
                      <div className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="truncate font-medium">{m.name}</span>
                        <span className="shrink-0 text-xs text-muted tabular">
                          {v.preset} · {FORMAT_LABEL[v.format]}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <ProgressBar value={v.status === 'queued' ? 0 : v.progress} className="flex-1" />
                        <span className="w-16 shrink-0 text-right text-[11px] text-muted tabular">
                          {v.status === 'queued' ? 'Queued' : `${Math.floor(v.progress * 100)}%`}
                        </span>
                      </div>
                      {eta && <div className="mt-1 text-[11px] text-subtle">{eta}</div>}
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
  const diskUsedRatio = s.disk ? 1 - s.disk.freeBytes / s.disk.totalBytes : 0;
  const lowDisk = s.disk && s.disk.freeBytes < 20 * 1024 ** 3;

  const Row = ({ label, value, sub }) => (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <span className="text-muted">{label}</span>
      <span className="font-medium tabular">
        {value}
        {sub && <span className="ml-1.5 text-xs font-normal text-subtle">{sub}</span>}
      </span>
    </div>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={cx(
          'inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors hover:text-fg',
          lowDisk ? 'text-warning' : 'text-muted',
        )}
        title={lowDisk ? `Low disk space: ${formatBytes(s.disk.freeBytes)} free` : 'Storage'}
      >
        <HardDrive className="size-3.5" />
        <span className="hidden tabular sm:inline">{formatBytes(used)}</span>
      </button>
      {open && (
        <div className="animate-pop-in absolute right-0 z-40 mt-2 w-72 rounded-xl border border-line bg-surface p-4 shadow-panel">
          <div className="text-xs font-semibold text-muted">Storage used by this app</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight tabular">{formatBytes(used)}</div>
          <div className="mt-4 space-y-2">
            <Row label="Video originals" value={formatBytes(s.video.originalBytes)} sub={`${s.video.count}`} />
            <Row label="Video versions" value={formatBytes(s.video.versionBytes)} sub={`${s.video.versions}`} />
            <Row label="Image originals" value={formatBytes(s.image.originalBytes)} sub={`${s.image.count}`} />
            <Row label="Image versions" value={formatBytes(s.image.versionBytes)} sub={`${s.image.versions}`} />
          </div>
          {s.disk && (
            <div className="mt-4 border-t border-line pt-4">
              <div className="mb-2 flex items-baseline justify-between text-[13px]">
                <span className="text-muted">Disk free</span>
                <span className={cx('font-medium tabular', lowDisk && 'text-warning')}>
                  {formatBytes(s.disk.freeBytes)} <span className="text-xs font-normal text-subtle">of {formatBytes(s.disk.totalBytes, 0)}</span>
                </span>
              </div>
              <ProgressBar value={diskUsedRatio} tone={lowDisk ? 'danger' : 'accent'} />
              {lowDisk && (
                <p className="mt-2 text-xs text-warning">
                  Low disk space. Encoding needs room for temporary files.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Header({ tab, onTab, query, onQuery, onUpload, onOpenMedia }) {
  const { state } = useStore();
  const [theme, setTheme] = useTheme();
  const counts = { all: 0, video: 0, image: 0 };
  for (const m of Object.values(state.media)) {
    counts.all += 1;
    counts[m.kind] += 1;
  }
  const nextTheme = { system: 'light', light: 'dark', dark: 'system' }[theme];
  const ThemeIcon = { system: Monitor, light: Sun, dark: Moon }[theme];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-1.5 px-3 sm:gap-3 sm:px-6">
        <div className="flex shrink-0 items-center gap-2.5 sm:pr-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-fg shadow-sm">
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
              <path d="M4 18l5-6.5 3.5 4 2.5-3 5 5.5z" />
              <circle cx="16.5" cy="7.5" r="2" />
            </svg>
          </div>
          <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">Media Optimizer</span>
          <span
            className={cx(
              'size-1.5 rounded-full',
              state.connection === 'live' ? 'bg-success' : state.connection === 'offline' ? 'bg-danger' : 'animate-pulse bg-warning',
            )}
            title={{ live: 'Live: updates arrive instantly', connecting: 'Connecting…', offline: 'Server unreachable' }[state.connection]}
          />
        </div>

        <nav className="flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              className={cx(
                'flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium transition-colors sm:px-2.5',
                tab === t.id ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              {t.label}
              <span className={cx('hidden text-[11px] tabular sm:inline', tab === t.id ? 'text-muted' : 'text-subtle')}>{counts[t.id]}</span>
            </button>
          ))}
        </nav>

        <div className="relative ml-1 hidden max-w-xs flex-1 md:block">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={query}
            onChange={e => onQuery(e.target.value)}
            placeholder="Search by name"
            className="h-8 w-full rounded-lg border border-line bg-surface pr-7 pl-8 text-[13px] placeholder:text-subtle focus:border-accent focus:outline-none"
          />
          {query && (
            <button type="button" onClick={() => onQuery('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-fg" aria-label="Clear search">
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <QueueMenu onOpenMedia={onOpenMedia} />
          <StorageMenu />
          <IconButton icon={ThemeIcon} label={`Theme: ${theme} (switch to ${nextTheme})`} onClick={() => setTheme(nextTheme)} />
          <Button variant="primary" size="sm" icon={Upload} onClick={onUpload} aria-label="Upload" className="max-sm:w-8 max-sm:px-0">
            <span className="hidden sm:inline">Upload</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
