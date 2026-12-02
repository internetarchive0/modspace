import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { HttpError } from '../middleware/errors.js';

export const archiveFilename = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(zip|7z|rar)$/;
export const maxArchiveBytes = 50 * 1024 * 1024;
export const archiveTypes = { zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar' };
export const defaultFilesDir = fileURLToPath(new URL('../../.files/', import.meta.url));

export function localArchiveStorage(directory = defaultFilesDir) {
  const path = name => {
    if (!archiveFilename.test(name)) throw new HttpError(404, 'Файл не найден');
    return join(directory, name);
  };
  return {
    path,
    async write(name, bytes) { await mkdir(directory, { recursive: true }); await writeFile(path(name), bytes, { flag: 'wx' }); },
    async remove(name) { await unlink(path(name)).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  };
}

export function cloudArchiveStorage({ url, key, bucket = 'mod-files', fetchImpl = fetch }) {
  const base = new URL(url);
  if (base.protocol !== 'https:' || !/^[a-z0-9-]+$/.test(bucket)) throw new Error('Invalid archive storage configuration');
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const request = async (path, options = {}) => {
    try {
      return await fetchImpl(new URL(`/storage/v1/${path}`, base), {
        ...options, headers: { ...headers, ...options.headers }, redirect: 'error', signal: AbortSignal.timeout(120000)
      });
    } catch { throw new HttpError(503, 'Хранилище файлов временно недоступно'); }
  };
  const object = name => {
    if (!archiveFilename.test(name)) throw new HttpError(404, 'Файл не найден');
    return `${bucket}/${name}`;
  };
  let ready;
  async function ensureBucket() {
    ready ??= (async () => {
      const existing = await request(`bucket/${bucket}`);
      if (existing.ok) return;
      if (![400, 404].includes(existing.status)) throw new HttpError(503, 'Не удалось подключить хранилище файлов');
      const created = await request('bucket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: maxArchiveBytes, allowed_mime_types: Object.values(archiveTypes) }) });
      if (!created.ok && !(await request(`bucket/${bucket}`)).ok) throw new HttpError(503, 'Не удалось создать хранилище файлов');
    })().catch(error => { ready = undefined; throw error; });
    return ready;
  }
  return {
    async write(name, bytes) {
      const target = object(name);
      await ensureBucket();
      const response = await request(`object/${target}`, { method: 'POST', headers: { 'Content-Type': archiveTypes[name.split('.').pop()], 'x-upsert': 'false' }, body: bytes });
      if (!response.ok) throw new HttpError(503, 'Не удалось сохранить архив');
    },
    async remove(name) {
      const response = await request(`object/${object(name)}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new HttpError(503, 'Не удалось удалить незавершённую загрузку');
    },
    async downloadUrl(name, originalName) {
      const response = await request(`object/sign/${object(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) });
      if ([400, 404].includes(response.status)) throw new HttpError(404, 'Файл не найден');
      if (!response.ok) throw new HttpError(503, 'Не удалось подготовить скачивание');
      const result = await response.json();
      if (typeof result.signedURL !== 'string' || !result.signedURL.startsWith(`/object/sign/${bucket}/`)) throw new HttpError(503, 'Не удалось подготовить скачивание');
      const signed = new URL(`/storage/v1${result.signedURL}`, base);
      signed.searchParams.set('download', originalName);
      return signed.href;
    }
  };
}
