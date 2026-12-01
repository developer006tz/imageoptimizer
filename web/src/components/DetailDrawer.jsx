import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleAlert, Clock, Columns2, Download, EllipsisVertical, Eye, FileX, Film, FolderOpen, ImageIcon, Play, RotateCw, Sparkles, Trash2, X,
} from 'lucide-react';
import {
  Button, ButtonLink, DetailTable, IconButton, Menu, Modal, ProgressBar, Spinner, StatusChip, cx, useConfirm, useFocusTrap,
} from './ui';
import PresetPicker from './PresetPicker';
import { summarize } from './MediaGrid';
import { folderPath } from './Folders';
import { useAction, useStore } from '../lib/store';
import { api, fileUrl } from '../lib/api';
import {
  FORMAT_LABEL, etaSeconds, formatBytes, formatDate, formatDimensions, formatDuration, formatEta, formatSavings, plural,
} from '../lib/format';

const PRESET_ORDER = ['1080p', '720p', '480p', '1900w', '1600w', '960w', '480w'];
const rank = p => (PRESET_ORDER.includes(p) ? PRESET_ORDER.indexOf(p) : 99);
const sortVariants = list => [...list].sort((a, b) => rank(a.preset) - rank(b.preset) || a.format.localeCompare(b.format));
const variantLabel = v => `${v.preset} ${FORMAT_LABEL[v.format]}`;

function SourceTabs({ sources, current, onChange }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Preview source">
      {sources.map(s => (
        <button
          key={s.id}
          type="button"
          aria-pressed={current === s.id}
          onClick={() => onChange(s.id)}
          className={cx(
            'flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
            current === s.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-fg',
          )}
        >
          {s.label}
          <span className="font-normal opacity-70 tabular">{formatBytes(s.size)}</span>
        </button>
      ))}
    </div>
  );
}

function VideoPreview({ m, sources, current, onChange }) {
  const ref = useRef(null);
  const resume = useRef(null);
  const [error, setError] = useState(null);
  const src = sources.find(s => s.id === current) || sources[0];

  const switchTo = id => {
    const el = ref.current;
    if (el) resume.current = { time: el.currentTime, playing: !el.paused };
    setError(null);
    onChange(id);
  };
  const onLoaded = () => {
    const el = ref.current;
    if (el && resume.current) {
      el.currentTime = resume.current.time;
      if (resume.current.playing) el.play().catch(() => {});
      resume.current = null;
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-line bg-media-bg">
        <video
          key={src.url}
          ref={ref}
          src={src.url}
          poster={m.previewUrl || undefined}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={onLoaded}
          onError={() =>
            setError(src.format === 'av1'
              ? "This browser can't play AV1. Preview the H.264 version or download the file."
              : "This browser can't play this file. Download it to watch.")}
          className="aspect-video w-full bg-media-bg"
        />
        {error && (
          <p role="alert" className="absolute inset-x-3 bottom-14 rounded-lg bg-media-scrim px-3 py-2 text-xs text-on-media">
            {error}
          </p>
        )}
      </div>
      <SourceTabs sources={sources} current={src.id} onChange={switchTo} />
    </div>
  );
}

function CompareSlider({ original, version, label }) {
  const [split, setSplit] = useState(50);
  const box = useRef(null);
  const dragging = useRef(false);

  const fromPointer = e => {
    const r = box.current.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-ew-resize touch-none select-none"
      onPointerDown={e => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={e => dragging.current && fromPointer(e)}
      onPointerUp={() => {
        dragging.current = false;
      }}
    >
      <img src={original} alt="Original" draggable={false} className="absolute inset-0 h-full w-full object-contain" />
      <img src={version} alt={label} draggable={false} className="absolute inset-0 h-full w-full object-contain" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
      <div
        role="slider"
        tabIndex={0}
        aria-label="Compare original and version"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split)}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft') setSplit(s => Math.max(0, s - 5));
          if (e.key === 'ArrowRight') setSplit(s => Math.min(100, s + 5));
        }}
        className="group/handle absolute inset-y-0 w-0.5 bg-media-handle outline-none"
        style={{ left: `calc(${split}% - 1px)` }}
      >
        <span className="absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-media-handle text-media-bg shadow-md ring-accent group-focus-visible/handle:ring-2">
          <Columns2 className="size-3.5" />
        </span>
      </div>
      <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-md bg-media-scrim px-1.5 py-0.5 text-[11px] font-medium text-on-media">Original</span>
      <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-md bg-media-scrim px-1.5 py-0.5 text-[11px] font-medium text-on-media">{label}</span>
    </div>
  );
}

