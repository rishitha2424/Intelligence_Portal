/**
 * Single frontend store for Data Sources (listed sources + shared uploaded files).
 */

export async function fetchSources() {
  const res = await fetch('/api/sources', { cache: 'no-store' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load data sources (${res.status})`);
  }
  return res.json();
}

export async function addListedSource(entry) {
  const res = await fetch('/api/sources/listed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to add listed source (${res.status})`);
  }
  return res.json();
}

export async function updateListedSource(id, patch) {
  const res = await fetch(`/api/sources/listed/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to update listed source (${res.status})`);
  }
  return res.json();
}

export async function deleteListedSource(id) {
  const res = await fetch(`/api/sources/listed/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to remove listed source (${res.status})`);
  }
  return res.json();
}

export async function uploadSourceFiles(files, { linkedTo = 'all', note = '' } = {}) {
  const MAX_BYTES = 25 * 1024 * 1024;
  const fileArray = Array.from(files || []);
  for (const f of fileArray) {
    if (f.size > MAX_BYTES) {
      throw new Error(`"${f.name}" exceeds the 25 MB per-file limit.`);
    }
  }

  const formData = new FormData();
  for (const f of fileArray) {
    formData.append('files', f);
  }
  formData.append('linkedTo', linkedTo);
  formData.append('note', note);

  const res = await fetch('/api/sources/upload', {
    method: 'POST',
    body: formData
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Upload failed (${res.status})`);
  }
  return res.json();
}

export async function updateUploadedFile(id, patch) {
  const res = await fetch(`/api/sources/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to update file metadata (${res.status})`);
  }
  return res.json();
}

export async function deleteUploadedFile(id) {
  const res = await fetch(`/api/sources/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to remove file (${res.status})`);
  }
  return res.json();
}

export function getFileViewUrl(id) {
  return `/api/sources/file/${encodeURIComponent(id)}`;
}

export function getFileDownloadUrl(id) {
  return `/api/sources/file/${encodeURIComponent(id)}?download=1`;
}
