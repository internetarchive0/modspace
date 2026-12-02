import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import express from 'express';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { localArchiveStorage, cloudArchiveStorage } from '../src/services/archive-storage.js';
import { archiveExtension, releaseFileHandlers } from '../src/services/release-files.js';
import { errorHandler } from '../src/middleware/errors.js';

const secret = 'release-files-test-secret-at-least-32-characters';
const token = id => jwt.sign({}, secret, { subject: String(id), issuer: 'game-mods-api', audience: 'game-mods-client', expiresIn: '1h' });
const zip = Buffer.concat([Buffer.from('504b0506', 'hex'), Buffer.alloc(18)]);
async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'modspace-files-'));
  const rows = [];
  const db = {
    user: { findUnique: async ({ where }) => ({ id: where.id, role: where.id === 3 ? 'admin' : 'user' }) },
    mod: { findUnique: async ({ where }) => where.id === 99 ? null : { id: where.id, authorId: 1 } },
    release: {
      findUnique: async ({ where }) => where.id ? rows.find(r => r.id === where.id) || null : rows.find(r => Object.entries(where.modId_version_category_title).every(([key,value])=>r[key]===value)) || null,
      findFirst: async ({ where }) => rows.find(r => r.downloadUrl === where.downloadUrl) || null,
      create: async ({ data }) => { const row = { id: rows.length + 1, ...data }; rows.push(row); return row; }
    }
  };
  const storage = localArchiveStorage(directory);
  return { app: createApp({ db, secret, filesStorage: storage }), db, directory, storage, rows, cleanup: () => rm(directory, { recursive: true, force: true }) };
}
function upload(app, id = 1, user = 1, filename = 'weather.zip', buffer = zip, version = '1.0') {
  const req = request(app).post(`/api/mods/${id}/releases/file`);
  if (user) req.set('Authorization', `Bearer ${token(user)}`);
  return req.field('version', version).field('changelog', 'New mod archive').attach('file', buffer, filename);
}
test('uploaded archive is published with metadata and downloaded byte-for-byte after restart', async () => {
  const ctx = await setup();
  try {
    const created = await upload(ctx.app).expect(201);
    assert.equal(created.body.fileName, 'weather.zip'); assert.equal(created.body.fileSize, zip.length);
    assert.match(created.body.downloadUrl, /^\/downloads\/[0-9a-f-]{36}\.zip$/);
    const restarted = createApp({ db: ctx.db, secret, filesStorage: localArchiveStorage(ctx.directory) });
    const response = await request(restarted).get(created.body.downloadUrl).buffer(true).parse((res, done) => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    assert.match(response.headers['content-disposition'], /attachment; filename="weather.zip"/);
    assert.equal(Buffer.compare(response.body, zip), 0);
    await upload(ctx.app).expect(409);
    assert.equal((await readdir(ctx.directory)).length, 1);
    await request(ctx.app).post('/api/mods/1/releases').set('Authorization', `Bearer ${token(1)}`).send({ version: '2', changelog: 'Fake', downloadUrl: created.body.downloadUrl }).expect(400);
    await request(ctx.app).get('/downloads/12345678-1234-1234-1234-123456789abc.zip').expect(404);
    await request(ctx.app).get('/downloads/arbitrary.exe').expect(404);
  } finally { await ctx.cleanup(); }
});
test('guests, other authors, missing mods and invalid files do not save archives', async () => {
  const ctx = await setup();
  try {
    await upload(ctx.app, 1, null).expect(401);
    await upload(ctx.app, 1, 2).expect(403);
    await upload(ctx.app, 99).expect(404);
    await upload(ctx.app, 1, 1, 'fake.zip', Buffer.from('not an archive')).expect(400);
    await upload(ctx.app, 1, 1, 'script.exe').expect(400);
    await request(ctx.app).post('/api/mods/1/releases/file').set('Authorization', `Bearer ${token(1)}`).field('version', '1').field('changelog', 'No file').expect(400);
    assert.deepEqual(await readdir(ctx.directory), []);
    await upload(ctx.app, 1, 3).expect(201);
  } finally { await ctx.cleanup(); }
});
test('local downloads work when the configured storage directory starts with a dot', async () => {
  const ctx = await setup();
  try {
    const app = createApp({ db: ctx.db, secret, filesStorage: localArchiveStorage(join(ctx.directory, '.files')) });
    const created = await upload(app).expect(201);
    await request(app).get(created.body.downloadUrl).expect(200).expect('Content-Disposition', /attachment/);
  } finally { await ctx.cleanup(); }
});
test('archive is removed if publication fails after storage succeeds', async () => {
  const ctx = await setup();
  try {
    ctx.db.release.create = async () => { throw Object.assign(new Error('duplicate'), { code: 'P2002' }); };
    await upload(ctx.app).expect(409);
    assert.deepEqual(await readdir(ctx.directory), []);
  } finally { await ctx.cleanup(); }
});
test('version with a space reports the specific error and saves no archive', async () => {
  const ctx = await setup();
  try {
    const response = await upload(ctx.app, 1, 1, 'bloodlust.zip', zip, '1.0.3.1 bloodlust').expect(400);
    assert.match(response.body.error.message, /Номер версии/);
    assert.match(response.body.error.message, /Без пробелов/);
    assert.deepEqual(await readdir(ctx.directory), []);
    await upload(ctx.app, 1, 1, 'bloodlust.zip', zip, '1.0.3.1-bloodlust').expect(201);
  } finally { await ctx.cleanup(); }
});
test('archive signatures must match the declared ZIP, 7z or RAR extension', () => {
  assert.equal(archiveExtension('MOD.ZIP', zip), 'zip');
  assert.equal(archiveExtension('mod.7z', Buffer.from('377abcaf271c0000', 'hex')), '7z');
  assert.equal(archiveExtension('mod.rar', Buffer.from('526172211a070100', 'hex')), 'rar');
  assert.throws(() => archiveExtension('mod.zip', Buffer.from('377abcaf271c0000', 'hex')));
});
test('multipart parser rejects oversized archives and additional file parts', async () => {
  const ctx = await setup();
  try {
    const app = express(); const handlers = releaseFileHandlers(ctx.db, ctx.storage, 8);
    app.post('/upload', handlers.parse, handlers.create); app.use(errorHandler);
    await request(app).post('/upload').field('version', '1').field('changelog', 'Test').attach('file', zip, 'test.zip').expect(413);
    await request(ctx.app).post('/api/mods/1/releases/file').set('Authorization', `Bearer ${token(1)}`).field('version', '1').field('changelog', 'Test').attach('file', zip, 'one.zip').attach('file', zip, 'two.zip').expect(400);
    assert.deepEqual(await readdir(ctx.directory), []);
  } finally { await ctx.cleanup(); }
});
test('cloud archives use a private bucket, current API key and expiring download URLs', async () => {
  const calls = [];
  const name = '12345678-1234-1234-1234-123456789abc.zip';
  let bucketExists = false;
  const storage = cloudArchiveStorage({ url: 'https://project.supabase.co', key: 'sb_secret_test_server_key', fetchImpl: async (url, options) => {
    calls.push({ url: String(url), options });
    if (url.pathname.endsWith('/bucket/mod-files')) return new Response('{}', { status: bucketExists ? 200 : 404 });
    if (url.pathname.endsWith('/bucket')) { bucketExists = true; assert.equal(JSON.parse(options.body).public, false); return new Response('{}'); }
    if (url.pathname.includes('/object/sign/')) return Response.json({ signedURL: `/object/sign/mod-files/${name}?token=temporary` });
    return new Response('{}');
  } });
  await storage.write(name, zip);
  const signed = new URL(await storage.downloadUrl(name, 'my mod.zip'));
  assert.equal(signed.origin, 'https://project.supabase.co'); assert.equal(signed.searchParams.get('download'), 'my mod.zip');
  assert.equal(calls[0].options.headers.apikey, 'sb_secret_test_server_key'); assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(JSON.parse(calls.find(c => c.url.includes('/object/sign/')).options.body).expiresIn, 60);
  await assert.rejects(storage.downloadUrl('../file.zip', 'test.zip'), error => error.status === 404);
});
