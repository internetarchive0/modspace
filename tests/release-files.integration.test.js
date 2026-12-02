import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { localArchiveStorage } from '../src/services/archive-storage.js';

test('PostgreSQL: release archive metadata, duplicate version and deletion cleanup', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) throw new Error('Use a separate test database');
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const directory = await mkdtemp(join(tmpdir(), 'modspace-release-integration-'));
  let user, other, game, mod;
  try {
    user = await db.user.create({ data: { email: `files-${Date.now()}-${process.pid}@example.com`, name: 'File test', passwordHash: 'unused-in-this-test' } });
    game = await db.game.create({ data: { title: `Archive game ${Date.now()}`, description: 'Integration fixture' } });
    mod = await db.mod.create({ data: { title: 'Archive test mod', description: 'Integration fixture mod', authorId: user.id, gameId: game.id } });
    const secret = 'files-integration-secret-at-least-32-characters';
    const auth = `Bearer ${jwt.sign({}, secret, { subject: String(user.id), issuer: 'game-mods-api', audience: 'game-mods-client', expiresIn: '1h' })}`;
    const app = createApp({ db, secret, filesStorage: localArchiveStorage(directory) });
    const zip = Buffer.concat([Buffer.from('504b0506', 'hex'), Buffer.alloc(18)]);
    const publish = () => request(app).post(`/api/mods/${mod.id}/releases/file`).set('Authorization', auth).field('version', '1.0').field('changelog', 'Archive fixture').attach('file', zip, 'fixture.zip');
    const created = await publish().expect(201);
    const saved = await db.release.findUnique({ where: { id: created.body.id } });
    assert.equal(saved.fileSize, zip.length); assert.equal(saved.fileName, 'fixture.zip');
    await publish().expect(409);
    await request(app).get(saved.downloadUrl).expect(200);
    assert.equal(saved.category, 'main'); assert.equal(saved.title, '');
    const optional = title => request(app).post(`/api/mods/${mod.id}/releases/file`).set('Authorization', auth)
      .field('version', '1.0').field('changelog', 'Optional test variant').field('category', 'optional').field('title', title).attach('file', zip, 'optional.zip');
    const alpha = (await optional('Alpha').expect(201)).body;
    const beta = (await optional('Beta').expect(201)).body;
    await optional('Alpha').expect(409);
    const list = (await request(app).get(`/api/mods/${mod.id}/releases`).expect(200)).body;
    assert.equal(list.filter(r => r.category === 'optional').length, 2);
    assert.equal(list.filter(r => r.category === 'main').length, 1);
    await request(app).delete(`/api/mods/${mod.id}/releases/${alpha.id}`).expect(401);
    other = await db.user.create({ data: { email: `files-other-${Date.now()}-${process.pid}@example.com`, name: 'Other tester', passwordHash: 'unused' } });
    const otherAuth = `Bearer ${jwt.sign({}, secret, { subject: String(other.id), issuer: 'game-mods-api', audience: 'game-mods-client', expiresIn: '1h' })}`;
    await request(app).delete(`/api/mods/${mod.id}/releases/${alpha.id}`).set('Authorization', otherAuth).expect(403);
    const foreignMod = await db.mod.create({ data: { title: 'Other fixture', description: 'Foreign mod release test', authorId: user.id, gameId: game.id } });
    await request(app).delete(`/api/mods/${foreignMod.id}/releases/${alpha.id}`).set('Authorization', auth).expect(404);
    await request(app).delete(`/api/mods/${mod.id}/releases/${alpha.id}`).set('Authorization', auth).expect(200);
    await request(app).get(alpha.downloadUrl).expect(404);
    assert.equal((await readdir(directory)).length, 2);
    await db.user.update({ where: { id: other.id }, data: { role: 'admin' } });
    await request(app).delete(`/api/mods/${mod.id}/releases/${beta.id}`).set('Authorization', otherAuth).expect(200);
    assert.equal(await db.release.count({ where: { modId: mod.id } }), 1);
    await request(app).delete(`/api/mods/${mod.id}`).set('Authorization', auth).expect(200);
    assert.equal(await db.release.count({ where: { modId: mod.id } }), 0);
    assert.deepEqual(await readdir(directory), []);
    await request(app).get(saved.downloadUrl).expect(404);
  } finally {
    if (game) await db.mod.deleteMany({ where: { gameId: game.id } });
    if (game) await db.game.delete({ where: { id: game.id } });
    if (user) await db.user.delete({ where: { id: user.id } });
    if (other) await db.user.delete({ where: { id: other.id } });
    await db.$disconnect(); await rm(directory, { recursive: true, force: true });
  }
});
