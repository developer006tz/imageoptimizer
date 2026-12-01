import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloudUpload, Film, ImageIcon, SearchX, Trash2, WifiOff } from 'lucide-react';
import Header from './components/Header';
import MediaGrid from './components/MediaGrid';
import DetailDrawer from './components/DetailDrawer';
import UploadDialog from './components/UploadDialog';
import { DropOverlay, Toaster, UploadTray } from './components/Overlays';
import { Button, Checkbox, Spinner, useConfirm } from './components/ui';
import { useAction, useStore } from './lib/store';
import { api } from './lib/api';
import { formatBytes } from './lib/format';

const SORTS = {
  newest: { label: 'Newest first', fn: (a, b) => b.createdAt - a.createdAt },
  oldest: { label: 'Oldest first', fn: (a, b) => a.createdAt - b.createdAt },
  largest: { label: 'Largest first', fn: (a, b) => b.sizeBytes - a.sizeBytes },
  name: { label: 'Name', fn: (a, b) => a.name.localeCompare(b.name) },
};

// The open item lives in the URL (#/media/<id>) so refresh and Back work.
function useOpenMedia() {
  const read = () => (window.location.hash.match(/^#\/media\/([\w-]+)/) || [])[1] || null;
  const [id, setId] = useState(read);
  useEffect(() => {
    const onHash = () => setId(read());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const open = useCallback(next => {
    window.location.hash = `/media/${next}`;
  }, []);
  const close = useCallback(() => {
    if (window.location.hash) history.pushState(null, '', window.location.pathname + window.location.search);
    setId(null);
  }, []);
  return [id, open, close];
}

function EmptyState({ tab, onBrowse }) {
  const what = tab === 'video' ? 'videos' : tab === 'image' ? 'images' : 'videos or images';
  return (
    <button
      type="button"
      onClick={onBrowse}
      className="group mx-auto mt-10 flex w-full max-w-2xl flex-col items-center rounded-3xl border-2 border-dashed border-line bg-surface px-6 py-16 text-center transition-colors hover:border-accent hover:bg-accent-soft/30"
    >
      <div className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent transition-transform group-hover:scale-105">
        <CloudUpload className="size-7" />
      </div>
      <h2 className="mt-5 text-lg font-semibold tracking-tight">Drop {what} here</h2>
      <p className="mt-1.5 max-w-sm text-[13px] text-muted">
        or click to browse. Videos become AV1 and H.264 at 1080p, 720p and 480p; images become WebP and AVIF. You choose exactly which.
      </p>
      <div className="mt-6 flex items-center gap-4 text-xs text-subtle">
        <span className="flex items-center gap-1.5"><Film className="size-3.5" /> MP4, MOV, MKV, WebM, AVI</span>
        <span className="flex items-center gap-1.5"><ImageIcon className="size-3.5" /> JPG, PNG, WebP, AVIF, TIFF</span>
      </div>
    </button>
  );
}

function SelectionBar({ items, selected, setSelected }) {
  const run = useAction();
  const { toast } = useStore();
  const confirm = useConfirm();
  const chosen = items.filter(m => selected.has(m.id));
  const bytes = chosen.reduce(
    (s, m) => s + m.sizeBytes + m.variants.reduce((t, v) => t + (v.status === 'done' ? v.sizeBytes || 0 : 0), 0),
    0,
  );
  const allSelected = items.length > 0 && chosen.length === items.length;

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${chosen.length} item${chosen.length > 1 ? 's' : ''}?`,
      body: (
        <>
          Originals and all their versions (<span className="font-medium text-fg">{formatBytes(bytes)}</span>) will be
          permanently deleted from disk. Running encodes will be stopped. This can't be undone.
        </>
      ),
      confirmLabel: `Delete ${chosen.length}`,
      danger: true,
    });
    if (!ok) return;
    const res = await run(() => api.deleteMany(chosen.map(m => m.id)), { error: "Couldn't delete" });
    if (res) {
      setSelected(new Set());
      toast('success', `Deleted ${res.deleted} item${res.deleted === 1 ? '' : 's'}`, `${formatBytes(bytes)} freed`);
    }
  };

  return (
    <div className="animate-pop-in sticky top-[57px] z-20 mb-4 flex items-center gap-3 rounded-xl border border-accent/40 bg-surface px-3 py-2 shadow-panel">
      <Checkbox
        checked={allSelected}
        indeterminate={!allSelected && chosen.length > 0}
        onChange={() => setSelected(allSelected ? new Set() : new Set(items.map(m => m.id)))}
        label="Select all"
      />
      <span className="text-[13px] font-medium tabular">
        {chosen.length} selected
        <span className="ml-2 font-normal text-muted">{formatBytes(bytes)}</span>
      </span>
      {!allSelected && (
        <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => setSelected(new Set(items.map(m => m.id)))}>
          Select all {items.length}
        </button>
      )}
      <div className="ml-auto flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        <Button size="sm" variant="danger" icon={Trash2} onClick={remove}>Delete</Button>
      </div>
    </div>
  );
}

export default function App() {
  const { state } = useStore();
  const [tab, setTab] = useState(() => localStorage.getItem('tab') || 'all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [selected, setSelected] = useState(() => new Set());
  const [pendingFiles, setPendingFiles] = useState(null);
  const [openId, openMedia, closeMedia] = useOpenMedia();
  const fileInput = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem('tab', tab);
    } catch {
      // ignore
    }
  }, [tab]);

  // Drop deleted items from the selection.
  useEffect(() => {
    setSelected(prev => {
      const next = new Set([...prev].filter(id => state.media[id]));
      return next.size === prev.size ? prev : next;
    });
  }, [state.media]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(state.media)
      .filter(m => tab === 'all' || m.kind === tab)
      .filter(m => !q || m.name.toLowerCase().includes(q))
      .sort(SORTS[sort].fn);
  }, [state.media, tab, query, sort]);

  const browse = () => fileInput.current?.click();
  const onFiles = useCallback(files => setPendingFiles(files), []);
  const toggle = id =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const accept = state.config ? [...state.config.extensions.video, ...state.config.extensions.image].join(',') : undefined;
  const total = Object.keys(state.media).length;

  return (
    <div className="min-h-full">
      <Header tab={tab} onTab={setTab} query={query} onQuery={setQuery} onUpload={browse} onOpenMedia={openMedia} />

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        {!state.ready ? (
          <div className="flex items-center justify-center gap-2 py-32 text-[13px] text-muted">
            {state.connection === 'offline' ? (
              <>
                <WifiOff className="size-4" /> Can't reach the server. Is it running? Retrying…
              </>
            ) : (
              <>
                <Spinner /> Loading…
              </>
            )}
          </div>
        ) : (
          <>
            {selected.size > 0 && <SelectionBar items={items} selected={selected} setSelected={setSelected} />}

            {total > 0 && (
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-[13px] text-muted tabular">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                  {query && ` matching “${query}”`}
                </p>
                <div className="flex items-center gap-2">
                  <select
                    value={sort}
                    onChange={e => setSort(e.target.value)}
                    className="h-8 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg focus:border-accent focus:outline-none"
                    aria-label="Sort"
                  >
                    {Object.entries(SORTS).map(([k, s]) => (
                      <option key={k} value={k}>{s.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {items.length > 0 ? (
              <MediaGrid items={items} selected={selected} onToggle={toggle} onOpen={openMedia} activeId={openId} />
            ) : query ? (
              <div className="flex flex-col items-center py-24 text-center">
                <SearchX className="size-8 text-subtle" />
                <p className="mt-3 text-[13px] text-muted">Nothing matches “{query}”.</p>
              </div>
            ) : (
              <EmptyState tab={tab} onBrowse={browse} />
            )}
          </>
        )}
      </main>

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={e => {
          const files = [...e.target.files];
          e.target.value = '';
          if (files.length) setPendingFiles(files);
        }}
      />

      {state.ready && <DropOverlay onFiles={onFiles} />}
      {state.ready && pendingFiles && <UploadDialog files={pendingFiles} onClose={() => setPendingFiles(null)} />}
      {state.ready && <DetailDrawer mediaId={openId} onClose={closeMedia} />}
      <UploadTray />
      <Toaster />
    </div>
  );
}
