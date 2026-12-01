import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloudUpload, FileX, FolderInput, FolderOpen, FolderPlus, ListChecks, RefreshCw, SearchX, Trash2, WifiOff } from 'lucide-react';
import { Breadcrumbs, FolderGrid, MoveDialog, NameDialog, folderPath, folderTotals, subtreeIds } from './components/Folders';
import Header from './components/Header';
import MediaGrid, { MediaGridSkeleton } from './components/MediaGrid';
import { DropOverlay, Toaster, UploadTray } from './components/Overlays';
import { Button, Checkbox, IconButton, SearchField, Select, Tabs, useConfirm } from './components/ui';
import { useAction, useStore } from './lib/store';
import { api } from './lib/api';
import { formatBytes, plural } from './lib/format';

const DetailDrawer = lazy(() => import('./components/DetailDrawer'));
const UploadDialog = lazy(() => import('./components/UploadDialog'));

const SORTS = {
  newest: { label: 'Newest first', fn: (a, b) => b.createdAt - a.createdAt },
  oldest: { label: 'Oldest first', fn: (a, b) => a.createdAt - b.createdAt },
  largest: { label: 'Largest first', fn: (a, b) => b.sizeBytes - a.sizeBytes },
  name: { label: 'Name', fn: (a, b) => a.name.localeCompare(b.name) },
};
const DEFAULTS = { folder: '', tab: 'all', q: '', sort: 'newest', media: '' };

function readParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    folder: p.get('folder') || '',
    tab: ['all', 'video', 'image'].includes(p.get('tab')) ? p.get('tab') : DEFAULTS.tab,
    q: p.get('q') || '',
    sort: SORTS[p.get('sort')] ? p.get('sort') : DEFAULTS.sort,
    media: p.get('media') || '',
  };
}

