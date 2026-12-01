import { CircleAlert, FileX, Film, ImageIcon } from 'lucide-react';
import { Checkbox, ProgressBar, Skeleton, Spinner, StatusChip, cx } from './ui';
import { MEDIA_MIME } from './Folders';
import { FORMAT_LABEL, formatBytes, formatDimensions, formatDuration, formatSavings, plural } from '../lib/format';

export function summarize(m) {
  const done = m.variants.filter(v => v.status === 'done');
  const processing = m.variants.filter(v => v.status === 'processing');
  const queued = m.variants.filter(v => v.status === 'queued');
  const failed = m.variants.filter(v => v.status === 'failed');
  const work = done.length + processing.length + queued.length;
  const progress = work ? (done.length + processing.reduce((s, v) => s + v.progress, 0)) / work : 0;
  const smallest = done.reduce((min, v) => (min == null || v.sizeBytes < min ? v.sizeBytes : min), null);
  const versionBytes = done.reduce((s, v) => s + (v.sizeBytes || 0), 0);
  return { done, processing, queued, failed, progress, smallest, versionBytes, busy: processing.length + queued.length > 0, work };
}

function Status({ m }) {
  if (m.status === 'analyzing') {
    return <StatusChip icon={Spinner}>Analyzing</StatusChip>;
  }
  if (m.status === 'error') {
    return <StatusChip tone="danger" icon={CircleAlert}>Can't read file</StatusChip>;
  }
  const s = summarize(m);
  if (s.busy) {
    const current = s.processing[0];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium text-accent">
            {current ? `Encoding ${current.preset} ${FORMAT_LABEL[current.format]}` : 'Queued'}
          </span>
          <span className="shrink-0 text-muted tabular">{s.done.length}/{s.work}</span>
        </div>
        <ProgressBar value={s.progress} label={`${m.name} progress`} />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted tabular">
        {s.done.length ? `${plural(s.done.length, 'version')} · ${formatBytes(s.versionBytes)}` : 'No versions'}
      </span>
      {s.failed.length > 0 ? (
        <StatusChip tone="danger">{s.failed.length} failed</StatusChip>
      ) : (
        s.smallest != null && <StatusChip tone="success">{formatSavings(m.sizeBytes, s.smallest)}</StatusChip>
      )}
    </div>
  );
}

function MediaCard({ m, selected, selecting, dragIds, onToggle, onOpen }) {
  const KindIcon = m.kind === 'video' ? Film : ImageIcon;
  return (
    <article
      draggable
      onDragStart={e => {
        e.dataTransfer.setData(MEDIA_MIME, JSON.stringify(dragIds()));
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={cx(
        'group relative flex flex-col overflow-hidden rounded-xl border bg-surface transition-all hover:-translate-y-px hover:shadow-panel',
        selected ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-line-strong',
      )}
    >
      <div className={cx('relative aspect-video overflow-hidden', m.info?.hasAlpha ? 'checker' : 'bg-surface-2')}>
        {m.previewUrl ? (
          <img src={m.previewUrl} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-subtle">
            {m.status === 'analyzing' ? <Spinner /> : <KindIcon className="size-6" />}
          </div>
        )}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-md bg-media-scrim px-1.5 py-0.5 text-[11px] font-medium text-on-media tabular">
          <KindIcon className="size-3" />
          {m.kind === 'video' && m.duration ? formatDuration(m.duration) : m.ext.slice(1).toUpperCase()}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-[13px] font-semibold" title={m.name}>
            <button
              type="button"
              onClick={() => (selecting ? onToggle() : onOpen())}
              className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
            >
              {m.name}
            </button>
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted tabular">
            {formatDimensions(m.width, m.height)} ·{' '}
            {m.originalRemovedAt ? (
              <span className="inline-flex items-center gap-1" title="Original deleted">
                <FileX className="size-3" />
                Original deleted
              </span>
            ) : (
              formatBytes(m.sizeBytes)
            )}
          </p>
        </div>
        <div className="mt-auto">
          <Status m={m} />
        </div>
      </div>
      <div className={cx('absolute top-2.5 left-2.5 z-10 transition-opacity', selecting || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
        <Checkbox checked={selected} onChange={onToggle} label={`Select ${m.name}`} />
      </div>
    </article>
  );
}

export function MediaGridSkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-line bg-surface">
          <Skeleton className="aspect-video rounded-none" />
          <div className="space-y-2.5 p-3.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="mt-4 h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MediaGrid({ items, selected, onToggle, onOpen }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4">
      {items.map(m => (
        <MediaCard
          key={m.id}
          m={m}
          selected={selected.has(m.id)}
          selecting={selected.size > 0}
          dragIds={() => (selected.has(m.id) ? [...selected] : [m.id])}
          onToggle={() => onToggle(m.id)}
          onOpen={() => onOpen(m.id)}
        />
      ))}
    </div>
  );
}
