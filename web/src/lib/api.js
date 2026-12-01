async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).error || message;
    } catch {
      message = res.status >= 500 ? 'The server had a problem. Try again.' : message;
    }
    throw new Error(message);
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  config: () => request('GET', '/api/config'),
  stats: () => request('GET', '/api/stats'),
  list: () => request('GET', '/api/media'),
  folders: () => request('GET', '/api/folders'),
  createFolder: (name, parentId) => request('POST', '/api/folders', { name, parentId }),
  updateFolder: (id, patch) => request('PATCH', `/api/folders/${id}`, patch),
  deleteFolder: id => request('DELETE', `/api/folders/${id}`),
  moveMedia: (ids, folderId) => request('POST', '/api/media/move', { ids, folderId }),
  generate: (id, presets, formats) => request('POST', `/api/media/${id}/generate`, { presets, formats }),
  reveal: (mediaId, variantId) => request('POST', `/api/media/${mediaId}/reveal`, { variantId }),
  deleteMedia: id => request('DELETE', `/api/media/${id}`),
  deleteMany: ids => request('POST', '/api/media/delete', { ids }),
  deleteOriginal: id => request('DELETE', `/api/media/${id}/original`),
  deleteOriginals: ids => request('POST', '/api/media/delete-originals', { ids }),
  retryVariant: id => request('POST', `/api/variants/${id}/retry`),
  deleteVariant: id => request('DELETE', `/api/variants/${id}`),
};

export function uploadFile(file, requestBody, folderId, onProgress) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('name', file.name);
    if (requestBody) form.append('request', JSON.stringify(requestBody));
    if (folderId) form.append('folderId', folderId);
    form.append('file', file);

    xhr.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data?.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check that the app is running and try again.'));
    xhr.onabort = () => reject(Object.assign(new Error('Upload canceled'), { name: 'AbortError' }));
    xhr.open('POST', '/api/media');
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}

export const fileUrl = (url, download) => (download ? `${url}${url.includes('?') ? '&' : '?'}download=1` : url);
