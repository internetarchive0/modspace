import { createCommentService } from './comments.js';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { HttpError } from '../middleware/errors.js';
import { archiveFilename } from './archive-storage.js';
export const publicUser = { id: true, email: true, name: true, role: true, createdAt: true, bio: true, avatarUrl: true };
const relations = { author: { select: { id: true, name: true, avatarUrl: true } }, game: true, releases: { orderBy: { createdAt: 'desc' } } };
export function createService(db, secret, filesStorage) {
  const findMod = async id => {
    const mod = await db.mod.findUnique({ where: { id }, include: relations });
    if (!mod) throw new HttpError(404, 'Модификация не найдена'); return mod;
  };
  const owned = async (id, user) => {
    const mod = await findMod(id);
    if (mod.authorId !== user.id && user.role !== 'admin') throw new HttpError(403, 'Изменять ресурс может автор или администратор');
    return mod;
  };
  return {
    ...createCommentService(db,findMod),
    register: async data => db.user.create({ data: { email: data.email, name: data.name, passwordHash: await argon2.hash(data.password, { type: argon2.argon2id }), role: 'user' }, select: publicUser }),
    login: async data => {
      const user = await db.user.findUnique({ where: { email: data.email } });
      if (!user || !await argon2.verify(user.passwordHash, data.password)) throw new HttpError(401, 'Неверный email или пароль');
      return { accessToken: jwt.sign({}, secret, { algorithm: 'HS256', subject: String(user.id), expiresIn: '1h', issuer: 'game-mods-api', audience: 'game-mods-client' }), tokenType: 'Bearer', expiresIn: 3600 };
    },
    me: user => db.user.findUnique({ where: { id: user.id }, select: publicUser }),
    updateProfile: (data, user) => db.user.update({ where: { id: user.id }, data, select: publicUser }),
    updateGame: (id, data) => db.game.update({ where: { id }, data }),
    games: () => db.game.findMany({ orderBy: { title: 'asc' } }),
    createGame: data => db.game.create({ data }),
    listMods: async ({ page, limit, gameId, authorId, search }) => {
      const where = { ...(authorId ? { authorId } : {}), ...(gameId ? { gameId } : {}), ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}) };
      const [items, total] = await db.$transaction([db.mod.findMany({ where, skip: (page-1)*limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: relations }), db.mod.count({ where })]);
      return { items, total, page, limit };
    },
    findMod,
    createMod: (data, user) => db.mod.create({ data: { ...data, authorId: user.id }, include: relations }),
    updateMod: async (id, data, user) => { await owned(id, user); return db.mod.update({ where: { id }, data, include: relations }); },
    deleteMod: async (id, user) => {
      const mod = await owned(id, user);
      await db.mod.delete({ where: { id } });
      for (const release of mod.releases || []) {
        const filename = release.downloadUrl?.startsWith('/downloads/') ? release.downloadUrl.slice('/downloads/'.length) : '';
        if (filesStorage && archiveFilename.test(filename)) await filesStorage.remove(filename).catch(() => console.error('Failed to clean up a deleted mod archive'));
      }
      return { message: 'Модификация удалена' };
    },
    releases: async id => (await findMod(id)).releases,
    createRelease: async (id, data, user) => { await owned(id, user); return db.release.create({ data: { ...data, modId: id } }); },
    deleteRelease: async (id, releaseId, user) => {
      await owned(id, user);
      const release = await db.release.findUnique({ where: { id: releaseId } });
      if (!release || release.modId !== id) throw new HttpError(404, 'Версия не найдена');
      await db.release.delete({ where: { id: releaseId } });
      const filename = release.downloadUrl.startsWith('/downloads/') ? release.downloadUrl.slice('/downloads/'.length) : '';
      if (filesStorage && archiveFilename.test(filename)) await filesStorage.remove(filename).catch(() => console.error('Failed to clean up a deleted release archive'));
      return { message: 'Версия удалена' };
    }
  };
}
