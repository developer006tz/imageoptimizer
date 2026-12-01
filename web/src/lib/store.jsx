// Client state. The server is the source of truth: the UI renders what the live
// event stream announces (see server/events.js), and resyncs on every reconnect.
//
//   user action ──HTTP──▶ server ──SSE event──▶ reducer ──▶ every open tab re-renders
//
// Uploads are the one client-owned process (bytes leaving the browser), tracked here.

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { api, uploadFile } from './api';
import { kindOfFile } from './format';

const initialState = {
  ready: false,
  connection: 'connecting', // connecting | live | offline
  config: null,
  stats: null,
  media: {}, // id -> media (with variants)
  uploads: [], // { id, name, size, kind, loaded, status: queued|uploading|processing|done|error, error, mediaId }
  toasts: [],
};

function withVariant(media, mediaId, update) {
  const m = media[mediaId];
  if (!m) return media;
  return { ...media, [mediaId]: { ...m, variants: update(m.variants) } };
}

function reducer(state, action) {
  switch (action.type) {
    case 'init':
      return {
        ...state,
        ready: true,
        config: action.config ?? state.config,
        media: Object.fromEntries(action.media.map(m => [m.id, m])),
      };
    case 'connection':
      return { ...state, connection: action.value };
    case 'stats':
      return { ...state, stats: action.stats };

    case 'media.upsert':
      return { ...state, media: { ...state.media, [action.media.id]: action.media } };
    case 'media.delete': {
      const { [action.id]: _removed, ...rest } = state.media;
      return { ...state, media: rest };
    }
    case 'variant.upsert': {
      const v = action.variant;
      return {
        ...state,
        media: withVariant(state.media, v.mediaId, list => {
          const i = list.findIndex(x => x.id === v.id);
          if (i === -1) return [...list, v];
          const next = list.slice();
          next[i] = v;
          return next;
        }),
      };
    }
    case 'variant.progress':
      return {
        ...state,
        media: withVariant(state.media, action.mediaId, list =>
          list.map(x => (x.id === action.id ? { ...x, progress: action.progress, status: 'processing' } : x))),
      };
    case 'variant.delete':
      return {
        ...state,
        media: withVariant(state.media, action.mediaId, list => list.filter(x => x.id !== action.id)),
      };

    case 'upload.add':
      return { ...state, uploads: [...state.uploads, ...action.items] };
    case 'upload.update':
      return {
        ...state,
        uploads: state.uploads.map(u => (u.id === action.id ? { ...u, ...action.patch } : u)),
      };
    case 'upload.remove':
      return { ...state, uploads: state.uploads.filter(u => !action.ids.includes(u.id)) };

    case 'toast.add':
      return { ...state, toasts: [...state.toasts.slice(-3), action.toast] };
    case 'toast.remove':
      return { ...state, toasts: state.toasts.filter(t => t.id !== action.id) };
    default:
      return state;
  }
}

