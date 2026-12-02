import { z } from 'zod';
export const id = z.coerce.number().int().positive().max(2147483647);
export function validate(schema, target = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) return res.status(400).json({ error: { message: 'Ошибка валидации', details: result.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) } });
    req.validated ??= {}; req.validated[target] = result.data; next();
  };
}
export const params = z.object({ id });
const text = (min, max) => z.string().trim().min(min).max(max);
export const register = z.object({ email: z.email().max(254).transform(v => v.toLowerCase()), name: text(2,80), password: z.string().min(10).max(128) }).strict();
export const login = register.pick({ email: true, password: true });
export const imagePath = z.string().regex(/^\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/);
export const profile = z.object({ name: text(2,80).optional(), email: register.shape.email.optional(), bio: z.string().trim().max(1000).optional(), avatarUrl: imagePath.nullable().optional() }).strict().refine(v => Object.keys(v).length > 0, 'Укажите хотя бы одно поле');
export const game = z.object({ title: text(2,120), description: text(1,3000), coverUrl: imagePath.nullable().optional() }).strict();
export const patchGame = game.partial().refine(v => Object.keys(v).length > 0, 'Укажите хотя бы одно поле');
export const mod = z.object({ title: text(2,120), description: text(10,10000), gameId: id, coverUrl: imagePath.nullable().optional(), bannerUrl: imagePath.nullable().optional(), bannerHeight: z.coerce.number().int().min(280).max(760).optional(), images: z.array(imagePath).max(8).optional() }).strict();
export const patchMod = mod.partial().refine(v => Object.keys(v).length > 0, 'Укажите хотя бы одно поле');
export const release = z.object({ category: z.enum(['main','optional']).default('main'), title: z.string().trim().max(120, 'Название файла — до 120 символов').default(''), version: z.string().trim().min(1, 'Укажи номер версии').max(40, 'Не больше 40 символов').regex(/^[a-zA-Z0-9.+_-]+$/, 'Без пробелов: только латинские буквы, цифры, точки, дефисы и подчёркивания. Например: 1.0.3.1'), downloadUrl: z.url().max(2048).refine(v => { try { return new URL(v).protocol === 'https:'; } catch { return false; } }, 'Требуется HTTPS'), changelog: z.string().trim().min(1, 'Опиши изменения версии').max(5000, 'Описание изменений — до 5000 символов') }).strict();
export const query = z.object({ page: id.default(1), limit: id.max(100).default(20), gameId: id.optional(), authorId: id.optional(), search: text(1,120).optional() }).strict();
export const releaseParams = z.object({ id, releaseId: id });

export const comment = z.object({ body: text(1,3000), parentId: id.optional() }).strict();
export const commentQuery = z.object({ page: id.default(1), limit: id.max(20).default(10) }).strict();
export const replyParams = z.object({ id, commentId: id });
