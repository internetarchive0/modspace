import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
test('PostgreSQL: discussions, replies and banner sizes',{skip:!process.env.TEST_DATABASE_URL},async t=>{
 if(process.env.TEST_DATABASE_URL===process.env.DATABASE_URL)throw new Error('Use a separate test database');
 const db=new PrismaClient({datasourceUrl:process.env.TEST_DATABASE_URL});
 const api=request(createApp({db,secret:'discussion-integration-secret-longer-than-32'}));
 const unique=`comments-${Date.now()}-${process.pid}`;let gameId;const users=[];let modId,otherModId,rootId,replyId;const tokens=[];
 try{
  for(let i=0;i<2;i++){
   const email=`${unique}-${i}@example.com`;const user=await api.post('/api/auth/register').send({email,name:`Comment author ${i}`,password:'test-password-strong'}).expect(201);users.push(user.body.id);
   tokens.push((await api.post('/api/auth/login').send({email,password:'test-password-strong'}).expect(200)).body.accessToken);
  }
  gameId=(await db.game.create({data:{title:unique,description:'Discussion test game'}})).id;
  const data={title:unique,description:'Discussion test modification',gameId,authorId:users[0]};
  modId=(await db.mod.create({data})).id;otherModId=(await db.mod.create({data:{...data,title:unique+'-other'}})).id;
  const auth=i=>`Bearer ${tokens[i]}`;
  await t.test('guest reads comments but cannot write or delete',async()=>{
   const empty=await api.get(`/api/mods/${modId}/comments`).expect(200);assert.deepEqual(empty.body.items,[]);
   await api.post(`/api/mods/${modId}/comments`).send({body:'Guest'}).expect(401);
   await api.delete('/api/comments/1').expect(401);
   await api.get('/api/mods/2147483647/comments').expect(404);
  });
  await t.test('comment validation and identity come from JWT',async()=>{
   for(const body of [{body:' '},{body:'a'.repeat(3001)},{body:'Text',authorId:users[1]},{body:'Text',modId:otherModId}])await api.post(`/api/mods/${modId}/comments`).set('Authorization',auth(0)).send(body).expect(400);
   const root=await api.post(`/api/mods/${modId}/comments`).set('Authorization',auth(0)).send({body:'A comment <script>alert(1)</script>'}).expect(201);rootId=root.body.id;
   assert.equal(root.body.authorId,users[0]);assert.equal(root.body.author.id,users[0]);assert.equal(root.body.author.email,undefined);assert.equal(root.body.author.passwordHash,undefined);
  });
  await t.test('replies belong to one mod and one root thread',async()=>{
   await api.post(`/api/mods/${otherModId}/comments`).set('Authorization',auth(1)).send({body:'Cross-mod reply',parentId:rootId}).expect(404);
   await api.post(`/api/mods/${modId}/comments`).set('Authorization',auth(1)).send({body:'Missing parent',parentId:2147483647}).expect(404);
   const reply=await api.post(`/api/mods/${modId}/comments`).set('Authorization',auth(1)).send({body:'Reply from another user',parentId:rootId}).expect(201);replyId=reply.body.id;
   assert.equal(reply.body.parentId,rootId);assert.equal(reply.body.authorId,users[1]);
   await api.post(`/api/mods/${modId}/comments`).set('Authorization',auth(1)).send({body:'Invalid nested parent',parentId:replyId}).expect(400);
   await api.get(`/api/mods/${otherModId}/comments/${rootId}/replies`).expect(404);
  });
  await t.test('root and reply pagination includes safe related authors',async()=>{
   for(let i=0;i<6;i++)await db.comment.create({data:{modId,authorId:users[1],parentId:rootId,body:'Reply '+i}});
   const list=await api.get(`/api/mods/${modId}/comments?limit=1`).expect(200);assert.equal(list.body.total,1);assert.equal(list.body.totalComments,8);assert.equal(list.body.items[0].replies.length,5);assert.equal(list.body.items[0]._count.replies,7);
   const replies=await api.get(`/api/mods/${modId}/comments/${rootId}/replies?limit=5&page=2`).expect(200);assert.equal(replies.body.total,7);assert.equal(replies.body.items.length,2);assert.equal(replies.body.items[0].author.email,undefined);
   await api.get(`/api/mods/${modId}/comments?limit=100`).expect(400);
   await api.get(`/api/mods/${modId}/comments?page=0`).expect(400);
  });
  await t.test('deleting own comment retains replies, admin can moderate',async()=>{
   await api.delete(`/api/comments/${rootId}`).set('Authorization',auth(1)).expect(403);
   await api.delete(`/api/comments/${rootId}`).set('Authorization',auth(0)).expect(200);
   const tombstone=await api.get(`/api/mods/${modId}/comments`).expect(200);assert.equal(tombstone.body.items[0].body,'');assert.ok(tombstone.body.items[0].deletedAt);assert.equal(tombstone.body.items[0]._count.replies,7);
   await api.delete(`/api/comments/${replyId}`).set('Authorization',auth(0)).expect(403);
   await db.user.update({where:{id:users[0]},data:{role:'admin'}});
   await api.delete(`/api/comments/${replyId}`).set('Authorization',auth(0)).expect(200);
   assert.ok((await db.comment.findUnique({where:{id:replyId}})).deletedAt);
   await api.delete(`/api/comments/${rootId}`).set('Authorization',auth(0)).expect(200);
  });
  await t.test('banner height validation and mod deletion cascade',async()=>{
   const resized=await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({bannerHeight:760}).expect(200);assert.equal(resized.body.bannerHeight,760);
   for(const bannerHeight of [0,900,320.5])await api.patch(`/api/mods/${modId}`).set('Authorization',auth(0)).send({bannerHeight}).expect(400);
   await api.patch(`/api/mods/${modId}`).set('Authorization',auth(1)).send({bannerHeight:640}).expect(403);
   await api.delete(`/api/mods/${modId}`).set('Authorization',auth(0)).expect(200);assert.equal(await db.comment.count({where:{modId}}),0);
  });
 }finally{
  if(gameId){await db.mod.deleteMany({where:{gameId}});await db.game.deleteMany({where:{id:gameId}});}
  if(users.length)await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();
 }
});
