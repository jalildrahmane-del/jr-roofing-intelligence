import assert from 'node:assert/strict';
import test from 'node:test';
import {roofWholePackCount} from '../src/roof-pack-coverage.ts';

test('whole packs meet the required area without adding a pack at an exact decimal multiple',()=>{
 assert.equal(roofWholePackCount(0.07,0.01),7);
 assert.equal(roofWholePackCount(0.070000000000001,0.01),8);
 assert.equal(roofWholePackCount(0,0.01),0);
 assert.equal(roofWholePackCount(Number.MIN_VALUE,10),1);
 for(const [area,coverage] of [[-1,10],[1,0],[1,Infinity],[Number.MAX_VALUE,Number.MIN_VALUE]]) {
  assert.equal(roofWholePackCount(area,coverage),null);
 }
});
