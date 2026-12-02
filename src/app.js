import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { defaultUploadsDir } from './services/uploads.js';
import { createService } from './services/platform.js';
import { createControllers } from './controllers/platform.js';
import { apiRoutes } from './routes/api.js';
import { errorHandler } from './middleware/errors.js';
import { localArchiveStorage } from './services/archive-storage.js';
import { archiveDownload } from './services/release-files.js';
export function createApp({ db, secret, uploadsDir = defaultUploadsDir, trustProxyHops = 0, storage, filesStorage = localArchiveStorage() }) {
  const app = express(); app.disable('x-powered-by'); app.use(helmet()); app.use('/api/uploads', express.json({ limit: '8mb' })); app.use(express.json({ limit: '64kb' }));
  app.set('trust proxy', trustProxyHops);
  app.get('/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  app.use('/api', apiRoutes(createControllers(createService(db, secret, filesStorage)), db, secret, uploadsDir, storage, filesStorage));
  app.get('/downloads/:filename', archiveDownload(db, filesStorage));
  if (storage) app.get('/uploads/:filename', async (req, res) => {
    const image = await storage.read(req.params.filename);
    res.set({ 'Content-Type': image.type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).send(image.bytes);
  });
  else app.use('/uploads', express.static(uploadsDir, { index: false, dotfiles: 'deny', setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff') }));
  app.get('/mods/:id', (req, res) => res.sendFile(fileURLToPath(new URL('../public/mod/index.html', import.meta.url))));
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.use((req, res) => res.status(404).json({ error: { message: 'Маршрут не найден' } }));
  app.use(errorHandler); return app;
}
