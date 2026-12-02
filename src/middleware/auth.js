import jwt from 'jsonwebtoken';
import { HttpError } from './errors.js';
export function authMiddleware(db, secret) {
  return async (req, res, next) => {
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
    if (!match) throw new HttpError(401, 'Требуется Bearer токен');
    let payload;
    try { payload = jwt.verify(match[1], secret, { algorithms: ['HS256'], issuer: 'game-mods-api', audience: 'game-mods-client' }); }
    catch { throw new HttpError(401, 'Токен недействителен или истёк'); }
    if (typeof payload.sub !== 'string' || !/^[1-9]\d*$/.test(payload.sub)) throw new HttpError(401, 'Неверный субъект токена');
    const user = await db.user.findUnique({ where: { id: Number(payload.sub) }, select: { id: true, role: true } });
    if (!user) throw new HttpError(401, 'Пользователь не существует');
    req.user = user; next();
  };
}
export function requireRole(role) {
  return (req, res, next) => { if (req.user.role !== role) throw new HttpError(403, 'Недостаточно прав'); next(); };
}
