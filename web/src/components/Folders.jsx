import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, EllipsisVertical, Folder, FolderInput, FolderOpen, HardDrive, Pencil, Trash2 } from 'lucide-react';
import { Button, Menu, Modal, TextField, cx } from './ui';
import { formatBytes, plural } from '../lib/format';

export const MEDIA_MIME = 'application/x-media-ids';
export const FOLDER_MIME = 'application/x-folder-id';

export function folderPath(folders, id) {
  const path = [];
  const seen = new Set();
  let current = id ? folders[id] : null;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? folders[current.parentId] : null;
  }
  return path;
}

export function subtreeIds(folders, id) {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of Object.values(folders)) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

export function folderTotals(folders, media) {
  const totals = {};
  for (const id of Object.keys(folders)) totals[id] = { items: 0, bytes: 0, folders: 0 };
  for (const f of Object.values(folders)) {
    if (f.parentId && totals[f.parentId]) totals[f.parentId].folders += 1;
  }
  for (const m of Object.values(media)) {
    const bytes = (m.originalUrl ? m.sizeBytes : 0) + m.variants.reduce((s, v) => s + (v.status === 'done' ? v.sizeBytes || 0 : 0), 0);
    for (const f of folderPath(folders, m.folderId)) {
      totals[f.id].items += 1;
      totals[f.id].bytes += bytes;
    }
  }
  return totals;
}

function readDrag(e) {
  const media = e.dataTransfer.getData(MEDIA_MIME);
  const folder = e.dataTransfer.getData(FOLDER_MIME);
  return { mediaIds: media ? JSON.parse(media) : [], folderId: folder || null };
}

const isInternalDrag = e => {
  const types = [...(e.dataTransfer?.types || [])];
  return types.includes(MEDIA_MIME) || types.includes(FOLDER_MIME);
};

