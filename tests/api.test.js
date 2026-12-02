import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createService } from '../src/services/platform.js';
import argon2 from 'argon2';
const secret = 'test-secret-at-least-32-characters-long';
const token = id => jwt.sign({}, secret, { subject: String(id), issuer: 'game-mods-api', audience: 'game-mods-client', expiresIn: '1h' });
function setup() {
  const calls = [];
  const db = {
    user: { findUnique: async ({ where }) => ({ id: where.id, role: where.id === 3 ? 'admin' : 'user' }) },
    mod: {
      findUnique: async ({ where }) => where.id === 99 ? null : { id: where.id, authorId: 1, releases: [] },
      create: async ({ data }) => { calls.push(data); return { id: 1, ...data }; },
      update: async ({ data }) => ({ id: 1, ...data }), delete: async () => ({ id: 1 })
    },
    game: { create: async ({ data }) => ({ id: 1, ...data }), findMany: async () => [] }
  };
  return { app: createApp({ db, secret }), db, calls };
}
const mod = { title: 'Weather', description: 'Detailed weather effects', gameId: 1 };
test('guest cannot create a mod', async () => { await request(setup().app).post('/api/mods').send(mod).expect(401); });
test('invalid token returns 401', async () => { await request(setup().app).get('/api/auth/me').set('Authorization','Bearer invalid').expect(401); });
test('user cannot create a game', async () => { await request(setup().app).post('/api/games').set('Authorization',`Bearer ${token(1)}`).send({title:'Skyrim',description:'Game'}).expect(403); });
test('admin can create a game', async () => { await request(setup().app).post('/api/games').set('Authorization',`Bearer ${token(3)}`).send({title:'Skyrim',description:'Game'}).expect(201); });
test('owner is taken from JWT', async () => { const {app,calls} = setup(); await request(app).post('/api/mods').set('Authorization',`Bearer ${token(2)}`).send(mod).expect(201); assert.equal(calls[0].authorId,2); });
test('cannot inject owner or role', async () => { await request(setup().app).post('/api/mods').set('Authorization',`Bearer ${token(1)}`).send({...mod,authorId:2}).expect(400); await request(setup().app).post('/api/auth/register').send({email:'u@example.com',name:'User',password:'strong-password',role:'admin'}).expect(400); });
test('another user cannot update or delete', async () => { for (const method of ['patch','delete']) await request(setup().app)[method]('/api/mods/1').set('Authorization',`Bearer ${token(2)}`).send(method === 'patch' ? {title:'New title'} : {}).expect(403); });
test('owner and admin can update', async () => { for (const id of [1,3]) await request(setup().app).patch('/api/mods/1').set('Authorization',`Bearer ${token(id)}`).send({title:'New title'}).expect(200); });
test('missing mod and invalid id', async () => { await request(setup().app).get('/api/mods/99').expect(404); await request(setup().app).get('/api/mods/abc').expect(400); });
test('empty patch and insecure download URL', async () => { await request(setup().app).patch('/api/mods/1').set('Authorization',`Bearer ${token(1)}`).send({}).expect(400); await request(setup().app).post('/api/mods/1/releases').set('Authorization',`Bearer ${token(1)}`).send({version:'1',downloadUrl:'http://example.com/a.zip',changelog:'Initial'}).expect(400); });
test('malformed JSON and unknown route', async () => { await request(setup().app).post('/api/auth/login').set('Content-Type','application/json').send('{').expect(400); await request(setup().app).get('/missing').expect(404); });
test('registration hashes password and forces user role', async () => {
  let saved; const service = createService({user:{create:async args => { saved=args; return {id:1,email:args.data.email}; }}},secret);
  const result=await service.register({email:'u@example.com',name:'User',password:'strong-password'});
  assert.equal(saved.data.role,'user'); assert.equal(saved.data.password,undefined);
  assert.ok(await argon2.verify(saved.data.passwordHash,'strong-password')); assert.equal(result.passwordHash,undefined);
  assert.equal(saved.select.passwordHash,undefined);
});
test('Prisma conflict becomes 409', async () => { const {app,db}=setup(); db.game.create=async()=>{throw Object.assign(new Error('private DB detail'),{code:'P2002'});}; const r=await request(app).post('/api/games').set('Authorization',`Bearer ${token(3)}`).send({title:'Game',description:'Text'}).expect(409); assert.ok(!JSON.stringify(r.body).includes('private')); });
test('profile requires authentication and rejects role escalation and foreign user ids', async()=>{
 await request(setup().app).patch('/api/auth/me').send({name:'New name'}).expect(401);
 for(const body of [{role:'admin'},{id:2,name:'New name'},{userId:2,name:'New name'}])await request(setup().app).patch('/api/auth/me').set('Authorization',`Bearer ${token(1)}`).send(body).expect(400);
});
test('profile update always targets verified JWT user', async()=>{
 const {app,db}=setup();let update;
 db.user.update=async args=>{update=args;return {id:args.where.id,name:args.data.name,bio:args.data.bio};};
 const response=await request(app).patch('/api/auth/me').set('Authorization',`Bearer ${token(2)}`).send({name:'New name',bio:'About me'}).expect(200);
 assert.equal(update.where.id,2);assert.equal(update.select.passwordHash,undefined);assert.equal(response.body.bio,'About me');
});
test('uploads reject malformed data, SVG and oversized files', async()=>{
 const app=setup().app;
 for(const data of ['not-base64!',Buffer.from('<svg></svg>').toString('base64')])await request(app).post('/api/uploads').set('Authorization',`Bearer ${token(1)}`).send({data}).expect(400);
 await request(app).post('/api/uploads').set('Authorization',`Bearer ${token(1)}`).send({data:Buffer.alloc(5*1024*1024+1).toString('base64')}).expect(413);
});
