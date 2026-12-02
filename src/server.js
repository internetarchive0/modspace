import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { createApp } from './app.js';
import { createCloudStorage } from './services/cloud-storage.js';
import { cloudArchiveStorage, localArchiveStorage } from './services/archive-storage.js';
const storage = env.SUPABASE_URL ? createCloudStorage({ url: env.SUPABASE_URL, key: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_STORAGE_BUCKET }) : undefined;
const filesStorage = env.SUPABASE_URL ? cloudArchiveStorage({ url: env.SUPABASE_URL, key: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_FILES_BUCKET }) : localArchiveStorage(env.FILES_DIR);
await prisma.$connect();
const server = createApp({ db: prisma, secret: env.JWT_SECRET, uploadsDir: env.UPLOADS_DIR, trustProxyHops: env.TRUST_PROXY_HOPS, storage, filesStorage }).listen(env.PORT, '0.0.0.0', () => console.log(`API listening on port ${env.PORT}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(async () => { await prisma.$disconnect(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
});
