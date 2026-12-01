const crypto = require('crypto');
const { db, stmts } = require('./db');
const events = require('./events');
const serialize = require('./serialize');
const media = require('./media');

const { HttpError } = media;

function getOr404(id) {
  const f = stmts.getFolder.get(id);
  if (!f) throw new HttpError(404, 'Folder not found');
  return f;
}

function cleanName(name) {
  const value = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!value) throw new HttpError(400, 'Give the folder a name');
  if (value.length > 80) throw new HttpError(400, 'Folder names can be at most 80 characters');
  if (/[\\/]/.test(value)) throw new HttpError(400, 'Folder names cannot contain / or \\');
  return value;
}

function resolveParent(parentId) {
  if (parentId == null || parentId === '') return null;
  return getOr404(parentId).id;
}

function assertUnique(parentId, name, selfId = '') {
  if (stmts.siblingNamed.get(parentId, name, selfId)) {
    throw new HttpError(409, `A folder named "${name}" already exists here`);
  }
}

function emit(f) {
  events.emit('folder.upsert', { folder: serialize.folder(f) });
}

function list() {
  return stmts.listFolders.all().map(serialize.folder);
}

function create({ name, parentId }) {
  const row = { id: crypto.randomUUID(), parent_id: resolveParent(parentId), name: cleanName(name), created_at: Date.now() };
  assertUnique(row.parent_id, row.name);
  stmts.insertFolder.run(row);
  emit(row);
  return serialize.folder(row);
}

function update(id, body) {
  const f = getOr404(id);
  const next = {
    id,
    name: 'name' in body ? cleanName(body.name) : f.name,
    parent_id: 'parentId' in body ? resolveParent(body.parentId) : f.parent_id,
  };
  if (next.parent_id && stmts.folderSubtree.all(id).some(r => r.id === next.parent_id)) {
    throw new HttpError(409, 'A folder cannot be moved inside itself');
  }
  assertUnique(next.parent_id, next.name, id);
  stmts.updateFolder.run(next);
  const saved = stmts.getFolder.get(id);
  emit(saved);
  return serialize.folder(saved);
}

async function remove(id) {
  getOr404(id);
  const folderIds = stmts.folderSubtree.all(id).map(r => r.id);
  const placeholders = folderIds.map(() => '?').join(',');
  const mediaIds = db.prepare(`SELECT id FROM media WHERE folder_id IN (${placeholders})`).all(...folderIds).map(r => r.id);
  const deleted = await media.deleteMany(mediaIds);
  stmts.deleteFolder.run(id);
  events.emit('folder.delete', { ids: folderIds });
  events.emit('stats.changed');
  return { folders: folderIds.length, media: deleted };
}

function moveMedia(ids, folderId) {
  const target = resolveParent(folderId);
  let moved = 0;
  db.transaction(() => {
    for (const id of ids) {
      if (stmts.getMedia.get(id)) {
        stmts.setMediaFolder.run(target, id);
        moved += 1;
      }
    }
  })();
  for (const id of ids) {
    const m = stmts.getMedia.get(id);
    if (m) events.emit('media.upsert', { media: serialize.media(m) });
  }
  return { moved };
}

module.exports = { list, create, update, remove, moveMedia };
