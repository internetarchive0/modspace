import 'dotenv/config';
import { z } from 'zod';
export const env = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  UPLOADS_DIR: z.string().min(1).optional(),
  FILES_DIR: z.string().min(1).optional(),
  SUPABASE_URL: z.url().startsWith('https://').optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().regex(/^[a-z0-9-]+$/).default('modspace'),
  SUPABASE_FILES_BUCKET: z.string().regex(/^[a-z0-9-]+$/).default('mod-files')
}).refine(value => Boolean(value.SUPABASE_URL) === Boolean(value.SUPABASE_SECRET_KEY), {
  message: 'Set both SUPABASE_URL and SUPABASE_SECRET_KEY for cloud storage'
}).parse(process.env);
