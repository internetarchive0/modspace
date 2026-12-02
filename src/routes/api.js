import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { uploadHandler } from '../services/uploads.js';
import { releaseFileHandlers } from '../services/release-files.js';
import * as v from '../middleware/validate.js';
export function apiRoutes(c, db, secret, uploadsDir, storage, filesStorage) {
  const r = Router(); const requireAuth = authMiddleware(db, secret);
  const authLimit = rateLimit({ windowMs: 15*60*1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { message: 'Слишком много попыток' } } });
  r.post('/auth/register', authLimit, v.validate(v.register), c.register);
  r.post('/auth/login', authLimit, v.validate(v.login), c.login);
  r.get('/auth/me', requireAuth, c.me);
  r.patch('/auth/me', requireAuth, v.validate(v.profile), c.updateProfile);
  r.post('/uploads', requireAuth, rateLimit({ windowMs: 15*60*1000, limit: 60, message: {error:{message:'Слишком много загрузок'}} }), uploadHandler(uploadsDir, storage));
  r.get('/games', c.games);
  r.post('/games', requireAuth, requireRole('admin'), v.validate(v.game), c.createGame);
  r.patch('/games/:id', requireAuth, requireRole('admin'), v.validate(v.params, 'params'), v.validate(v.patchGame), c.updateGame);
  r.get('/mods', v.validate(v.query, 'query'), c.listMods);
  r.post('/mods', requireAuth, v.validate(v.mod), c.createMod);
  r.get('/mods/:id', v.validate(v.params, 'params'), c.findMod);
  r.patch('/mods/:id', requireAuth, v.validate(v.params, 'params'), v.validate(v.patchMod), c.updateMod);
  r.delete('/mods/:id', requireAuth, v.validate(v.params, 'params'), c.deleteMod);
  r.get('/mods/:id/releases', v.validate(v.params, 'params'), c.releases);
  r.post('/mods/:id/releases', requireAuth, v.validate(v.params, 'params'), v.validate(v.release), c.createRelease);
  r.delete('/mods/:id/releases/:releaseId', requireAuth, v.validate(v.releaseParams, 'params'), c.deleteRelease);
  const files = releaseFileHandlers(db, filesStorage);
  r.post('/mods/:id/releases/file', requireAuth, v.validate(v.params, 'params'), files.owner,
    rateLimit({ windowMs: 15*60*1000, limit: 10, message: { error: { message: 'Слишком много загрузок архивов. Попробуй позже' } } }),
    files.slot, files.parse, files.create);
  r.get('/mods/:id/comments', v.validate(v.params, 'params'), v.validate(v.commentQuery, 'query'), c.listComments);
  r.get('/mods/:id/comments/:commentId/replies', v.validate(v.replyParams, 'params'), v.validate(v.commentQuery, 'query'), c.listReplies);
  r.post('/mods/:id/comments', requireAuth, rateLimit({ windowMs: 10*60*1000, limit: 40, message: {error:{message:'Слишком много комментариев. Попробуй позже.'}} }), v.validate(v.params, 'params'), v.validate(v.comment), c.createComment);
  r.delete('/comments/:id', requireAuth, v.validate(v.params, 'params'), c.deleteComment);
  return r;
}
