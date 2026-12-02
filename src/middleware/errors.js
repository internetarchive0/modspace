export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const codes = { P2002: [409, 'Запись уже существует'], P2003: [400, 'Связанная запись не существует'], P2025: [404, 'Ресурс не найден'] };
  let [status, message] = codes[err.code] || [err.status || 500, err.status ? err.message : 'Внутренняя ошибка сервера'];
  if (err.type === 'entity.parse.failed') [status, message] = [400, 'Некорректный JSON'];
  if (status >= 500) { console.error(err); message = 'Внутренняя ошибка сервера'; }
  res.status(status).json({ error: { message } });
}
