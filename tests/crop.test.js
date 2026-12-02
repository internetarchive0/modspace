import test from 'node:test';
import assert from 'node:assert/strict';
import { cropRect } from '../public/crop-geometry.js';
test('square avatar crops the centre of a landscape and can reach either edge',()=>{
 const centre=cropRect(1200,600,1);assert.equal(centre.x,300);assert.equal(centre.width,600);
 assert.equal(cropRect(1200,600,1,1,-10000).x,0);assert.equal(cropRect(1200,600,1,1,10000).x,600);
});
test('banner cropping and zoom never reveal empty space',()=>{
 for(const aspect of [1,3,16/9,4/3])for(const zoom of [1,2,5])for(const offset of [-10000,0,10000]){
  const r=cropRect(640,1200,aspect,zoom,offset,-offset);
  assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=640.00001&&r.y+r.height<=1200.00001);assert.ok(Math.abs(r.width/r.height-aspect)<.00001);
 }
});
test('invalid crop geometry fails before drawing',()=>{
 for(const args of [[0,100,1],[100,100,0],[100,100,1,.5],[NaN,100,1]])assert.throws(()=>cropRect(...args),RangeError);
});
