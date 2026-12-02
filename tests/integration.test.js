import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
test('PostgreSQL: register, login, relations, CRUD, permissions, cascade', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) throw new Error('Используйте отдельную тестовую БД');
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const uploadsDir=await mkdtemp(join(tmpdir(),'mods-api-integration-'));
  const api = request(createApp({db, uploadsDir, secret:'integration-test-secret-32-characters'}));
  const suffix = `${Date.now()}-${process.pid}`; const emails = [`a-${suffix}@example.com`,`b-${suffix}@example.com`];
  let gameId, modId;
  try {
    for (const email of emails) { const r=await api.post('/api/auth/register').send({email,name:'Tester',password:'strong-password'}).expect(201); assert.equal(r.body.passwordHash,undefined); }
    await api.post('/api/auth/register').send({email:emails[0],name:'Tester',password:'strong-password'}).expect(409);
    await api.post('/api/auth/login').send({email:emails[0],password:'wrong-password'}).expect(401);
    const tokens=[]; for(const email of emails) tokens.push((await api.post('/api/auth/login').send({email,password:'strong-password'}).expect(200)).body.accessToken);
    const auth = i => `Bearer ${tokens[i]}`;
    await api.patch('/api/auth/me').send({name:'Guest'}).expect(401);
    await api.patch('/api/auth/me').set('Authorization',auth(0)).send({role:'admin'}).expect(400);
    await api.patch('/api/auth/me').set('Authorization',auth(0)).send({email:emails[1]}).expect(409);
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    await api.post('/api/uploads').send({data:png}).expect(401);
    await api.post('/api/uploads').set('Authorization',auth(0)).send({data:Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}).expect(400);
    const uploaded=await api.post('/api/uploads').set('Authorization',auth(0)).send({data:png}).expect(201);
    const url=uploaded.body.url; assert.match(url,/^\/uploads\/[0-9a-f-]+\.png$/);
    const file=await api.get(url).expect(200);assert.equal(file.headers['content-type'],'image/png');assert.equal(file.headers['x-content-type-options'],'nosniff');
    const profile=await api.patch('/api/auth/me').set('Authorization',auth(0)).send({name:'Updated author',bio:'I create mods',avatarUrl:url}).expect(200);
    assert.equal(profile.body.avatarUrl,url);assert.equal(profile.body.bio,'I create mods');assert.equal(profile.body.passwordHash,undefined);
    const persisted=await api.get('/api/auth/me').set('Authorization',auth(0)).expect(200);assert.equal(persisted.body.name,'Updated author');
    const other=await api.get('/api/auth/me').set('Authorization',auth(1)).expect(200);assert.equal(other.body.name,'Tester');
    await api.patch('/api/auth/me').set('Authorization',auth(0)).send({avatarUrl:'javascript:alert(1)'}).expect(400);
    await api.patch('/api/auth/me').set('Authorization',auth(0)).send({}).expect(400);

    await api.post('/api/games').set('Authorization',auth(0)).send({title:suffix,description:'Game'}).expect(403);
    await db.user.update({where:{email:emails[0]},data:{role:'admin'}});
    gameId=(await api.post('/api/games').set('Authorization',auth(0)).send({title:suffix,description:'Test game'}).expect(201)).body.id;
    await api.patch(`/api/games/${gameId}`).set('Authorization',auth(1)).send({title:'Forbidden'}).expect(403);
    const updatedGame=await api.patch(`/api/games/${gameId}`).set('Authorization',auth(0)).send({coverUrl:url,description:'Updated game'}).expect(200);assert.equal(updatedGame.body.coverUrl,url);
    modId=(await api.post('/api/mods').set('Authorization',auth(0)).send({title:'Test mod',description:'Detailed description',gameId,images:[url],coverUrl:url,bannerUrl:url}).expect(201)).body.id;
    await api.patch(`/api/mods/${modId}`).set('Authorization',auth(1)).send({title:'Stolen',coverUrl:url,bannerUrl:url}).expect(403);
    const newCoverUrl=(await api.post('/api/uploads').set('Authorization',auth(0)).send({data:png}).expect(201)).body.url;
    const coverOnly=await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({coverUrl:newCoverUrl}).expect(200);
    assert.deepEqual(coverOnly.body.images,[url]);assert.equal(coverOnly.body.bannerUrl,url);assert.equal(coverOnly.body.coverUrl,newCoverUrl);
    await api.post(`/api/mods/${modId}/releases`).set('Authorization',auth(0)).send({version:'1.0',downloadUrl:'https://example.com/a.zip',changelog:'Initial'}).expect(201);
    await api.post(`/api/mods/${modId}/releases`).set('Authorization',auth(0)).send({version:'1.0',downloadUrl:'https://example.com/a.zip',changelog:'Duplicate'}).expect(409);
    const detail=await api.get(`/api/mods/${modId}`).expect(200); assert.equal(detail.body.coverUrl,newCoverUrl);assert.equal(detail.body.bannerUrl,url);assert.equal(detail.body.images[0],url);assert.equal(detail.body.author.avatarUrl,url);assert.equal(detail.body.game.id,gameId); assert.equal(detail.body.releases.length,1); assert.equal(detail.body.author.passwordHash,undefined);
    const list=await api.get('/api/mods').query({gameId}).expect(200); assert.equal(list.body.total,1);
    await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({images:Array(9).fill(url)}).expect(400);
    await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({images:['https://example.com/unsafe.svg']}).expect(400);
    await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({bannerUrl:'https://example.com/banner.svg'}).expect(400);
    await api.get(`/mods/${modId}`).expect(200);await api.get('/profile/').expect(200);await api.get('/admin/').expect(200);
    const changed=await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({title:'Updated',images:[],coverUrl:null,bannerUrl:null}).expect(200);assert.deepEqual(changed.body.images,[]);assert.equal(changed.body.coverUrl,null);assert.equal(changed.body.bannerUrl,null);
    await api.patch('/api/auth/me').set('Authorization',auth(0)).send({avatarUrl:null}).expect(200);
    await api.delete(`/api/mods/${modId}`).set('Authorization',auth(0)).expect(200);
    assert.equal(await db.release.count({where:{modId}}),0);
    await api.get(`/api/mods/${modId}`).expect(404);
  } finally {
    if(modId) await db.mod.deleteMany({where:{id:modId}});
    if(gameId) await db.game.deleteMany({where:{id:gameId}});
    await db.user.deleteMany({where:{email:{in:emails}}}); await db.$disconnect();
    for(const file of await readdir(uploadsDir))await unlink(join(uploadsDir,file));await rmdir(uploadsDir);
  }
});
