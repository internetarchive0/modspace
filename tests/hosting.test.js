import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const secret = 'hosting-test-secret-at-least-32-characters';
test('health checks the database and hides connection details on failure', async () => {
  let checks = 0;
  const app = createApp({ db: { $queryRaw: async () => { checks++; } }, secret });
  const response = await request(app).get('/health').expect(200);
  assert.deepEqual(response.body, { status: 'ok' });
  assert.equal(checks, 1);
  assert.equal(response.headers['cache-control'], 'no-store');
  const unavailable = createApp({ db: { $queryRaw: async () => { throw new Error('private connection details'); } }, secret });
  const failed = await request(unavailable).get('/health').expect(503);
  assert.deepEqual(failed.body, { status: 'unavailable' });
});
test('proxy trust is disabled locally and bounded for the cloud', () => {
  assert.equal(createApp({ db: {}, secret }).get('trust proxy'), 0);
  const trust = createApp({ db: {}, secret, trustProxyHops: 1 }).get('trust proxy fn');
  assert.equal(trust('127.0.0.1', 0), true);
  assert.equal(trust('127.0.0.1', 1), false);
});