const StoreContext = createContext(null);
const UPLOAD_CONCURRENCY = 2;
let seq = 0;
const uid = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const pending = useRef([]); // uploads waiting for a slot: { id, file, request }
  const active = useRef(new Map()); // id -> abort()
  const configRef = useRef(null);
  configRef.current = state.config;

  // --- toasts ---
  const toast = useCallback((kind, title, description) => {
    const id = uid();
    dispatch({ type: 'toast.add', toast: { id, kind, title, description } });
    setTimeout(() => dispatch({ type: 'toast.remove', id }), kind === 'error' ? 7000 : 3500);
  }, []);

  // --- stats (debounced: many events can arrive at once) ---
  const statsTimer = useRef(null);
  const refreshStats = useCallback(() => {
    clearTimeout(statsTimer.current);
    statsTimer.current = setTimeout(() => {
      api.stats().then(stats => dispatch({ type: 'stats', stats })).catch(() => {});
    }, 250);
  }, []);

  // --- live events ---
  useEffect(() => {
    let closed = false;
    const es = new EventSource('/api/events');

    const resync = async () => {
      try {
        const [config, media] = await Promise.all([configRef.current ? null : api.config(), api.list()]);
        if (!closed) dispatch({ type: 'init', config, media });
        refreshStats();
      } catch (err) {
        if (!closed) dispatch({ type: 'connection', value: 'offline' });
      }
    };

    es.addEventListener('hello', () => {
      dispatch({ type: 'connection', value: 'live' });
      resync(); // fresh snapshot after every (re)connect: nothing missed while offline
    });
    es.onerror = () => dispatch({ type: 'connection', value: es.readyState === 2 ? 'offline' : 'connecting' });

    const on = (type, handler) => es.addEventListener(type, e => handler(JSON.parse(e.data)));
    on('media.upsert', d => dispatch({ type: 'media.upsert', media: d.media }));
    on('media.delete', d => dispatch({ type: 'media.delete', id: d.id }));
    on('variant.upsert', d => {
      dispatch({ type: 'variant.upsert', variant: d.variant });
      refreshStats();
    });
    on('variant.progress', d => dispatch({ type: 'variant.progress', ...d }));
    on('variant.delete', d => dispatch({ type: 'variant.delete', ...d }));
    on('stats.changed', () => refreshStats());

    return () => {
      closed = true;
      es.close();
    };
  }, [refreshStats]);

  // --- uploads ---
  const pump = useCallback(() => {
    while (active.current.size < UPLOAD_CONCURRENCY && pending.current.length) {
      const { id, file, request } = pending.current.shift();
      dispatch({ type: 'upload.update', id, patch: { status: 'uploading' } });
      let lastPaint = 0;
      const { promise, abort } = uploadFile(file, request, (loaded) => {
        const now = performance.now();
        if (now - lastPaint > 100 || loaded === file.size) {
          lastPaint = now;
          // Once all bytes are sent the server analyzes the file (probe + poster).
          dispatch({ type: 'upload.update', id, patch: { loaded, status: loaded >= file.size ? 'processing' : 'uploading' } });
        }
      });
      active.current.set(id, abort);
      promise
        .then(media => {
          dispatch({ type: 'upload.update', id, patch: { status: 'done', loaded: file.size, mediaId: media.id } });
          dispatch({ type: 'media.upsert', media });
          setTimeout(() => dispatch({ type: 'upload.remove', ids: [id] }), 2500);
        })
        .catch(err => {
          if (err.name === 'AbortError') {
            dispatch({ type: 'upload.remove', ids: [id] });
          } else {
            dispatch({ type: 'upload.update', id, patch: { status: 'error', error: err.message } });
            toast('error', `Couldn't upload ${file.name}`, err.message);
          }
        })
        .finally(() => {
          active.current.delete(id);
          pump();
        });
    }
  }, [toast]);

  // requests = { video: {presets, formats}, image: {presets, formats} }
  const upload = useCallback((files, requests) => {
    const items = [];
    for (const file of files) {
      const kind = kindOfFile(file.name, configRef.current);
      if (!kind) continue;
      const id = uid();
      items.push({ id, name: file.name, size: file.size, kind, loaded: 0, status: 'queued', error: null });
      pending.current.push({ id, file, request: requests?.[kind] || null });
    }
    if (items.length) dispatch({ type: 'upload.add', items });
    pump();
    return items.length;
  }, [pump]);

  const cancelUpload = useCallback(id => {
    const abort = active.current.get(id);
    if (abort) abort();
    pending.current = pending.current.filter(p => p.id !== id);
    dispatch({ type: 'upload.remove', ids: [id] });
  }, []);

  const clearUploads = useCallback(() => {
    dispatch({ type: 'upload.remove', ids: state.uploads.filter(u => u.status === 'error' || u.status === 'done').map(u => u.id) });
  }, [state.uploads]);

  const value = useMemo(
    () => ({ state, dispatch, toast, upload, cancelUpload, clearUploads, refreshStats }),
    [state, toast, upload, cancelUpload, clearUploads, refreshStats],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  return useContext(StoreContext);
}

// Wraps an API call: shows an error toast on failure, optional success toast.
export function useAction() {
  const { toast } = useStore();
  return useCallback(async (fn, { success, error = 'Something went wrong' } = {}) => {
    try {
      const result = await fn();
      if (success) toast('success', success);
      return result;
    } catch (err) {
      toast('error', error, err.message);
      return undefined;
    }
  }, [toast]);
}