function useDropTarget(onDrop) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  if (!onDrop) return [false, {}];
  return [over, {
    onDragEnter: e => {
      if (!isInternalDrag(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
    onDragOver: e => {
      if (!isInternalDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    },
    onDragLeave: e => {
      if (!isInternalDrag(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    },
    onDrop: e => {
      if (!isInternalDrag(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      onDrop(readDrag(e));
    },
  }];
}

function Crumb({ label, icon: Icon, current, onClick, onDrop }) {
  const [over, dropProps] = useDropTarget(current ? null : onDrop);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      className={cx(
        'flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] transition-colors',
        current ? 'font-semibold text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
        over && 'bg-accent-soft text-accent ring-1 ring-accent',
      )}
      {...dropProps}
    >
      {Icon && <Icon className="size-3.5 shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );
}

export function Breadcrumbs({ path, onNavigate, onDrop }) {
  return (
    <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-0.5">
      <Crumb
        label="All files"
        icon={HardDrive}
        current={!path.length}
        onClick={() => onNavigate('')}
        onDrop={d => onDrop(d, null)}
      />
      {path.map((f, i) => (
        <span key={f.id} className="flex min-w-0 items-center gap-0.5">
          <ChevronRight className="size-3.5 shrink-0 text-subtle" />
          <Crumb
            label={f.name}
            current={i === path.length - 1}
            onClick={() => onNavigate(f.id)}
            onDrop={d => onDrop(d, f.id)}
          />
        </span>
      ))}
    </nav>
  );
}

function FolderTile({ folder, totals, onOpen, onRename, onMove, onDelete, onDrop }) {
  const [over, dropProps] = useDropTarget(d => onDrop(d, folder.id));
  const t = totals || { items: 0, bytes: 0, folders: 0 };
  const parts = [];
  if (t.folders) parts.push(plural(t.folders, 'folder'));
  parts.push(plural(t.items, 'file'));

  return (
    <div
      draggable
      onDragStart={e => {
        e.dataTransfer.setData(FOLDER_MIME, folder.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={cx(
        'group relative flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 transition-colors',
        over ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-line hover:border-line-strong',
      )}
      {...dropProps}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        {over ? <FolderOpen className="size-[18px]" /> : <Folder className="size-[18px]" />}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[13px] font-semibold" title={folder.name}>
          <button
            type="button"
            onClick={onOpen}
            className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {folder.name}
          </button>
        </h3>
        <p className="truncate text-xs text-muted tabular">
          {parts.join(' · ')}{t.bytes ? ` · ${formatBytes(t.bytes)}` : ''}
        </p>
      </div>
      <div className="relative z-10">
        <Menu
          icon={EllipsisVertical}
          label={`Actions for ${folder.name}`}
          items={[
            { label: 'Rename', icon: Pencil, onClick: onRename },
            { label: 'Move to…', icon: FolderInput, onClick: onMove },
            { label: 'Delete folder', icon: Trash2, danger: true, onClick: onDelete },
          ]}
        />
      </div>
    </div>
  );
}

export function FolderGrid({ folders, totals, onOpen, onRename, onMove, onDelete, onDrop }) {
  return (
    <div className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
      {folders.map(f => (
        <FolderTile
          key={f.id}
          folder={f}
          totals={totals[f.id]}
          onOpen={() => onOpen(f.id)}
          onRename={() => onRename(f)}
          onMove={() => onMove(f)}
          onDelete={() => onDelete(f)}
          onDrop={onDrop}
        />
      ))}
    </div>
  );
}

export function NameDialog({ open, title, initial = '', confirmLabel, onSubmit, onClose }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const submit = async e => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give the folder a name');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width="max-w-sm"
      footer={
        <>
          <Button size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" variant="primary" type="submit" form="folder-name-form" loading={busy}>{confirmLabel}</Button>
        </>
      }
    >
      <form id="folder-name-form" onSubmit={submit}>
        <TextField
          ref={input}
          label="Folder name"
          value={name}
          maxLength={80}
          onChange={v => {
            setName(v);
            setError(null);
          }}
          error={error}
        />
      </form>
    </Modal>
  );
}

function TreeRow({ label, icon: Icon, depth, selected, disabled, onSelect }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      style={{ paddingLeft: 12 + depth * 18 }}
      className={cx(
        'flex w-full items-center gap-2 rounded-md py-1.5 pr-3 text-left text-[13px] transition-colors',
        selected ? 'bg-accent-soft font-medium text-accent' : 'text-fg hover:bg-surface-2',
        disabled && 'cursor-not-allowed opacity-40 hover:bg-transparent',
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function MoveDialog({ open, title, folders, currentId, blocked, onSubmit, onClose }) {
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const children = {};
    for (const f of Object.values(folders)) (children[f.parentId || ''] ||= []).push(f);
    for (const list of Object.values(children)) list.sort((a, b) => a.name.localeCompare(b.name));
    const out = [];
    const walk = (parent, depth) => {
      for (const f of children[parent] || []) {
        out.push({ folder: f, depth });
        walk(f.id, depth + 1);
      }
    };
    walk('', 1);
    return out;
  }, [folders]);

  const chosen = target === null ? null : target;
  const same = chosen !== null && (chosen || null) === (currentId || null);
  const destination = chosen === '' ? 'All files' : folders[chosen]?.name;

  const submit = async () => {
    setBusy(true);
    const ok = await onSubmit(chosen || null);
    setBusy(false);
    if (ok !== false) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" variant="primary" icon={FolderInput} disabled={chosen === null || same} loading={busy} onClick={submit}>
            {destination ? `Move to ${destination}` : 'Move'}
          </Button>
        </>
      }
    >
      <div role="listbox" aria-label="Destination folder" className="-mx-2 max-h-80 space-y-0.5 overflow-y-auto">
        <TreeRow label="All files" icon={HardDrive} depth={0} selected={chosen === ''} disabled={!currentId} onSelect={() => setTarget('')} />
        {rows.map(({ folder, depth }) => (
          <TreeRow
            key={folder.id}
            label={folder.name}
            icon={Folder}
            depth={depth}
            selected={chosen === folder.id}
            disabled={blocked?.has(folder.id) || folder.id === currentId}
            onSelect={() => setTarget(folder.id)}
          />
        ))}
      </div>
    </Modal>
  );
}
