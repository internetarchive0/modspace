import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { release } from '../middleware/validate.js';
import { HttpError } from '../middleware/errors.js';
import { archiveFilename, maxArchiveBytes } from './archive-storage.js';

const metadata = release.omit({ downloadUrl: true });
let activeUploads = 0;
export function archiveExtension(name, bytes) {
  const extension = name.split('.').pop()?.toLowerCase();
  const zip = bytes.length >= 4 && ['504b0304', '504b0506', '504b0708'].includes(bytes.subarray(0, 4).toString('hex'));
  const sevenZip = bytes.length >= 6 && bytes.subarray(0, 6).toString('hex') === '377abcaf271c';
  const rar = bytes.length >= 7 && (bytes.subarray(0, 7).toString('hex') === '526172211a0700' || bytes.subarray(0, 8).toString('hex') === '526172211a070100');
  if (!((extension === 'zip' && zip) || (extension === '7z' && sevenZip) || (extension === 'rar' && rar))) throw new HttpError(400, 'Выбери архив ZIP, 7z или RAR. Тип файла должен соответствовать расширению');
  return extension;
}
export function releaseFileHandlers(db, storage, limit = maxArchiveBytes) {
  const parse = multer({ storage: multer.memoryStorage(), limits: { fileSize: limit, files: 1, fields: 4, parts: 5, fieldSize: 20000, fieldNameSize: 64 }, preservePath: false }).single('file');
  return {
    slot(req, res, next) {
      if (activeUploads >= 2) return next(new HttpError(429, 'Сервер уже принимает файлы. Повтори загрузку чуть позже'));
      activeUploads++;
      let released = false;
      const releaseSlot = () => { if (!released) { released = true; activeUploads--; } };
      res.once('finish', releaseSlot); res.once('close', releaseSlot);
      next();
    },
    async owner(req, res, next) {
      const mod = await db.mod.findUnique({ where: { id: req.validated.params.id } });
      if (!mod) throw new HttpError(404, 'Модификация не найдена');
      if (mod.authorId !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, 'Публиковать версии может автор или администратор');
      next();
    },
    parse(req, res, next) {
      parse(req, res, error => {
        if (!error) return next();
        if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'Архив должен быть не больше 50 МБ'));
        next(new HttpError(400, 'Передай один архив и поля version, changelog'));
      });
    },
    async create(req, res) {
      const parsed = metadata.safeParse(req.body);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const label = { version: 'Номер версии', changelog: 'Описание изменений' }[issue.path[0]] || 'Поля версии';
        throw new HttpError(400, `${label}: ${issue.message}`);
      }
      if (!req.file?.buffer?.length) throw new HttpError(400, 'Выбери архив модификации');
      const extension = archiveExtension(req.file.originalname, req.file.buffer);
      const filename = `${randomUUID()}.${extension}`;
      // Never use the supplied filename as a filesystem path or response header.
      const decodedName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
      const displayName = decodedName.includes('\ufffd') ? req.file.originalname : decodedName;
      const originalName = displayName.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').slice(-180) || `mod.${extension}`;
      const modId = req.validated.params.id;
      if (await db.release.findUnique({ where: { modId_version_category_title: { modId, version: parsed.data.version, category: parsed.data.category, title: parsed.data.title } } })) throw new HttpError(409, 'Файл с таким названием и версией уже опубликован в этой категории');
      await storage.write(filename, req.file.buffer);
      try {
        const result = await db.release.create({ data: { ...parsed.data, modId, downloadUrl: `/downloads/${filename}`, fileName: originalName, fileSize: req.file.size } });
        res.status(201).json(result);
      } catch (error) {
        await storage.remove(filename).catch(() => console.error('Failed to clean up an unpublished release archive'));
        throw error;
      }
    }
  };
}
export function archiveDownload(db, storage) {
  return async (req, res, next) => {
    const filename = req.params.filename;
    if (!archiveFilename.test(filename)) throw new HttpError(404, 'Файл не найден');
    const published = await db.release.findFirst({ where: { downloadUrl: `/downloads/${filename}` }, select: { fileName: true } });
    if (!published) throw new HttpError(404, 'Файл не найден');
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (storage.downloadUrl) return res.redirect(303, await storage.downloadUrl(filename, published.fileName || filename));
    res.download(storage.path(filename), published.fileName || filename, { dotfiles: 'allow' }, error => {
      if (error) next(error.code === 'ENOENT' ? new HttpError(404, 'Файл не найден') : error);
    });
  };
}
