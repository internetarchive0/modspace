import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../middleware/errors.js';
export const defaultUploadsDir = fileURLToPath(new URL('../../.uploads/', import.meta.url));
export function uploadHandler(directory = defaultUploadsDir, storage) {
  return async (req, res) => {
    const data = req.body?.data;
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) throw new HttpError(400, 'Ожидается изображение в формате base64');
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length > 5 * 1024 * 1024) throw new HttpError(413, 'Изображение должно быть не больше 5 МБ');
    let extension;
    if (bytes.length >= 24 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.toString('ascii',12,16) === 'IHDR') extension = 'png';
    else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes[bytes.length-2] === 255 && bytes[bytes.length-1] === 217) extension = 'jpg';
    else if (bytes.length >= 20 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') extension = 'webp';
    else throw new HttpError(400, 'Поддерживаются только PNG, JPEG и WebP');
    const filename = `${randomUUID()}.${extension}`;
    if (storage) await storage.write(filename, bytes);
    else {
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, filename), bytes, { flag: 'wx' });
    }
    res.status(201).json({ url: `/uploads/${filename}` });
  };
}
