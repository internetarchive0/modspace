import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
const db = new PrismaClient();
try {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase(); const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < 10 || password.startsWith('replace-')) throw new Error('Задайте SEED_ADMIN_EMAIL и собственный SEED_ADMIN_PASSWORD (от 10 символов)');
  const admin = await db.user.upsert({ where: { email }, update: {}, create: { email, name: 'Администратор', role: 'admin', passwordHash: await argon2.hash(password, { type: argon2.argon2id }) } });
  if (admin.role !== 'admin') throw new Error('Этот email уже принадлежит обычному пользователю; используйте другой email');
  const game = await db.game.upsert({ where: { title: 'Skyrim' }, update: {}, create: { title: 'Skyrim', description: 'Ролевая игра с поддержкой модификаций' } });
  await db.game.upsert({ where: { title: 'Minecraft' }, update: {}, create: { title: 'Minecraft', description: 'Песочница для строительства, исследования миров и создания собственных приключений.' } });
  const exists = await db.mod.findFirst({ where: { title: 'Immersive Weather', authorId: admin.id, gameId: game.id } });
  if (!exists) await db.mod.create({ data: { title: 'Immersive Weather', description: 'Демонстрационная модификация погодных эффектов.', authorId: admin.id, gameId: game.id, releases: { create: { version: '1.0.0', downloadUrl: 'https://example.com/mods/weather.zip', changelog: 'Демонстрационная ссылка; файл не размещён.' } } } });
  console.log('Тестовые данные подготовлены');
} finally { await db.$disconnect(); }
