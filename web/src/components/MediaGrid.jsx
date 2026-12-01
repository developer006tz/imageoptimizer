import { CircleAlert, Film, ImageIcon, Layers } from 'lucide-react';
import { Badge, Checkbox, ProgressBar, Spinner, cx } from './ui';
import { FORMAT_LABEL, formatBytes, formatDimensions, formatDuration, formatRelative, formatSavings } from '../lib/format';

export function summarize(m) {
  const done = m.variants.filter(v => v.status === 'done');
  const processing = m.variants.filter(v => v.status === 'processing');
  const queued = m.variants.filter(v => v.status === 'queued');
  const failed = m.variants.filter(v => v.status === 'failed');
  const work = done.length + processing.length + queued.length;
  const progress = work ? (done.length + processing.reduce((s, v) => s + v.progress, 0)) / work : 0;
  const smallest = done.reduce((min, v) => (min == null || v.sizeBytes < min ? v.sizeBytes : min), null);
  const versionBytes = done.reduce((s, v) => s + (v.sizeBytes || 0), 0);
  return { done, processing, queued, failed, progress, smallest, versionBytes, busy: processing.length + queued.length > 0 };
}

function StatusLine({ m }) {
  if (m.status === 'analyzing') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted">
        <Spinner className="size-3.5" /> Analyzing…
      </div>
    );
  }
  if (m.status === 'error') {
    return (
      <div className="flex items-center gap-1.5 text-xs text-danger" title={m.error}>
        <CircleAlert className="size-3.5" /> Can't read this file
      </div>
    );
  }
  const s = summarize(m);
  if (s.busy) {
    const current = s.processing[0];
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-accent">
            {current ? `Encoding ${current.preset} ${FORMAT_LABEL[current.format]}` : `Queued · ${s.queued.length}`}
          </span>
          <span className="shrink-0 text-muted tabular">
            {s.done.length}/{s.done.length + s.processing.length + s.queued.length}
          </span>
        </div>
        <ProgressBar value={s.progress} />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="flex items-center gap-1.5 text-muted">
        <Layers className="size-3.5" />
        {s.done.length ? (
          <span className="tabular">
            {s.done.length} version{s.done.length > 1 ? 's' : ''} · {formatBytes(s.versionBytes)}
          </span>
        ) : (
          'No versions yet'
        )}
      </span>
      <span className="flex items-center gap-1.5">
        {s.failed.length > 0 && <Badge tone="danger">{s.failed.length} failed</Badge>}
        {s.smallest != null && (
          <Badge tone="success" title="Smallest version compared to the original">
            {formatSavings(m.sizeBytes, s.smallest)}
          </Badge>
        )}
      </span>
    </div>
  );
}

function MediaCard({ m, selected, selecting, onToggle, onOpen, active }) {
  const KindIcon = m.kind === 'video' ? Film : ImageIcon;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => (selecting ? onToggle() : onOpen())}
      onKeyDown={e => {
        if (e.key === 'Enter') onOpen();
        if (e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      className={cx(
        'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-surface text-left transition-all',
        'hover:-translate-y-px hover:shadow-panel',
        selected ? 'border-accent ring-1 ring-accent' : active ? 'border-line-strong' : 'border-line hover:border-line-strong',
      )}
    >
      <div className={cx('relative aspect-video overflow-hidden', m.info?.hasAlpha ? 'checker' : 'bg-surface-2')}>
        {m.previewUrl ? (
          <img src={m.previewUrl} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        ) : (
          <div className="flex h-full items-center justify-center text-subtle">
            {m.status === 'analyzing' ? <Spinner /> : <KindIcon className="size-6" />}
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
        <div className={cx('absolute top-2.5 left-2.5 transition-opacity', selecting || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
          <Checkbox checked={selected} onChange={onToggle} label={`Select ${m.name}`} className="shadow-sm" />
        </div>
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm tabular">
          <KindIcon className="size-3" />
          {m.kind === 'video' && m.duration ? formatDuration(m.duration) : m.ext.slice(1).toUpperCase()}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold" title={m.name}>{m.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted tabular">
            <span>{formatDimensions(m.width, m.height)}</span>
            <span className="text-subtle">·</span>
            <span>{formatBytes(m.sizeBytes)}</span>
            <span className="text-subtle">·</span>
            <span className="truncate">{formatRelative(m.createdAt)}</span>
          </div>
        </div>
        <div className="mt-auto">
          <StatusLine m={m} />
        </div>
      </div>
    </div>
  );
}

export default function MediaGrid({ items, selected, onToggle, onOpen, activeId }) {
  const selecting = selected.size > 0;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4">
      {items.map(m => (
        <MediaCard
          key={m.id}
          m={m}
          active={m.id === activeId}
          selected={selected.has(m.id)}
          selecting={selecting}
          onToggle={() => onToggle(m.id)}
          onOpen={() => onOpen(m.id)}
        />
      ))}
    </div>
  );
}