function ImagePreview({ m, sources, current, onChange }) {
  const [compare, setCompare] = useState(true);
  const [broken, setBroken] = useState(false);
  const src = sources.find(s => s.id === current) || sources[0];
  const canCompare = src.id !== 'original' && sources[0].id === 'original';

  return (
    <div className="space-y-3">
      <div className={cx('relative aspect-[4/3] overflow-hidden rounded-xl border border-line', m.info?.hasAlpha ? 'checker' : 'bg-surface-2')}>
        {compare && canCompare ? (
          <CompareSlider original={sources[0].url} version={src.url} label={src.label} />
        ) : (
          <img
            src={src.url}
            alt={src.label}
            draggable={false}
            className="absolute inset-0 h-full w-full object-contain"
            onError={() => src.id === 'original' && setBroken(true)}
          />
        )}
        {broken && src.id === 'original' && (
          <p role="alert" className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-muted">
            This browser can't show the original format. Download it to view.
          </p>
        )}
      </div>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SourceTabs sources={sources} current={src.id} onChange={onChange} />
        </div>
        {canCompare && (
          <Button size="xs" variant={compare ? 'primary' : 'secondary'} icon={Columns2} aria-pressed={compare} onClick={() => setCompare(c => !c)}>
            Compare
          </Button>
        )}
      </div>
    </div>
  );
}

function VariantStatus({ v }) {
  if (v.status === 'done') return <StatusChip tone="success">Ready</StatusChip>;
  if (v.status === 'queued') return <StatusChip icon={Clock}>Queued</StatusChip>;
  if (v.status === 'failed') return <StatusChip tone="danger" icon={CircleAlert}>Failed</StatusChip>;
  return (
    <div className="flex min-w-28 items-center gap-2">
      <ProgressBar value={v.progress} className="flex-1" label={`${variantLabel(v)} progress`} />
      <span className="w-9 text-right text-xs font-medium text-accent tabular">{Math.floor(v.progress * 100)}%</span>
    </div>
  );
}

