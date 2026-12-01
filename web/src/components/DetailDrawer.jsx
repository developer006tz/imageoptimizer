import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleAlert, Clock, Columns2, Timer, Download, Eye, Film, FolderOpen, ImageIcon, Play, RotateCw, Sparkles, Trash2, TriangleAlert, X,
} from 'lucide-react';
import { Badge, Button, ButtonLink, IconButton, ProgressBar, Spinner, cx, useConfirm } from './ui';
import PresetPicker from './PresetPicker';
import { summarize } from './MediaGrid';
import { useAction, useStore } from '../lib/store';
import { api, fileUrl } from '../lib/api';
import {
  FORMAT_LABEL, etaSeconds, formatBytes, formatDimensions, formatDuration, formatEta, formatRelative, formatSavings,
} from '../lib/format';

const PRESET_ORDER = ['1080p', '720p', '480p', '1900w', '1600w', '960w', '480w'];
const sortVariants = list =>
  [...list].sort((a, b) => {
    const pa = PRESET_ORDER.indexOf(a.preset);
    const pb = PRESET_ORDER.indexOf(b.preset);
    return pa === pb ? a.format.localeCompare(b.format) : (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
  });

const variantLabel = v => `${v.preset} · ${FORMAT_LABEL[v.format]}`;

// ----------------------------------------------------------------------------
// Preview
// ----------------------------------------------------------------------------

function SourceTabs({ sources, current, onChange }) {
  return (
    <div className="flex flex-wrap gap-1">
      {sources.map(s => (
        <button
          key={s.id}
          type="button"
          onClick={() => onChange(s.id)}
          className={cx(
            'flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
            current === s.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-fg',
          )}
        >
          {s.label}
          {s.size != null && <span className="font-normal opacity-70 tabular">{formatBytes(s.size)}</span>}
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

  // Keep playback position when switching between original and versions.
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
      <div className="relative overflow-hidden rounded-xl border border-line bg-black">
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
              ? "This browser can't play AV1 video. Download the file, or preview the H.264 version."
              : "This video can't be played in the browser. You can still download it.")}
          className="aspect-video w-full bg-black"
        />
        {error && (
          <div className="absolute inset-x-3 bottom-14 flex items-start gap-2 rounded-lg bg-black/80 px-3 py-2 text-xs text-white backdrop-blur">
            <TriangleAlert className="mt-px size-3.5 shrink-0 text-amber-300" /> {error}
          </div>
        )}
      </div>
      <SourceTabs sources={sources} current={src.id} onChange={switchTo} />
    </div>
  );
}

function ImagePreview({ m, sources, current, onChange }) {
  const [compare, setCompare] = useState(true);
  const [split, setSplit] = useState(50);
  const [broken, setBroken] = useState(false);
  const src = sources.find(s => s.id === current) || sources[0];
  const canCompare = src.id !== 'original';
  const original = sources[0];

  return (
    <div className="space-y-3">
      <div className={cx('relative overflow-hidden rounded-xl border border-line', m.info?.hasAlpha ? 'checker' : 'bg-surface-2')}>
        <div className="relative aspect-[4/3] w-full select-none">
          {compare && canCompare ? (
            <>
              <img src={original.url} alt="Original" draggable={false} className="absolute inset-0 h-full w-full object-contain" onError={() => setBroken(true)} />
              <img
                src={src.url}
                alt={src.label}
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain"
                style={{ clipPath: `inset(0 0 0 ${split}%)` }}
              />
              <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.2)]" style={{ left: `calc(${split}% - 1px)` }}>
                <div className="absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-md">
                  <Columns2 className="size-3.5" />
                </div>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="0.5"
                value={split}
                onChange={e => setSplit(Number(e.target.value))}
                aria-label="Compare original and version"
                className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
              />
              <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">Original</span>
              <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">{src.label}</span>
            </>
          ) : (
            <img src={src.url} alt={src.label} draggable={false} className="absolute inset-0 h-full w-full object-contain" onError={() => src.id === 'original' && setBroken(true)} />
          )}
          {broken && src.id === 'original' && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-muted">
              This browser can't display the original format. Download it to view.
            </div>
          )}
        </div>
      </div>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SourceTabs sources={sources} current={src.id} onChange={onChange} />
        </div>
        {canCompare && (
          <Button size="xs" variant={compare ? 'primary' : 'secondary'} icon={Columns2} onClick={() => setCompare(c => !c)}>
            Compare
          </Button>
        )}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Versions
// ----------------------------------------------------------------------------

function VersionRow({ m, v, previewing, onPreview, allowReveal }) {
  const run = useAction();
  const confirm = useConfirm();
  const eta = formatEta(etaSeconds(v));

  const remove = async () => {
    if (v.status === 'done') {
      const ok = await confirm({
        title: `Delete ${variantLabel(v)}?`,
        body: <>The file <span className="font-medium text-fg">{v.fileName}</span> ({formatBytes(v.sizeBytes)}) will be permanently deleted from disk. You can generate it again later.</>,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
    }
    await run(() => api.deleteVariant(v.id), {
      success: v.status === 'done' ? 'Version deleted' : 'Canceled',
      error: "Couldn't delete version",
    });
  };

  return (
    <li className={cx('flex items-center gap-3 px-4 py-3 transition-colors', previewing && 'bg-accent-soft/50')}>
      <div className="w-24 shrink-0">
        <div className="text-[13px] font-semibold tabular">{v.preset}</div>
        <div className="text-xs text-muted">{FORMAT_LABEL[v.format]}</div>
      </div>

      <div className="min-w-0 flex-1">
        {v.status === 'done' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted tabular">
            <span className="text-[13px] font-medium text-fg">{formatBytes(v.sizeBytes)}</span>
            <Badge tone="success">{formatSavings(m.sizeBytes, v.sizeBytes)}</Badge>
            <span>{formatDimensions(v.width, v.height)}</span>
            {v.startedAt && v.finishedAt && (
              <span className="flex items-center gap-1 text-subtle" title="Encoding time">
                <Timer className="size-3" />
                {formatDuration((v.finishedAt - v.startedAt) / 1000)}
              </span>
            )}
          </div>
        )}
        {v.status === 'processing' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-accent">Encoding… {Math.floor(v.progress * 100)}%</span>
              <span className="text-muted">{eta || 'estimating…'}</span>
            </div>
            <ProgressBar value={v.progress} />
          </div>
        )}
        {v.status === 'queued' && (
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Clock className="size-3.5" /> Waiting in queue
          </div>
        )}
        {v.status === 'failed' && (
          <div className="flex items-start gap-1.5 text-xs text-danger">
            <CircleAlert className="mt-px size-3.5 shrink-0" />
            <span className="line-clamp-2 break-all" title={v.error}>{v.error || 'Failed'}</span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {v.status === 'done' && (
          <>
            <IconButton
              icon={m.kind === 'video' ? Play : Eye}
              label="Preview"
              onClick={() => onPreview(v.id)}
              className={previewing ? 'text-accent' : undefined}
            />
            <a
              href={fileUrl(v.url, true)}
              download
              title="Download"
              aria-label="Download"
              className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <Download className="size-4" />
            </a>
            {allowReveal && (
              <IconButton icon={FolderOpen} label="Show in folder" onClick={() => run(() => api.reveal(m.id, v.id), { error: "Couldn't open folder" })} />
            )}
          </>
        )}
        {v.status === 'failed' && (
          <IconButton icon={RotateCw} label="Retry" onClick={() => run(() => api.retryVariant(v.id), { error: "Couldn't retry" })} />
        )}
        <IconButton
          icon={v.status === 'processing' || v.status === 'queued' ? X : Trash2}
          label={v.status === 'processing' || v.status === 'queued' ? 'Cancel' : 'Delete'}
          variant="danger-ghost"
          onClick={remove}
        />
      </div>
    </li>
  );
}

function GeneratePanel({ m, config }) {
  const run = useAction();
  const existing = useMemo(
    () => new Set(m.variants.filter(v => v.status !== 'failed').map(v => `${v.preset}:${v.format}`)),
    [m.variants],
  );
  const [value, setValue] = useState({ presets: [], formats: config[m.kind].formats.map(f => f.name) });
  const [busy, setBusy] = useState(false);

  const newCount = value.presets.reduce(
    (n, p) => n + value.formats.filter(f => !existing.has(`${p}:${f}`)).length,
    0,
  );

  const submit = async () => {
    setBusy(true);
    const created = await run(() => api.generate(m.id, value.presets, value.formats), { error: "Couldn't start" });
    setBusy(false);
    if (created) setValue(v => ({ ...v, presets: [] }));
  };

  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h3 className="text-[13px] font-semibold">Generate versions</h3>
          <p className="text-xs text-muted">Pick sizes and formats. Existing versions are skipped.</p>
        </div>
        <Button size="sm" variant="primary" icon={Sparkles} disabled={!newCount} loading={busy} onClick={submit}>
          {newCount ? `Generate ${newCount}` : 'Generate'}
        </Button>
      </div>
      <div className="p-4">
        <PresetPicker kind={m.kind} config={config} value={value} onChange={setValue} available={m.options.presets} existing={existing} />
      </div>
    </section>
  );
}

// ----------------------------------------------------------------------------
// Drawer
// ----------------------------------------------------------------------------

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-subtle uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-[13px] font-medium tabular">{children}</dd>
    </div>
  );
}

