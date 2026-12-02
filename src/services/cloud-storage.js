import { HttpError } from '../middleware/errors.js';

export const imageFilename = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;
const types = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

// Keep /uploads URLs stable between local storage and cloud storage.
// The privileged key stays on the server; the bucket can remain private.
export function createCloudStorage({ url, key, bucket = 'modspace', fetchImpl = fetch }) {
  const base = new URL(url);
  if (base.protocol !== 'https:') throw new Error('Storage requires HTTPS');
  if (!/^[a-z0-9-]+$/.test(bucket)) throw new Error('Invalid storage bucket');
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const objectUrl = filename => {
    if (!imageFilename.test(filename)) throw new HttpError(404, 'Изображение не найдено');
    return new URL(`/storage/v1/object/${bucket}/${filename}`, base).href;
  };
  return {
    async write(filename, bytes) {
      const target = objectUrl(filename);
      let response;
      try {
        response = await fetchImpl(target, {
          method: 'POST', headers: { ...headers, 'Content-Type': types[filename.split('.').pop()], 'x-upsert': 'false' },
          body: bytes, signal: AbortSignal.timeout(20000), redirect: 'error'
        });
      } catch { throw new HttpError(503, 'Хранилище изображений временно недоступно'); }
      if (!response.ok) throw new HttpError(503, 'Не удалось сохранить изображение');
    },
    async read(filename) {
      const target = objectUrl(filename);
      let response;
      try {
        response = await fetchImpl(target, { headers, signal: AbortSignal.timeout(20000), redirect: 'error' });
      } catch { throw new HttpError(503, 'Хранилище изображений временно недоступно'); }
      if (response.status === 404 || response.status === 400) throw new HttpError(404, 'Изображение не найдено');
      if (!response.ok) throw new HttpError(503, 'Хранилище изображений временно недоступно');
      return { bytes: Buffer.from(await response.arrayBuffer()), type: types[filename.split('.').pop()] };
    }
  };
}
