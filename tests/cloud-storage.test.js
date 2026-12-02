import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createCloudStorage } from '../src/services/cloud-storage.js';
import { createApp } from '../src/app.js';

const filename = '12345678-1234-1234-1234-123456789abc.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const secret = 'cloud-test-secret-at-least-32-characters';
test('cloud uploads preserve local URLs and serve images after app restart', async () => {
  const objects = new Map();
  const calls = [];
  const storage = createCloudStorage({ url: 'https://project.supabase.co', key: 'server-only-key', fetchImpl: async (url, options) => {
    calls.push({ url, options });
    if (options.method === 'POST') { objects.set(url, options.body); return new Response('{}', { status: 200 }); }
    return objects.has(url) ? new Response(objects.get(url)) : new Response('{}', { status: 404 });
  } });
  const db = { user: { findUnique: async () => ({ id: 1, role: 'user' }) } };
  const app = createApp({ db, secret, storage });
  await request(app).post('/api/uploads').send({ data: png.toString('base64') }).expect(401);
  const token = jwt.sign({}, secret, { subject: '1', issuer: 'game-mods-api', audience: 'game-mods-client', expiresIn: '1h' });
  const uploaded = await request(app).post('/api/uploads').set('Authorization', `Bearer ${token}`).send({ data: png.toString('base64') }).expect(201);
  assert.match(uploaded.body.url, /^\/uploads\/[0-9a-f-]+\.png$/);
  const freshApp = createApp({ db, secret, storage });
  const image = await request(freshApp).get(uploaded.body.url).expect(200).expect('Content-Type', /image\/png/);
  assert.deepEqual(image.body, png);
  assert.equal(calls[0].options.headers.apikey, 'server-only-key');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers['x-upsert'], 'false');
  assert.equal(image.headers.apikey, undefined);
  await request(freshApp).get(`/uploads/${filename}`).expect(404);
  const before = calls.length;
  await request(freshApp).get('/uploads/arbitrary.txt').expect(404);
  assert.equal(calls.length, before);
});
test('storage errors do not disclose credentials or upstream response bodies', async () => {
  const storage = createCloudStorage({ url: 'https://project.supabase.co', key: 'secret-key', fetchImpl: async () => new Response('private upstream details', { status: 500 }) });
  await assert.rejects(storage.write(filename, png), error => error.status === 503 && !error.message.includes('private'));
  await assert.rejects(storage.read(filename), error => error.status === 503 && !error.message.includes('secret'));
  await assert.rejects(storage.read('../another-bucket/key'), error => error.status === 404);
});