export default function DetailDrawer({ mediaId, onClose }) {
  const { state } = useStore();
  const run = useAction();
  const confirm = useConfirm();
  const m = mediaId ? state.media[mediaId] : null;
  const [current, setCurrent] = useState('original');

  useEffect(() => setCurrent('original'), [mediaId]);
  useEffect(() => {
    if (!mediaId) return undefined;
    const onKey = e => e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mediaId, onClose]);
  // Closed automatically if the media is deleted (here or in another tab).
  useEffect(() => {
    if (mediaId && state.ready && !m) onClose();
  }, [mediaId, m, state.ready, onClose]);

  const variants = useMemo(() => (m ? sortVariants(m.variants) : []), [m]);
  if (!m) return null;

  const s = summarize(m);
  const sources = [
    { id: 'original', label: 'Original', url: m.originalUrl, size: m.sizeBytes },
    ...variants.filter(v => v.status === 'done').map(v => ({ id: v.id, label: variantLabel(v), url: v.url, size: v.sizeBytes, format: v.format })),
  ];
  const currentId = sources.some(x => x.id === current) ? current : 'original';
  const KindIcon = m.kind === 'video' ? Film : ImageIcon;

  const deleteAll = async () => {
    const ok = await confirm({
      title: `Delete ${m.name}?`,
      body: (
        <>
          This permanently deletes the original
          {s.done.length ? ` and ${s.done.length} version${s.done.length > 1 ? 's' : ''}` : ''} (
          <span className="font-medium text-fg">{formatBytes(m.sizeBytes + s.versionBytes)}</span>) from disk.
          {s.busy && ' Running encodes will be stopped.'} This can't be undone.
        </>
      ),
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (ok) await run(() => api.deleteMedia(m.id), { success: `${m.name} deleted`, error: "Couldn't delete" });
  };

  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="animate-fade-in absolute inset-0 bg-[var(--overlay)]" onClick={onClose} />
      <aside className="animate-slide-in relative flex h-full w-full max-w-[880px] flex-col border-l border-line bg-bg shadow-panel">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-line bg-surface px-5 py-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
            <KindIcon className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold tracking-tight" title={m.name}>{m.name}</h2>
            <p className="truncate text-xs text-muted tabular">
              {formatBytes(m.sizeBytes)} · {formatDimensions(m.width, m.height)}
              {m.duration ? ` · ${formatDuration(m.duration)}` : ''} · added {formatRelative(m.createdAt)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {state.config.allowReveal && (
              <Button size="sm" icon={FolderOpen} onClick={() => run(() => api.reveal(m.id), { error: "Couldn't open folder" })}>
                <span className="hidden sm:inline">Show in folder</span>
              </Button>
            )}
            <ButtonLink size="sm" icon={Download} href={fileUrl(m.originalUrl, true)} download title="Download original">
              <span className="hidden sm:inline">Original</span>
            </ButtonLink>
            <IconButton icon={Trash2} label="Delete original and all versions" variant="danger-ghost" onClick={deleteAll} />
            <div className="mx-1 h-5 w-px bg-line" />
            <IconButton icon={X} label="Close (Esc)" onClick={onClose} />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-5 p-5">
            {m.status === 'analyzing' && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-line bg-surface py-16 text-[13px] text-muted">
                <Spinner /> Analyzing file…
              </div>
            )}
            {m.status === 'error' && (
              <div className="flex gap-2.5 rounded-xl border border-line bg-danger-soft px-4 py-3 text-[13px] text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <div>
                  <div className="font-medium">This file couldn't be read</div>
                  <div className="mt-0.5 text-xs break-all opacity-90">{m.error}</div>
                </div>
              </div>
            )}

            {m.status === 'ready' && (
              <>
                {m.kind === 'video' ? (
                  <VideoPreview m={m} sources={sources} current={currentId} onChange={setCurrent} />
                ) : (
                  <ImagePreview m={m} sources={sources} current={currentId} onChange={setCurrent} />
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3.5 sm:grid-cols-4">
                  {m.kind === 'video' ? (
                    <>
                      <Fact label="Codec">{(m.info.videoCodec || '—').toUpperCase()}</Fact>
                      <Fact label="Frame rate">{m.fps ? `${Math.round(m.fps * 100) / 100} fps` : '—'}</Fact>
                      <Fact label="Audio">{m.info.hasAudio ? (m.info.audioCodec || '').toUpperCase() : 'None'}</Fact>
                      <Fact label="Bitrate">{m.info.bitrate ? `${(m.info.bitrate / 1e6).toFixed(1)} Mbps` : '—'}</Fact>
                    </>
                  ) : (
                    <>
                      <Fact label="Format">{(m.info.format || m.ext.slice(1)).toUpperCase()}</Fact>
                      <Fact label="Transparency">{m.info.hasAlpha ? 'Yes' : 'No'}</Fact>
                      <Fact label="Megapixels">{m.width && m.height ? ((m.width * m.height) / 1e6).toFixed(1) : '—'}</Fact>
                      <Fact label="Saved so far">
                        {s.smallest != null ? formatSavings(m.sizeBytes, s.smallest) : '—'}
                      </Fact>
                    </>
                  )}
                </dl>

                {m.info.isHdr && (
                  <div className="flex gap-2 rounded-lg border border-line bg-warning-soft px-3 py-2.5 text-xs text-warning">
                    <TriangleAlert className="mt-px size-3.5 shrink-0" />
                    This is an HDR video. Versions are SDR and colors may look slightly washed out.
                  </div>
                )}
                {m.info.animated && (
                  <div className="flex gap-2 rounded-lg border border-line bg-warning-soft px-3 py-2.5 text-xs text-warning">
                    <TriangleAlert className="mt-px size-3.5 shrink-0" />
                    Animated image: versions keep only the first frame.
                  </div>
                )}

                <section className="overflow-hidden rounded-xl border border-line bg-surface">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <div>
                      <h3 className="text-[13px] font-semibold">Versions</h3>
                      <p className="text-xs text-muted tabular">
                        {s.done.length} ready{s.versionBytes ? ` · ${formatBytes(s.versionBytes)}` : ''}
                        {s.busy ? ` · ${s.processing.length + s.queued.length} in progress` : ''}
                        {s.failed.length ? ` · ${s.failed.length} failed` : ''}
                      </p>
                    </div>
                  </div>
                  {variants.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[13px] text-muted">No versions yet. Generate some below.</div>
                  ) : (
                    <ul className="divide-y divide-line">
                      {variants.map(v => (
                        <VersionRow
                          key={v.id}
                          m={m}
                          v={v}
                          previewing={currentId === v.id}
                          onPreview={setCurrent}
                          allowReveal={state.config.allowReveal}
                        />
                      ))}
                    </ul>
                  )}
                </section>

                <GeneratePanel m={m} config={state.config} />

                {state.config.mediaDir && (
                  <p className="truncate px-1 text-xs text-subtle" title={`${state.config.mediaDir}/${m.folder}`}>
                    Stored in <span className="font-mono">{state.config.mediaDir}/{m.folder}</span>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