function useUrlState() {
  const [params, setParams] = useState(readParams);
  useEffect(() => {
    const onPop = () => setParams(readParams());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const update = useCallback((patch, { push = false } = {}) => {
    setParams(prev => {
      const next = { ...prev, ...patch };
      const search = new URLSearchParams();
      for (const [k, v] of Object.entries(next)) if (v && v !== DEFAULTS[k]) search.set(k, v);
      const url = `${window.location.pathname}${search.size ? `?${search}` : ''}`;
      if (push) history.pushState(null, '', url);
      else history.replaceState(null, '', url);
      return next;
    });
  }, []);
  return [params, update];
}

function SelectionBar({ items, selected, setSelected, onMove }) {
  const run = useAction();
  const { toast } = useStore();
  const confirm = useConfirm();
  const chosen = items.filter(m => selected.has(m.id));
  const bytes = chosen.reduce(
    (s, m) => s + (m.originalUrl ? m.sizeBytes : 0) + m.variants.reduce((t, v) => t + (v.status === 'done' ? v.sizeBytes || 0 : 0), 0),
    0,
  );
  const allSelected = items.length > 0 && chosen.length === items.length;
  const originals = chosen.filter(m => m.originalUrl && m.status !== 'analyzing');
  const encoding = originals.some(m => m.variants.some(v => v.status === 'queued' || v.status === 'processing'));
  const originalBytes = originals.reduce((s, m) => s + m.sizeBytes, 0);

  const removeOriginals = async () => {
    const skipped = chosen.length - originals.length;
    const ok = await confirm({
      title: `Delete ${plural(originals.length, 'original')}?`,
      body: [
        `This frees ${formatBytes(originalBytes)}. Finished versions stay.`,
        encoding ? 'Encodes in progress will be stopped.' : '',
        'To make new versions later, upload the originals again.',
        skipped ? `${plural(skipped, 'item')} already without an original will be skipped.` : '',
      ].filter(Boolean).join(' '),
      confirmLabel: `Delete originals, free ${formatBytes(originalBytes)}`,
      danger: true,
    });
    if (!ok) return;
    const res = await run(() => api.deleteOriginals(originals.map(m => m.id)), { error: "Couldn't delete the originals. Try again." });
    if (res) {
      setSelected(new Set());
      toast('success', `Deleted ${plural(res.deleted, 'original')}`, `${formatBytes(res.freedBytes)} freed`);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${plural(chosen.length, 'item')}?`,
      body: `${plural(chosen.length, 'item')} with their originals and versions, ${formatBytes(bytes)} in total, will be permanently deleted from disk. Running encodes will be stopped.`,
      confirmLabel: `Delete ${plural(chosen.length, 'item')}`,
      danger: true,
    });
    if (!ok) return;
    const res = await run(() => api.deleteMany(chosen.map(m => m.id)), { error: "Couldn't delete. Try again." });
    if (res) {
      setSelected(new Set());
      toast('success', `Deleted ${plural(res.deleted, 'item')}`, `${formatBytes(bytes)} freed`);
    }
  };

  return (
    <div className="animate-pop-in mb-4 flex items-center gap-3 rounded-xl border border-accent bg-surface px-3 py-2 shadow-panel">
      <Checkbox
        checked={allSelected}
        indeterminate={!allSelected && chosen.length > 0}
        onChange={() => setSelected(allSelected ? new Set() : new Set(items.map(m => m.id)))}
        label="Select all"
      />
      <span className="text-[13px] font-medium whitespace-nowrap tabular">
        {chosen.length} selected<span className="font-normal text-muted max-sm:hidden"> · {formatBytes(bytes)}</span>
      </span>
      <div className="ml-auto flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} className="max-sm:hidden">Clear selection</Button>
        <Button size="sm" icon={FolderInput} onClick={() => onMove(chosen.map(m => m.id))} aria-label="Move to folder">
          <span className="hidden sm:inline">Move to…</span>
        </Button>
        {originals.length > 0 && (
          <Button size="sm" icon={FileX} onClick={removeOriginals} aria-label={`Delete ${plural(originals.length, 'original')}`}>
            <span className="hidden sm:inline">{`Delete ${plural(originals.length, 'original')}`}</span>
          </Button>
        )}
        <Button size="sm" variant="danger" icon={Trash2} onClick={remove}>
          {`Delete ${plural(chosen.length, 'item')}`}
        </Button>
      </div>
    </div>
  );
}

function Centered({ children }) {
  return <div className="flex flex-col items-center py-24 text-center">{children}</div>;
}

export default function App() {
  const { state, resync, toast } = useStore();
  const run = useAction();
  const confirm = useConfirm();
  const [nameDialog, setNameDialog] = useState(null);
  const [moveDialog, setMoveDialog] = useState(null);
  const [params, setParams] = useUrlState();
  const [selected, setSelected] = useState(() => new Set());
  const [pendingFiles, setPendingFiles] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const fileInput = useRef(null);

  const openMedia = useCallback(id => setParams({ media: id }, { push: true }), [setParams]);
  const closeMedia = useCallback(() => setParams({ media: '' }), [setParams]);

  useEffect(() => {
    setSelected(prev => {
      const next = new Set([...prev].filter(id => state.media[id]));
      return next.size === prev.size ? prev : next;
    });
  }, [state.media]);

  const folderId = params.folder && state.folders[params.folder] ? params.folder : '';
  useEffect(() => {
    if (state.ready && params.folder && !state.folders[params.folder]) setParams({ folder: '' });
  }, [state.ready, state.folders, params.folder, setParams]);
  useEffect(() => setSelected(new Set()), [folderId]);

  const path = useMemo(() => folderPath(state.folders, folderId), [state.folders, folderId]);
  const currentFolder = path[path.length - 1] || null;
  const totals = useMemo(() => folderTotals(state.folders, state.media), [state.folders, state.media]);
  const query = params.q.trim().toLowerCase();

  const scope = useMemo(() => {
    if (!query) return null;
    if (!folderId) return null;
    return subtreeIds(state.folders, folderId);
  }, [query, folderId, state.folders]);

  const inScope = useCallback(
    fid => (query ? !scope || scope.has(fid) : (fid || '') === folderId),
    [query, scope, folderId],
  );

  const childFolders = useMemo(() => Object.values(state.folders)
    .filter(f => (query ? f.id !== folderId && inScope(f.parentId || '') && f.name.toLowerCase().includes(query) : (f.parentId || '') === folderId))
    .sort((a, b) => a.name.localeCompare(b.name)), [state.folders, folderId, query, inScope]);

  const scoped = useMemo(
    () => Object.values(state.media).filter(m => inScope(m.folderId || '') && (!query || m.name.toLowerCase().includes(query))),
    [state.media, inScope, query],
  );

  const counts = useMemo(() => {
    const c = { all: 0, video: 0, image: 0 };
    for (const m of scoped) {
      c.all += 1;
      c[m.kind] += 1;
    }
    return c;
  }, [scoped]);

  const items = useMemo(
    () => scoped.filter(m => params.tab === 'all' || m.kind === params.tab).sort(SORTS[params.sort].fn),
    [scoped, params.tab, params.sort],
  );

  const openFolder = useCallback(id => setParams({ folder: id, q: '' }, { push: true }), [setParams]);

  const moveMedia = async (ids, target) => {
    const res = await run(() => api.moveMedia(ids, target), { error: "Couldn't move. Try again." });
    if (!res) return false;
    setSelected(new Set());
    toast('success', `Moved ${plural(res.moved, 'file')} to ${target ? state.folders[target]?.name : 'All files'}`);
    return true;
  };

  const moveFolder = async (folder, target) => {
    const res = await run(() => api.updateFolder(folder.id, { parentId: target }), { error: "Couldn't move the folder" });
    if (!res) return false;
    toast('success', `Moved ${folder.name} to ${target ? state.folders[target]?.name : 'All files'}`);
    return true;
  };

  const onDropInto = ({ mediaIds, folderId: dragged }, target) => {
    if (mediaIds.length) {
      const moving = mediaIds.filter(id => state.media[id] && (state.media[id].folderId || null) !== target);
      if (moving.length) moveMedia(moving, target);
    } else if (dragged && state.folders[dragged]) {
      const folder = state.folders[dragged];
      if ((folder.parentId || null) === target) return;
      if (target && subtreeIds(state.folders, dragged).has(target)) {
        toast('error', "Can't move a folder inside itself");
        return;
      }
      moveFolder(folder, target);
    }
  };

  const deleteFolder = async folder => {
    const t = totals[folder.id] || { items: 0, bytes: 0 };
    const subfolders = subtreeIds(state.folders, folder.id).size - 1;
    const sub = subfolders ? plural(subfolders, 'subfolder') : '';
    let body = 'The folder is empty.';
    if (t.items) {
      body = `${[sub, plural(t.items, 'file')].filter(Boolean).join(' and ')} inside, ${formatBytes(t.bytes)} in total, will be permanently deleted from disk. Running encodes will be stopped.`;
    } else if (subfolders) {
      body = `${sub} inside will be deleted too. There are no files in it.`;
    }
    const ok = await confirm({
      title: `Delete ${folder.name}?`,
      body,
      confirmLabel: t.items || subfolders ? 'Delete folder and contents' : 'Delete folder',
      danger: true,
    });
    if (!ok) return;
    const res = await run(() => api.deleteFolder(folder.id), { error: "Couldn't delete the folder. Try again." });
    if (res) toast('success', `Deleted ${folder.name}`, t.bytes ? `${formatBytes(t.bytes)} freed` : undefined);
  };

  useEffect(() => {
    const onKey = e => {
      const t = e.target;
      if (t.closest?.('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && items.length) {
        e.preventDefault();
        setSelected(new Set(items.map(m => m.id)));
      } else if (e.key === 'Escape') {
        setSelected(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items]);

  const browse = () => fileInput.current?.click();
  const onFiles = useCallback(files => setPendingFiles(files), []);
  const toggle = id =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const refresh = async () => {
    setRetrying(true);
    setParams({ q: '', sort: DEFAULTS.sort });
    setSelected(new Set());
    await resync();
    setRetrying(false);
  };

  const accept = state.config ? [...state.config.extensions.video, ...state.config.extensions.image].join(',') : undefined;

  let content;
  if (!state.ready && state.connection === 'offline') {
    content = (
      <Centered>
        <WifiOff className="size-8 text-subtle" />
        <p role="alert" className="mt-3 text-[13px] font-medium">Can't reach the server. Check that the app is running.</p>
        <Button className="mt-4" size="sm" icon={RefreshCw} loading={retrying} onClick={refresh}>Retry</Button>
      </Centered>
    );
  } else if (!state.ready) {
    content = <MediaGridSkeleton />;
  } else if (items.length || childFolders.length) {
    content = (
      <>
        {childFolders.length > 0 && (
          <FolderGrid
            folders={childFolders}
            totals={totals}
            onOpen={openFolder}
            onRename={f => setNameDialog({ mode: 'rename', folder: f })}
            onMove={f => setMoveDialog({ kind: 'folder', folder: f })}
            onDelete={deleteFolder}
            onDrop={onDropInto}
          />
        )}
        {items.length > 0 ? (
          <MediaGrid items={items} selected={selected} onToggle={toggle} onOpen={openMedia} />
        ) : (params.q || params.tab !== 'all') && (
          <p className="py-10 text-center text-[13px] text-muted">
            {params.q ? `No files match “${params.q}”` : params.tab === 'all' ? 'No files in this folder' : `No ${params.tab}s in this folder`}
          </p>
        )}
      </>
    );
  } else if (params.q) {
    content = (
      <Centered>
        <SearchX className="size-8 text-subtle" />
        <p className="mt-3 text-[13px] text-muted">Nothing matches “{params.q}”</p>
        <Button className="mt-4" size="sm" onClick={() => setParams({ q: '' })}>Clear search</Button>
      </Centered>
    );
  } else {
    const what = { all: 'videos or images', video: 'videos', image: 'images' }[params.tab];
    const where = currentFolder ? ` in ${currentFolder.name}` : '';
    content = (
      <button
        type="button"
        onClick={browse}
        className="group mx-auto mt-6 flex w-full max-w-xl flex-col items-center rounded-2xl border-2 border-dashed border-line px-6 py-16 text-center transition-colors hover:border-accent"
      >
        <span className="flex size-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
          {currentFolder ? <FolderOpen className="size-6" /> : <CloudUpload className="size-6" />}
        </span>
        <span className="mt-4 text-[15px] font-semibold">
          {currentFolder ? `${currentFolder.name} is empty, upload ${what} here` : `No ${what} yet, upload your first one`}
        </span>
        <span className="mt-1 text-[13px] text-muted">Drop files here or click to browse</span>
      </button>
    );
  }

  return (
    <div className="min-h-full">
      <Header onUpload={browse} onOpenMedia={openMedia} />

      <main className="mx-auto max-w-[1400px] px-4 pt-4 pb-10 sm:px-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Breadcrumbs path={path} onNavigate={openFolder} onDrop={onDropInto} />
          <Button
            size="sm"
            icon={FolderPlus}
            disabled={!state.ready}
            onClick={() => setNameDialog({ mode: 'create' })}
            aria-label="New folder"
            className="shrink-0"
          >
            <span className="hidden sm:inline">New folder</span>
          </Button>
        </div>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <Tabs
            label="Media type"
            value={params.tab}
            onChange={tab => setParams({ tab })}
            tabs={[
              { id: 'all', label: 'All', count: counts.all },
              { id: 'video', label: 'Videos', count: counts.video },
              { id: 'image', label: 'Images', count: counts.image },
            ]}
          />
          <div className="flex w-full items-center gap-2 pb-1 sm:w-auto">
            <SearchField value={params.q} onChange={q => setParams({ q })} label="Search by name" className="min-w-0 flex-1 sm:w-64" />
            <Select
              label="Sort"
              value={params.sort}
              onChange={sort => setParams({ sort })}
              options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))}
              className="w-36 shrink-0"
            />
            <Button
              size="sm"
              icon={ListChecks}
              disabled={!items.length}
              onClick={() => setSelected(new Set(items.map(m => m.id)))}
              aria-label={`Select all ${items.length}`}
              title="Select all (Ctrl+A)"
              className="h-8 shrink-0 max-sm:w-8 max-sm:px-0"
            >
              <span className="hidden sm:inline">Select all</span>
            </Button>
            <IconButton icon={RefreshCw} label="Refresh" onClick={refresh} className={retrying ? 'animate-spin' : undefined} />
          </div>
        </div>

        {selected.size > 0 && (
          <SelectionBar
            items={items}
            selected={selected}
            setSelected={setSelected}
            onMove={ids => setMoveDialog({ kind: 'media', ids })}
          />
        )}
        {content}
      </main>

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={accept}
        hidden
        onChange={e => {
          const files = [...e.target.files];
          e.target.value = '';
          if (files.length) setPendingFiles(files);
        }}
      />

      {state.ready && <DropOverlay onFiles={onFiles} />}
      <Suspense fallback={null}>
        {state.ready && pendingFiles && (
          <UploadDialog
            files={pendingFiles}
            folderId={folderId || null}
            folderName={currentFolder?.name}
            onClose={() => setPendingFiles(null)}
          />
        )}
        {state.ready && params.media && <DetailDrawer mediaId={params.media} onClose={closeMedia} />}
      </Suspense>
      {nameDialog && <NameDialog
        key={nameDialog.folder?.id || 'new'}
        open
        title={nameDialog?.mode === 'rename' ? `Rename ${nameDialog.folder.name}` : currentFolder ? `New folder in ${currentFolder.name}` : 'New folder'}
        initial={nameDialog?.mode === 'rename' ? nameDialog.folder.name : ''}
        confirmLabel={nameDialog?.mode === 'rename' ? 'Rename folder' : 'Create folder'}
        onClose={() => setNameDialog(null)}
        onSubmit={async name => {
          if (nameDialog.mode === 'rename') await api.updateFolder(nameDialog.folder.id, { name });
          else await api.createFolder(name, folderId || null);
        }}
      />}
      {moveDialog && <MoveDialog
        open
        title={moveDialog?.kind === 'folder' ? `Move ${moveDialog.folder.name}` : `Move ${plural(moveDialog?.ids.length || 0, 'file')}`}
        folders={state.folders}
        currentId={moveDialog?.kind === 'folder' ? moveDialog.folder.parentId : moveDialog?.ids.length && state.media[moveDialog.ids[0]]?.folderId}
        blocked={moveDialog?.kind === 'folder' ? subtreeIds(state.folders, moveDialog.folder.id) : null}
        onClose={() => setMoveDialog(null)}
        onSubmit={target => (moveDialog.kind === 'folder' ? moveFolder(moveDialog.folder, target) : moveMedia(moveDialog.ids, target))}
      />}
      <UploadTray />
      <Toaster />
    </div>
  );
}
