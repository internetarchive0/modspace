import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { createApp } from './app.js';
import { createCloudStorage } from './services/cloud-storage.js';
const storage = env.SUPABASE_URL ? createCloudStorage({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, bucket: env.SUPABASE_STORAGE_BUCKET }) : undefined;
await prisma.$connect();
const server = createApp({ db: prisma, secret: env.JWT_SECRET, uploadsDir: env.UPLOADS_DIR, trustProxyHops: env.TRUST_PROXY_HOPS, storage }).listen(env.PORT, '0.0.0.0', () => console.log(`API listening on port ${env.PORT}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(async () => { await prisma.$disconnect(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
});