function VersionsTable({ m, variants, current, onPreview, allowReveal }) {
  const canRetry = Boolean(m.originalUrl);
  const run = useAction();
  const confirm = useConfirm();
  const [why, setWhy] = useState(null);

  const remove = async v => {
    const running = v.status === 'processing';
    if (v.status === 'done' || running) {
      const ok = await confirm({
        title: running ? `Stop encoding ${variantLabel(v)}?` : `Delete ${variantLabel(v)}?`,
        body: running
          ? `Encoding is ${Math.floor(v.progress * 100)}% done. That work will be lost.`
          : `${v.fileName}, ${formatBytes(v.sizeBytes)}, will be permanently deleted from disk.`,
        confirmLabel: running ? 'Stop encoding' : 'Delete version',
        cancelLabel: running ? 'Keep encoding' : 'Cancel',
        danger: true,
      });
      if (!ok) return;
    }
    await run(() => api.deleteVariant(v.id), {
      success: v.status === 'done' ? 'Version deleted' : 'Removed from queue',
      error: "Couldn't remove the version. Try again.",
    });
  };

  const retry = v => run(() => api.retryVariant(v.id), { error: "Couldn't retry. Try again." });

  return (
    <>
      <div className="overflow-x-auto">
        <table className="data-table w-full min-w-[760px] text-[13px]">
          <thead>
            <tr>
              <th className="w-12">S/N</th>
              <th>Size</th>
              <th>Format</th>
              <th>Dimensions</th>
              <th>File size</th>
              <th>Saved</th>
              <th>Time</th>
              <th>Status</th>
              <th className="w-28">Actions</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => {
              const done = v.status === 'done';
              const time = done && v.startedAt && v.finishedAt
                ? formatDuration((v.finishedAt - v.startedAt) / 1000)
                : (v.status === 'processing' && formatEta(etaSeconds(v))) || '-';
              return (
                <tr key={v.id} className={cx(current === v.id && 'bg-accent-soft')}>
                  <td className="text-muted tabular">{i + 1}</td>
                  <td className="font-semibold tabular">{v.preset}</td>
                  <td>{FORMAT_LABEL[v.format]}</td>
                  <td className="tabular">{done ? formatDimensions(v.width, v.height) : '-'}</td>
                  <td className="tabular">{done ? formatBytes(v.sizeBytes) : '-'}</td>
                  <td className={cx('tabular', done && 'text-success')}>{done ? formatSavings(m.sizeBytes, v.sizeBytes) : '-'}</td>
                  <td className="text-muted tabular">{time}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <VariantStatus v={v} />
                      {v.status === 'failed' && (
                        <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => setWhy(v)}>
                          See why
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="flex items-center">
                      {done && (
                        <>
                          <IconButton icon={m.kind === 'video' ? Play : Eye} label={`Preview ${variantLabel(v)}`} tone={current === v.id ? 'accent' : 'default'} onClick={() => onPreview(v.id)} />
                          <IconButton as="a" icon={Download} label={`Download ${variantLabel(v)}`} href={fileUrl(v.url, true)} download />
                          <Menu
                            icon={EllipsisVertical}
                            label={`More actions for ${variantLabel(v)}`}
                            items={[
                              allowReveal && { label: 'Show in folder', icon: FolderOpen, onClick: () => run(() => api.reveal(m.id, v.id), { error: "Couldn't open the folder" }) },
                              { label: 'Delete version', icon: Trash2, danger: true, onClick: () => remove(v) },
                            ]}
                          />
                        </>
                      )}
                      {v.status === 'failed' && (
                        <>
                          {canRetry && <IconButton icon={RotateCw} label={`Retry ${variantLabel(v)}`} onClick={() => retry(v)} />}
                          <IconButton icon={Trash2} tone="danger" label={`Delete ${variantLabel(v)}`} onClick={() => remove(v)} />
                        </>
                      )}
                      {(v.status === 'queued' || v.status === 'processing') && (
                        <IconButton
                          icon={X}
                          tone="danger"
                          label={v.status === 'queued' ? `Remove ${variantLabel(v)} from queue` : `Stop encoding ${variantLabel(v)}`}
                          onClick={() => remove(v)}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Modal
        open={Boolean(why)}
        onClose={() => setWhy(null)}
        title={why ? `Why ${variantLabel(why)} failed` : ''}
        footer={
          <>
            <Button size="sm" onClick={() => setWhy(null)}>Close</Button>
            {canRetry && (
              <Button size="sm" variant="primary" icon={RotateCw} onClick={() => {
                retry(why);
                setWhy(null);
              }}>
                {why ? `Retry ${variantLabel(why)}` : 'Retry'}
              </Button>
            )}
          </>
        }
      >
        <p className="font-mono text-xs break-all text-muted">{why?.error}</p>
      </Modal>
    </>
  );
}

function GeneratePanel({ m, config }) {
  const run = useAction();
  const existing = useMemo(() => new Set(m.variants.filter(v => v.status !== 'failed').map(v => `${v.preset}:${v.format}`)), [m.variants]);
  const [value, setValue] = useState({ presets: [], formats: config[m.kind].formats.map(f => f.name) });
  const [busy, setBusy] = useState(false);
  const newCount = value.presets.reduce((n, p) => n + value.formats.filter(f => !existing.has(`${p}:${f}`)).length, 0);

  const submit = async () => {
    setBusy(true);
    const created = await run(() => api.generate(m.id, value.presets, value.formats), { error: "Couldn't start. Try again." });
    setBusy(false);
    if (created) setValue(v => ({ ...v, presets: [] }));
  };

  return (
    <section aria-labelledby="generate-title" className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 id="generate-title" className="text-[13px] font-semibold">Generate versions</h3>
        <Button size="sm" variant="primary" icon={Sparkles} disabled={!newCount} loading={busy} onClick={submit}>
          {newCount ? `Generate ${plural(newCount, 'version')}` : 'Generate versions'}
        </Button>
      </div>
      <div className="p-4">
        <PresetPicker kind={m.kind} config={config} value={value} onChange={setValue} available={m.options.presets} existing={existing} />
      </div>
    </section>
  );
}

function factRows(m, config, folders) {
  const location = folderPath(folders, m.folderId).map(f => f.name);
  const common = [
    { label: 'File name', value: <span className="break-all">{m.name}</span> },
    { label: 'Location', value: ['All files', ...location].join(' / ') },
    { label: 'Original size', value: formatBytes(m.sizeBytes) },
    { label: 'Original file', value: m.originalRemovedAt ? `Deleted ${formatDate(m.originalRemovedAt)}` : 'Kept' },
    { label: 'Dimensions', value: formatDimensions(m.width, m.height) },
  ];
  const tail = [
    { label: 'Added', value: formatDate(m.createdAt) },
    config.mediaDir && { label: 'Folder', value: <span className="font-mono text-xs break-all">{`${config.mediaDir}/${m.folder}`}</span> },
  ];
  if (m.kind === 'video') {
    return [
      ...common,
      { label: 'Duration', value: formatDuration(m.duration) },
      { label: 'Frame rate', value: m.fps ? `${Math.round(m.fps * 100) / 100} fps` : '-' },
      { label: 'Video codec', value: (m.info.videoCodec || '-').toUpperCase() },
      { label: 'Audio', value: m.info.hasAudio ? (m.info.audioCodec || '').toUpperCase() : 'None' },
      { label: 'Bitrate', value: m.info.bitrate ? `${(m.info.bitrate / 1e6).toFixed(1)} Mbps` : '-' },
      { label: 'Dynamic range', value: m.info.isHdr ? 'HDR, versions are SDR' : 'SDR' },
      ...tail,
    ];
  }
  return [
    ...common,
    { label: 'Format', value: (m.info.format || m.ext.slice(1)).toUpperCase() },
    { label: 'Transparency', value: m.info.hasAlpha ? 'Yes' : 'No' },
    { label: 'Animated', value: m.info.animated ? 'Yes, versions keep the first frame' : 'No' },
    ...tail,
  ];
}

export default function DetailDrawer({ mediaId, onClose }) {
  const { state } = useStore();
  const run = useAction();
  const confirm = useConfirm();
  const panel = useRef(null);
  const m = state.media[mediaId];
  const [current, setCurrent] = useState('original');

  useFocusTrap(panel, Boolean(m), onClose);
  useEffect(() => setCurrent('original'), [mediaId]);
  useEffect(() => {
    if (state.ready && !m) onClose();
  }, [m, state.ready, onClose]);

  const variants = useMemo(() => (m ? sortVariants(m.variants) : []), [m]);
  if (!m) return null;

  const s = summarize(m);
  const sources = [
    ...(m.originalUrl ? [{ id: 'original', label: 'Original', url: m.originalUrl, size: m.sizeBytes }] : []),
    ...variants.filter(v => v.status === 'done').map(v => ({ id: v.id, label: variantLabel(v), url: v.url, size: v.sizeBytes, format: v.format })),
  ];
  const currentId = sources.some(x => x.id === current) ? current : sources[0]?.id;
  const canDeleteOriginal = Boolean(m.originalUrl) && m.status !== 'analyzing';

  const deleteOriginal = async () => {
    const ok = await confirm({
      title: `Delete the original of ${m.name}?`,
      body: [
        `This frees ${formatBytes(m.sizeBytes)}.`,
        s.done.length ? `The ${plural(s.done.length, 'finished version')} stay.` : 'There are no finished versions, so only the preview will remain.',
        s.busy ? 'Encodes in progress will be stopped.' : '',
        'To make new versions later, upload the original again.',
      ].filter(Boolean).join(' '),
      confirmLabel: `Delete original, free ${formatBytes(m.sizeBytes)}`,
      danger: true,
    });
    if (ok) await run(() => api.deleteOriginal(m.id), { success: `Freed ${formatBytes(m.sizeBytes)}`, error: "Couldn't delete the original. Try again." });
  };
  const KindIcon = m.kind === 'video' ? Film : ImageIcon;

  const deleteAll = async () => {
    const ok = await confirm({
      title: `Delete ${m.name}?`,
      body: m.originalUrl
        ? `The original${s.done.length ? ` and ${plural(s.done.length, 'version')}` : ''}, ${formatBytes(m.sizeBytes + s.versionBytes)} in total, will be permanently deleted from disk.${s.busy ? ' Running encodes will be stopped.' : ''}`
        : `${plural(s.done.length, 'version')}, ${formatBytes(s.versionBytes)} in total, will be permanently deleted from disk.`,
      confirmLabel: m.originalUrl ? 'Delete original and versions' : 'Delete everything',
      danger: true,
    });
    if (ok) await run(() => api.deleteMedia(m.id), { success: `${m.name} deleted`, error: "Couldn't delete. Try again." });
  };

  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="animate-fade-in absolute inset-0 bg-overlay" onClick={onClose} />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
        className="animate-slide-in relative flex h-full w-full max-w-[920px] flex-col border-l border-line bg-bg shadow-panel outline-none"
      >
        <div className="flex items-center gap-3 border-b border-line bg-surface px-5 py-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
            <KindIcon className="size-4" />
          </span>
          <h2 id="drawer-title" className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-tight" title={m.name}>{m.name}</h2>
          <div className="flex shrink-0 items-center gap-1.5">
            {state.config.allowReveal && (
              <Button size="sm" icon={FolderOpen} onClick={() => run(() => api.reveal(m.id), { error: "Couldn't open the folder" })} aria-label="Show in folder">
                <span className="hidden sm:inline">Show in folder</span>
              </Button>
            )}
            {m.originalUrl && (
              <ButtonLink size="sm" icon={Download} href={fileUrl(m.originalUrl, true)} download aria-label="Download original">
                <span className="hidden sm:inline">Download original</span>
              </ButtonLink>
            )}
            {canDeleteOriginal && (
              <Button
                size="sm"
                icon={FileX}
                onClick={deleteOriginal}
                aria-label="Delete original"
              >
                <span className="hidden sm:inline">Delete original</span>
              </Button>
            )}
            <IconButton icon={Trash2} tone="danger" label="Delete everything" onClick={deleteAll} />
            <span className="mx-1 h-5 w-px bg-line" />
            <IconButton icon={X} label="Close" onClick={onClose} />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-6 p-5">
            {m.status === 'analyzing' && (
              <div className="flex flex-col items-center py-24 text-[13px] text-muted">
                <Spinner className="size-6" />
                <p className="mt-3">Reading the file</p>
              </div>
            )}

            {m.status === 'error' && (
              <div className="flex flex-col items-center py-20 text-center">
                <CircleAlert className="size-8 text-danger" />
                <p role="alert" className="mt-3 text-[13px] font-medium">This file couldn't be read. Delete it and upload a working copy.</p>
                <p className="mt-2 max-w-md font-mono text-xs break-all text-muted">{m.error}</p>
                <Button className="mt-5" size="sm" variant="danger" icon={Trash2} onClick={deleteAll}>Delete file</Button>
              </div>
            )}

            {m.status === 'ready' && (
              <>
                {!sources.length ? (
                  <div className="flex flex-col items-center rounded-xl border border-line bg-surface px-4 py-16 text-center">
                    <FileX className="size-7 text-subtle" />
                    <p className="mt-3 text-[13px] font-medium">No files left</p>
                    <p className="mt-1 text-xs text-muted">The original and all versions were deleted.</p>
                  </div>
                ) : m.kind === 'video' ? (
                  <VideoPreview m={m} sources={sources} current={currentId} onChange={setCurrent} />
                ) : (
                  <ImagePreview m={m} sources={sources} current={currentId} onChange={setCurrent} />
                )}

                <section aria-labelledby="versions-title">
                  <h3 id="versions-title" className="mb-3 text-[13px] font-semibold">
                    Versions <span className="font-normal text-muted tabular">{variants.length}</span>
                  </h3>
                  {variants.length ? (
                    <VersionsTable m={m} variants={variants} current={currentId} onPreview={setCurrent} allowReveal={state.config.allowReveal} />
                  ) : (
                    <p className="rounded-xl border border-line bg-surface px-4 py-8 text-center text-[13px] text-muted">
                      {m.originalUrl ? 'No versions yet, generate them below' : 'No versions'}
                    </p>
                  )}
                </section>

                {m.originalUrl && <GeneratePanel m={m} config={state.config} />}

                <section aria-labelledby="details-title">
                  <h3 id="details-title" className="mb-3 text-[13px] font-semibold">Details</h3>
                  <DetailTable rows={factRows(m, state.config, state.folders)} />
                </section>
              </>
            )}
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
